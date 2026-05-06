import io
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()

from core.annotator import annotate_frame, encode_jpeg
from core.compliance import ViolationResult, check_compliance
from core.storage import upload_snapshot
from models.base import PPEDetector
from models.factory import load_detector

def require_env(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value

DEFAULT_REQUIRED_PPE = require_env("DEFAULT_REQUIRED_PPE")
INFERENCE_CORS_ORIGINS = [
    origin.strip()
    for origin in require_env("INFERENCE_CORS_ORIGINS").split(",")
    if origin.strip()
]


# ── State ─────────────────────────────────────────────────────────────────────
detector: PPEDetector | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global detector
    print("[inference] Loading model…")
    detector = load_detector()
    print(f"[inference] Model ready ✓")
    yield
    print("[inference] Shutting down.")


# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="PPE Inference Service",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=INFERENCE_CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Schemas ───────────────────────────────────────────────────────────────────
class DetectionOut(BaseModel):
    person_id: str
    bbox: list[float]
    ppe_status: dict[str, bool]
    violation: bool
    missing_ppe: list[str]
    confidence: float


class DetectResponse(BaseModel):
    camera_id: str
    timestamp: str
    detections: list[DetectionOut]
    snapshot_url: str | None = None


# ── Helpers ───────────────────────────────────────────────────────────────────
def decode_frame(data: bytes) -> np.ndarray:
    """Decode uploaded image bytes to a BGR numpy array."""
    image = Image.open(io.BytesIO(data)).convert("RGB")
    arr   = np.array(image)
    return arr[:, :, ::-1].copy()   # RGB → BGR


# ── Endpoints ─────────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": detector is not None}


@app.post("/detect", response_model=DetectResponse)
async def detect(
    frame:        UploadFile = File(..., description="JPEG or PNG frame"),
    camera_id:    str        = Form(...),
    timestamp:    str        = Form(..., description="ISO8601 timestamp"),
    required_ppe: str        = Form(
        default=DEFAULT_REQUIRED_PPE,
        description="Comma-separated list of required PPE for this zone"
    ),
):
    """
    Run PPE detection on a single frame.

    - Accepts multipart/form-data with a frame image + metadata
    - Returns structured detections with violation flags
    - Uploads an annotated snapshot to Supabase Storage if any violation found
    """
    if detector is None:
        raise HTTPException(503, "Model not loaded yet")

    # ── Decode frame ──────────────────────────────────────────────────────────
    raw = await frame.read()
    try:
        bgr = decode_frame(raw)
    except Exception as e:
        raise HTTPException(400, f"Invalid image: {e}")

    # ── Parse timestamp ───────────────────────────────────────────────────────
    try:
        detected_at = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
    except ValueError:
        detected_at = datetime.now(timezone.utc)

    # ── Parse required_ppe ────────────────────────────────────────────────────
    zone_required = [p.strip() for p in required_ppe.split(",") if p.strip()]

    # ── Inference ─────────────────────────────────────────────────────────────
    raw_detections = detector.detect(bgr)

    # ── Compliance check ──────────────────────────────────────────────────────
    results: list[ViolationResult] = check_compliance(raw_detections, zone_required)

    # ── Snapshot upload (only on violations) ──────────────────────────────────
    snapshot_url: str | None = None
    has_violation = any(r.violation for r in results)

    if has_violation:
        try:
            annotated  = annotate_frame(bgr, results)
            jpeg_bytes = encode_jpeg(annotated)
            snapshot_url = await upload_snapshot(jpeg_bytes, camera_id, detected_at)
        except Exception as e:
            # Non-fatal — log and continue; violation is still returned
            print(f"[inference] Snapshot upload failed: {e}")

    # ── Response ──────────────────────────────────────────────────────────────
    return DetectResponse(
        camera_id=camera_id,
        timestamp=detected_at.isoformat(),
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
        snapshot_url=snapshot_url,
    )
