import asyncio
import io
import logging
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()

from core.annotator import annotate_frame, encode_jpeg, encode_mp4_clip
from core.compliance import ViolationResult, check_compliance
from core.events import EventManager, FrameRecord, ViolationEvent
from core.identity_fingerprint import fingerprint_uint64_to_hex
from core.logger import get_logger
from core.recording_env import (
    DEFAULT_REQUIRED_PPE,
    EVIDENCE_VIDEO_FPS,
    EVENT_CROSS_CAM_MAX_HAMMING,
    EVENT_FP_MERGE_MAX_HAMMING,
    EVENT_FP_MERGE_MIN_IOU,
    EVENT_MAX_DURATION_SEC,
    EVENT_ZONE_POST_FINALIZE_SUPPRESS_SEC,
    EVENT_ZONE_SESSION_IDLE_SEC,
    INFERENCE_CORS_ORIGINS,
    POST_RECORD_GRACE_SEC,
    POST_RECORD_MIN_SEC,
    PRE_RECORD_SEC,
    ROLLING_BUFFER_FRAMES,
    SWEEP_INTERVAL_SEC,
)
from core.storage import upload_snapshot
from detectors.manager import ModelRegistry


# ── State ─────────────────────────────────────────────────────────────────────
model_registry: ModelRegistry = ModelRegistry()
event_manager: EventManager = EventManager(
    pre_record_sec=PRE_RECORD_SEC,
    post_record_min_sec=POST_RECORD_MIN_SEC,
    post_record_grace_sec=POST_RECORD_GRACE_SEC,
    event_max_duration_sec=EVENT_MAX_DURATION_SEC,
    rolling_buffer_max_frames=ROLLING_BUFFER_FRAMES,
    cross_camera_max_hamming=EVENT_CROSS_CAM_MAX_HAMMING,
    zone_session_idle_sec=EVENT_ZONE_SESSION_IDLE_SEC,
    zone_post_finalize_suppress_sec=EVENT_ZONE_POST_FINALIZE_SUPPRESS_SEC,
    fingerprint_merge_max_hamming=EVENT_FP_MERGE_MAX_HAMMING,
    fingerprint_merge_min_iou=EVENT_FP_MERGE_MIN_IOU,
)
logger = get_logger("inference")

# ByteTrack state lives inside the YOLO model instance, so concurrent
# detect() calls on the same camera would corrupt the tracker. Serialize
# per-camera with a lazy lock map; different cameras still run in parallel.
_camera_detect_locks: dict[str, asyncio.Lock] = {}
_camera_locks_guard: asyncio.Lock = asyncio.Lock()


async def _detect_lock_for(camera_id: str) -> asyncio.Lock:
    async with _camera_locks_guard:
        lock = _camera_detect_locks.get(camera_id)
        if lock is None:
            lock = asyncio.Lock()
            _camera_detect_locks[camera_id] = lock
        return lock

# Track which cameras we've already warned about for missing
# `confidence_threshold` so we log the fallback once per camera.
_DEFAULT_THRESHOLD_WARNED: set[str] = set()


def _warn_default_threshold_once(camera_id: str) -> None:
    if camera_id in _DEFAULT_THRESHOLD_WARNED:
        return
    _DEFAULT_THRESHOLD_WARNED.add(camera_id)
    logger.debug(
        "No confidence_threshold provided for camera %s; using detector default",
        camera_id,
    )


async def _sweeper_loop(stop_event: asyncio.Event) -> None:
    """Background task: finalize events even when no /detect calls arrive for a camera."""
    while not stop_event.is_set():
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=SWEEP_INTERVAL_SEC)
        except asyncio.TimeoutError:
            pass
        else:
            break

        try:
            now = datetime.now(timezone.utc)
            finalized = await event_manager.sweep(now)
            for event in finalized:
                await _finalize_event_media(event)
            if finalized:
                event_manager.record_for_delivery(finalized, now)
        except Exception as e:
            logger.warning(f"Sweeper iteration failed: {e}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    for noisy in ("uvicorn.access", "watchfiles", "watchfiles.main"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    for noisy in ("ultralytics", "torch"):
        logging.getLogger(noisy).setLevel(logging.WARNING)

    logger.info("Bootstrapping model registry…")
    await model_registry.bootstrap_default(version="default")
    logger.info("Model registry ready ✓")
    logger.info(
        "inference_startup_config",
        extra={
            "ppe_fields": {
                "evidence_video_fps": EVIDENCE_VIDEO_FPS,
                "pre_record_sec": PRE_RECORD_SEC,
                "post_record_min_sec": POST_RECORD_MIN_SEC,
                "post_record_grace_sec": POST_RECORD_GRACE_SEC,
                "event_max_duration_sec": EVENT_MAX_DURATION_SEC,
                "sweep_interval_sec": SWEEP_INTERVAL_SEC,
                "rolling_buffer_frames": ROLLING_BUFFER_FRAMES,
                "event_cross_cam_max_hamming": EVENT_CROSS_CAM_MAX_HAMMING,
                "event_zone_session_idle_sec": EVENT_ZONE_SESSION_IDLE_SEC,
                "event_zone_post_finalize_suppress_sec": EVENT_ZONE_POST_FINALIZE_SUPPRESS_SEC,
                "event_fp_merge_max_hamming": EVENT_FP_MERGE_MAX_HAMMING,
                "event_fp_merge_min_iou": EVENT_FP_MERGE_MIN_IOU,
            }
        },
    )

    stop_event = asyncio.Event()
    sweeper_task = asyncio.create_task(_sweeper_loop(stop_event), name="event-sweeper")
    try:
        yield
    finally:
        logger.info("Shutting down — draining active events.")
        stop_event.set()
        sweeper_task.cancel()
        try:
            await sweeper_task
        except (asyncio.CancelledError, Exception):
            pass

        try:
            now = datetime.now(timezone.utc)
            stragglers = await event_manager.force_finalize_all(now)
            for event in stragglers:
                await _finalize_event_media(event)
            if stragglers:
                event_manager.record_for_delivery(stragglers, now)
        except Exception as e:
            logger.warning(f"Force finalize on shutdown failed: {e}")
        await model_registry.shutdown()
        logger.info("Shutdown complete.")


# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="PPE Inference Service",
    version="1.0.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def add_request_id_header(request: Request, call_next):
    """Echo/propagate ``X-Request-Id`` for log correlation with callers (ingestion, probes)."""
    incoming = (request.headers.get("x-request-id") or "").strip()
    rid = incoming or str(uuid.uuid4())
    request.state.request_id = rid
    response = await call_next(request)
    response.headers["X-Request-Id"] = rid
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=INFERENCE_CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/snapshots", StaticFiles(directory=Path("snapshots"), check_dir=False), name="snapshots")


# ── Schemas ───────────────────────────────────────────────────────────────────
class DetectionOut(BaseModel):
    person_id: str
    bbox: list[float]
    ppe_status: dict[str, bool]
    violation: bool
    missing_ppe: list[str]
    confidence: float


class StartedEventOut(BaseModel):
    id: str
    camera_id: str
    track_id: str
    session_id: str
    started_at: str
    missing_ppe: list[str]
    delta_missing_ppe: list[str]
    confidence: float
    snapshot_url: str
    identity_fingerprint: str = ""


class FinalizedEventOut(BaseModel):
    id: str
    camera_id: str
    track_id: str
    started_at: str
    ended_at: str
    missing_ppe: list[str]
    confidence: float
    snapshot_url: str | None = None
    video_url: str | None = None
    thumbnail_url: str | None = None


class DetectResponse(BaseModel):
    camera_id: str
    timestamp: str
    model_version: str
    detections: list[DetectionOut]
    snapshot_url: str | None = None
    started_events: list[StartedEventOut] = []
    finalized_events: list[FinalizedEventOut] = []


class ModelLoadRequest(BaseModel):
    version: str
    model_class: str
    checkpoint: str | None = None
    activate: bool = False


class ModelSwitchResponse(BaseModel):
    active_version: str
    loaded_versions: list[str]


# ── Helpers ───────────────────────────────────────────────────────────────────
def decode_frame(data: bytes) -> np.ndarray:
    """Decode uploaded image bytes to a BGR numpy array."""
    image = Image.open(io.BytesIO(data)).convert("RGB")
    arr = np.array(image)
    return arr[:, :, ::-1].copy()  # RGB → BGR


async def _capture_started_snapshot(event: ViolationEvent) -> bool:
    """Encode and upload the annotated trigger JPEG for a freshly-opened event.

    Returns ``True`` on success and stores the URL on ``event.snapshot_url``.
    Returns ``False`` if encoding/upload fails — the caller MUST drop the
    event in that case so we never emit a violation without a snapshot.
    """
    record = event.trigger_frame
    if record is None:
        logger.warning(f"Event {event.id[:8]} has no trigger frame; cannot snapshot")
        return False
    try:
        annotated = annotate_frame(record.bgr, record.results)
        jpeg = encode_jpeg(annotated)
        stem = f"{event.started_at.strftime('%Y%m%d_%H%M%S')}_{event.id[:8]}_start"
        url = await upload_snapshot(
            jpeg,
            event.camera_id,
            event.started_at,
            extension="jpg",
            content_type="image/jpeg",
            stem=stem,
        )
        event.snapshot_url = url
        logger.debug(
            "Event %s started track=%s missing=%s snapshot=%s",
            event.id[:8],
            event.track_id,
            sorted(event.active_missing_ppe),
            url,
        )
        return True
    except Exception as e:
        logger.warning(f"Event {event.id[:8]} snapshot upload failed: {e}")
        return False


async def _finalize_event_media(event: ViolationEvent) -> None:
    """Encode and upload the MP4 + final thumbnail for a recording-complete event.

    Idempotent: a second call short-circuits because ``video_url`` is set.
    The trigger ``snapshot_url`` is captured separately at event start, so this
    only produces deferred video evidence.
    """
    if event.video_url:
        return
    frames = event.all_frames()
    if not frames:
        logger.warning(f"Event {event.id[:8]} recording-complete with zero frames")
        return

    annotated = [annotate_frame(record.bgr, record.results) for record in frames]
    # Spec: clip = pre_record_sec + post_record_min_sec, capped to keep the
    # encoder responsive. We also clamp to the actual buffered duration so a
    # tiny event isn't padded to a full 12s.
    spec_duration = PRE_RECORD_SEC + POST_RECORD_MIN_SEC
    actual_duration = len(annotated) / max(1, EVIDENCE_VIDEO_FPS)
    duration_sec = min(60.0, max(1.0, min(spec_duration, actual_duration)))
    stem = f"{event.started_at.strftime('%Y%m%d_%H%M%S')}_{event.id[:8]}"

    try:
        mp4_bytes = await asyncio.to_thread(
            encode_mp4_clip, annotated, duration_sec, EVIDENCE_VIDEO_FPS,
        )
        video_url = await upload_snapshot(
            mp4_bytes,
            event.camera_id,
            event.started_at,
            extension="mp4",
            content_type="video/mp4",
            stem=stem,
        )
        thumbnail_jpeg = encode_jpeg(annotated[-1])
        thumbnail_url = await upload_snapshot(
            thumbnail_jpeg,
            event.camera_id,
            event.started_at,
            extension="jpg",
            content_type="image/jpeg",
            stem=f"{stem}_thumb",
        )
        event.video_url = video_url
        event.thumbnail_url = thumbnail_url
        logger.debug(
            "Event %s video ready track=%s frames=%s url=%s",
            event.id[:8],
            event.track_id,
            len(annotated),
            video_url,
        )
    except Exception as e:
        logger.warning(f"Event {event.id[:8]} video finalize failed: {e}")


# ── Endpoints ─────────────────────────────────────────────────────────────────
@app.get("/health")
async def health():
    model_health = await model_registry.health()
    return {
        "status": "ok",
        "model_loaded": model_health.get("active_version") is not None,
        "active_model_version": model_health.get("active_version"),
        "loaded_model_versions": model_health.get("loaded_versions", []),
        "active_events": event_manager.active_event_count(),
    }


@app.get("/models")
async def list_models():
    return {"models": await model_registry.list_models()}


@app.get("/models/health")
async def models_health():
    return await model_registry.health()


@app.get("/models/health/{version}")
async def model_health(version: str):
    try:
        return await model_registry.health(version)
    except KeyError as exc:
        raise HTTPException(404, str(exc))


@app.post("/models/load")
async def load_model(req: ModelLoadRequest):
    try:
        entry = await model_registry.load_model(
            version=req.version.strip(),
            model_class=req.model_class.strip(),
            checkpoint=req.checkpoint.strip() if req.checkpoint else None,
            activate=req.activate,
        )
        return {
            "version": entry.version,
            "active": entry.active,
            "loaded_at": entry.loaded_at.isoformat(),
        }
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except Exception as exc:
        logger.exception("Model load failed")
        raise HTTPException(500, f"Model load failed: {exc}")


@app.post("/models/switch/{version}", response_model=ModelSwitchResponse)
async def switch_model(version: str):
    try:
        await model_registry.activate(version.strip())
        state = await model_registry.health()
        return ModelSwitchResponse(
            active_version=str(state["active_version"]),
            loaded_versions=list(state["loaded_versions"]),
        )
    except KeyError as exc:
        raise HTTPException(404, str(exc))


@app.post("/models/rollback", response_model=ModelSwitchResponse)
async def rollback_model():
    try:
        await model_registry.rollback()
        state = await model_registry.health()
        return ModelSwitchResponse(
            active_version=str(state["active_version"]),
            loaded_versions=list(state["loaded_versions"]),
        )
    except RuntimeError as exc:
        raise HTTPException(400, str(exc))


@app.delete("/models/{version}")
async def unload_model(version: str, force: bool = False):
    try:
        await model_registry.unload(version.strip(), force=force)
        return {"status": "ok", "unloaded": version}
    except KeyError as exc:
        raise HTTPException(404, str(exc))
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(400, str(exc))


@app.post("/detect", response_model=DetectResponse)
async def detect(
    frame: UploadFile = File(..., description="JPEG or PNG frame"),
    camera_id: str = Form(...),
    timestamp: str = Form(..., description="ISO8601 timestamp"),
    required_ppe: str = Form(
        default=DEFAULT_REQUIRED_PPE,
        description="Comma-separated list of required PPE for this zone",
    ),
    confidence_threshold: float | None = Form(
        default=None,
        description="Optional per-camera confidence override (0.05 - 1.0)",
    ),
    model_version: str | None = Form(
        default=None,
        description="Optional model version override. Defaults to active version.",
    ),
    zone_id: str | None = Form(
        default=None,
        description="Optional zone UUID for cross-camera violation deduplication",
    ),
):
    """Run PPE detection on a single frame.

    - Decodes the upload, runs the detector + compliance check, and updates the
      per-track event lifecycle.
    - Encoding and upload happen only on event finalization (event end), not
      per frame, so /detect stays fast.
    - Returns recently finalized events so the ingestion worker can post one
      violation per real event.
    """
    raw = await frame.read()
    try:
        bgr = decode_frame(raw)
    except Exception as e:
        raise HTTPException(400, f"Invalid image: {e}")

    try:
        detected_at = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
    except ValueError:
        detected_at = datetime.now(timezone.utc)
    if detected_at.tzinfo is None:
        detected_at = detected_at.replace(tzinfo=timezone.utc)

    zone_required = [p.strip() for p in required_ppe.split(",") if p.strip()]
    if confidence_threshold is not None and not (0.05 <= confidence_threshold <= 1.0):
        raise HTTPException(400, "confidence_threshold must be between 0.05 and 1.0")
    if confidence_threshold is None:
        _warn_default_threshold_once(camera_id)

    requested_model_version = model_version.strip() if model_version else None
    try:
        lease = await model_registry.acquire(requested_model_version)
    except KeyError as exc:
        raise HTTPException(404, str(exc))
    except RuntimeError as exc:
        raise HTTPException(503, str(exc))

    detect_lock = await _detect_lock_for(camera_id)
    try:
        async with detect_lock:
            raw_detections = lease.detector.detect(
                bgr, confidence_threshold=confidence_threshold,
            )
    finally:
        await lease.release()
    results: list[ViolationResult] = check_compliance(raw_detections, zone_required)

    record = FrameRecord(detected_at=detected_at, bgr=bgr, results=results)
    await event_manager.record_frame(camera_id, record)
    z_clean = (zone_id or "").strip() or None
    opened_events = await event_manager.update_with_results(
        camera_id, record, zone_id=z_clean,
    )

    # Snapshot upload happens synchronously on the hot path so we honour the
    # "no snapshot, no violation" invariant. Local-disk uploads are sub-ms;
    # Supabase uploads add a few ms but the call still keeps p95 well under
    # the per-frame budget at production fps.
    snapshot_ready: list[ViolationEvent] = []
    for event in opened_events:
        if await _capture_started_snapshot(event):
            snapshot_ready.append(event)
    if snapshot_ready:
        event_manager.record_started(snapshot_ready, detected_at)

    ready_for_video = await event_manager.sweep(detected_at)
    for event in ready_for_video:
        await _finalize_event_media(event)
    if ready_for_video:
        event_manager.record_for_delivery(ready_for_video, detected_at)

    started_recent = event_manager.drain_started(detected_at)
    finalized_recent = event_manager.drain_finalized(detected_at)

    return DetectResponse(
        camera_id=camera_id,
        timestamp=detected_at.isoformat(),
        model_version=lease.version,
        detections=[
            DetectionOut(
                person_id=r.person_id,
                bbox=r.bbox,
                ppe_status=r.ppe_status,
                violation=r.violation,
                missing_ppe=r.missing_ppe,
                confidence=r.confidence,
            )
            for r in results
        ],
        snapshot_url=None,
        started_events=[
            StartedEventOut(
                id=event.id,
                camera_id=event.camera_id,
                track_id=event.track_id,
                session_id=event.session_id,
                started_at=event.started_at.isoformat(),
                missing_ppe=sorted(event.last_drained_delta_ppe),
                delta_missing_ppe=sorted(event.last_drained_delta_ppe),
                confidence=round(float(event.confidence_max), 3),
                snapshot_url=str(event.snapshot_url),
                identity_fingerprint=fingerprint_uint64_to_hex(event.identity_fingerprint),
            )
            for event in started_recent
            if event.snapshot_url
        ],
        finalized_events=[
            FinalizedEventOut(
                id=event.id,
                camera_id=event.camera_id,
                track_id=event.track_id,
                started_at=event.started_at.isoformat(),
                ended_at=(event.finalized_at or event.last_seen_at).isoformat(),
                missing_ppe=sorted(event.active_missing_ppe),
                confidence=round(float(event.confidence_max), 3),
                snapshot_url=event.snapshot_url,
                video_url=event.video_url,
                thumbnail_url=event.thumbnail_url,
            )
            for event in finalized_recent
        ],
    )


@app.post("/predict", response_model=DetectResponse)
async def predict(
    frame: UploadFile = File(..., description="JPEG or PNG frame"),
    camera_id: str = Form(...),
    timestamp: str = Form(...),
    required_ppe: str = Form(default=DEFAULT_REQUIRED_PPE),
    confidence_threshold: float | None = Form(default=None),
    model_version: str | None = Form(default=None),
    zone_id: str | None = Form(default=None),
):
    return await detect(
        frame=frame,
        camera_id=camera_id,
        timestamp=timestamp,
        required_ppe=required_ppe,
        confidence_threshold=confidence_threshold,
        model_version=model_version,
        zone_id=zone_id,
    )
