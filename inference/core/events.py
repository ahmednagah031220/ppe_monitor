"""Per-track violation event lifecycle.

Each unique track id in a camera's frame opens at most one ViolationEvent.
The event lifecycle is two-phase:

* Phase A (recording-complete): once ``post_record_min_sec`` has elapsed since
  the event started, the recording window closes and the event becomes eligible
  for media (video) finalization. The track may still be in view at this point.
* Phase B (track silent): once the track has been silent for
  ``post_record_grace_sec``, the event is removed from the active set and its
  track id enters ``_recent_track_locks`` to suppress immediate reopens.

The EventManager is async-safe via per-camera locks. Callers may freely
``record_frame``, ``update_with_results``, ``sweep``, and ``drain_finalized``
from ``/detect`` request handlers and from a background sweeper task.
"""

from __future__ import annotations

import asyncio
import uuid
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Iterable

import numpy as np

from core.compliance import ViolationResult


@dataclass
class FrameRecord:
    """A single frame plus the per-frame compliance results."""

    detected_at: datetime
    bgr: np.ndarray
    results: list[ViolationResult]


@dataclass
class ViolationEvent:
    """One in-progress (or just-finalized) violation for a single tracked person."""

    id: str
    camera_id: str
    track_id: str
    started_at: datetime
    last_seen_at: datetime
    missing_ppe: set[str] = field(default_factory=set)
    confidence_max: float = 0.0
    pre_buffer: list[FrameRecord] = field(default_factory=list)
    post_buffer: list[FrameRecord] = field(default_factory=list)
    finalized_at: datetime | None = None
    snapshot_url: str | None = None
    video_url: str | None = None
    thumbnail_url: str | None = None
    recording_complete: bool = False
    recording_completed_at: datetime | None = None
    trigger_frame: FrameRecord | None = None

    def all_frames(self) -> list[FrameRecord]:
        return [*self.pre_buffer, *self.post_buffer]

    def to_payload(self) -> dict:
        return {
            "id": self.id,
            "camera_id": self.camera_id,
            "track_id": self.track_id,
            "started_at": self.started_at.isoformat(),
            "ended_at": (self.finalized_at or self.last_seen_at).isoformat(),
            "missing_ppe": sorted(self.missing_ppe),
            "confidence": round(float(self.confidence_max), 3),
            "snapshot_url": self.snapshot_url,
            "video_url": self.video_url,
            "thumbnail_url": self.thumbnail_url,
        }


class EventManager:
    """Owns per-camera rolling pre-buffers and the active violation events."""

    def __init__(
        self,
        pre_record_sec: float,
        post_record_min_sec: float,
        post_record_grace_sec: float,
        event_max_duration_sec: float,
        rolling_buffer_max_frames: int,
        finalized_retention_sec: float = 30.0,
        started_retention_sec: float = 30.0,
        max_active_events_per_camera: int = 8,
    ) -> None:
        self.pre_record_sec = max(1.0, float(pre_record_sec))
        self.post_record_min_sec = max(0.0, float(post_record_min_sec))
        self.post_record_grace_sec = max(0.1, float(post_record_grace_sec))
        self.event_max_duration_sec = max(self.post_record_min_sec, float(event_max_duration_sec))
        self.rolling_buffer_max_frames = max(2, int(rolling_buffer_max_frames))
        self.finalized_retention_sec = max(1.0, float(finalized_retention_sec))
        self.started_retention_sec = max(1.0, float(started_retention_sec))
        self.max_active_events_per_camera = max(1, int(max_active_events_per_camera))

        self._rolling: dict[str, deque[FrameRecord]] = {}
        self._active: dict[str, dict[str, ViolationEvent]] = {}
        self._finalized: deque[tuple[datetime, ViolationEvent]] = deque()
        self._started: deque[tuple[datetime, ViolationEvent]] = deque()
        self._recent_track_locks: dict[str, dict[str, datetime]] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self._global_lock = asyncio.Lock()

    async def _lock_for(self, camera_id: str) -> asyncio.Lock:
        async with self._global_lock:
            lock = self._locks.get(camera_id)
            if lock is None:
                lock = asyncio.Lock()
                self._locks[camera_id] = lock
            return lock

    async def record_frame(self, camera_id: str, record: FrameRecord) -> None:
        """Append a frame to the camera's rolling pre-buffer and to any active event."""
        lock = await self._lock_for(camera_id)
        async with lock:
            buffer = self._rolling.setdefault(
                camera_id, deque(maxlen=self.rolling_buffer_max_frames)
            )
            buffer.append(record)

            for event in self._active.get(camera_id, {}).values():
                # Once the recording window is closed we stop appending so the
                # MP4 stays bounded at exactly pre + post_record_min_sec frames.
                if not event.recording_complete:
                    event.post_buffer.append(record)

    async def update_with_results(
        self, camera_id: str, record: FrameRecord
    ) -> list[ViolationEvent]:
        """Open new events for unseen track ids and extend in-progress events.

        Returns the list of events that were *newly opened* in this call so the
        caller can capture an annotated snapshot for each before responding.
        """
        lock = await self._lock_for(camera_id)
        async with lock:
            active = self._active.setdefault(camera_id, {})
            rolling = self._rolling.get(camera_id, deque())
            track_locks = self._recent_track_locks.setdefault(camera_id, {})
            self._purge_track_locks(camera_id, record.detected_at)

            opened: list[ViolationEvent] = []

            for result in record.results:
                if not result.violation or not result.missing_ppe:
                    continue
                track_id = str(result.person_id)

                # Already tracking this person? Just extend the event.
                event = active.get(track_id)
                if event is not None:
                    event.last_seen_at = record.detected_at
                    event.missing_ppe.update(result.missing_ppe)
                    event.confidence_max = max(event.confidence_max, float(result.confidence))
                    continue

                # Track recently locked (still inside cooldown) — skip so a
                # transient track-id reuse doesn't double-log a violation.
                if track_id in track_locks:
                    continue

                # Brand new track on this camera: open a fresh event.
                if len(active) >= self.max_active_events_per_camera:
                    oldest_key = min(active, key=lambda k: active[k].started_at)
                    active.pop(oldest_key, None)
                event = ViolationEvent(
                    id=uuid.uuid4().hex,
                    camera_id=camera_id,
                    track_id=track_id,
                    started_at=record.detected_at,
                    last_seen_at=record.detected_at,
                    missing_ppe=set(result.missing_ppe),
                    confidence_max=float(result.confidence),
                    pre_buffer=list(rolling),
                    post_buffer=[record],
                    trigger_frame=record,
                )
                active[track_id] = event
                opened.append(event)

            return opened

    def record_started(
        self, events: Iterable[ViolationEvent], now: datetime | None = None
    ) -> None:
        """Make newly-opened events visible to ``drain_started``.

        Only invoke this AFTER the snapshot upload succeeds so an event with no
        snapshot is never emitted to ingestion.
        """
        marker = now or utc_now()
        for event in events:
            self._started.append((marker, event))

    def drain_started(self, now: datetime | None = None) -> list[ViolationEvent]:
        """Return started events still inside the started-retention window."""
        if now is not None:
            self._prune_started(now)
        return [event for _, event in self._started]

    def _prune_started(self, now: datetime) -> None:
        while self._started:
            ts, _ = self._started[0]
            if (now - ts).total_seconds() > self.started_retention_sec:
                self._started.popleft()
            else:
                break

    async def sweep(self, now: datetime) -> list[ViolationEvent]:
        """Run the two-phase lifecycle.

        Phase A: any active event whose ``post_record_min_sec`` has elapsed
        becomes ``recording_complete=True`` and is added to the returned list
        for media (video) finalization. The event stays in ``_active`` so we
        keep extending its visible window for "still in view" tracking.

        Phase B: any active event whose track has been silent longer than
        ``post_record_grace_sec`` is removed from the active set. Its track id
        enters ``_recent_track_locks`` to suppress immediate reopens.

        A hard cap (``event_max_duration_sec``) forces both transitions for an
        event whose track never goes silent.
        """
        ready_for_video: list[ViolationEvent] = []
        cameras = list(self._active.keys())

        for camera_id in cameras:
            lock = await self._lock_for(camera_id)
            async with lock:
                self._purge_track_locks(camera_id, now)
                active = self._active.get(camera_id, {})
                if not active:
                    continue
                track_locks = self._recent_track_locks.setdefault(camera_id, {})

                for track_id in list(active.keys()):
                    event = active[track_id]
                    elapsed_total = (now - event.started_at).total_seconds()
                    elapsed_silent = (now - event.last_seen_at).total_seconds()
                    min_done = elapsed_total >= self.post_record_min_sec
                    grace_done = elapsed_silent >= self.post_record_grace_sec
                    hard_cap = elapsed_total >= self.event_max_duration_sec

                    # Phase A — recording window closed (post_record_min_sec
                    # elapsed). The event stays in _active for "still in view"
                    # tracking; only the recording buffer freezes here.
                    if (min_done or hard_cap) and not event.recording_complete:
                        event.recording_complete = True
                        event.recording_completed_at = now
                        ready_for_video.append(event)

                    # Phase B — track silent past grace, retire from _active.
                    # If Phase A never fired (very short event), force-close
                    # the recording so we still produce a video clip — the
                    # alternative is "no video for short violations" which
                    # contradicts the deferred-evidence guarantee.
                    if grace_done or hard_cap:
                        if not event.recording_complete:
                            event.recording_complete = True
                            event.recording_completed_at = now
                            ready_for_video.append(event)
                        event.finalized_at = now
                        active.pop(track_id, None)
                        # Lock the track id for slightly longer than the
                        # grace window so a tracker reassignment of the same
                        # numeric id doesn't immediately spawn a duplicate.
                        track_locks[track_id] = now

        self._prune_finalized(now)
        return ready_for_video

    async def force_finalize_all(self, now: datetime) -> list[ViolationEvent]:
        """Finalize every active event regardless of timing (used on shutdown)."""
        out: list[ViolationEvent] = []
        cameras = list(self._active.keys())
        for camera_id in cameras:
            lock = await self._lock_for(camera_id)
            async with lock:
                active = self._active.get(camera_id, {})
                for track_id in list(active.keys()):
                    event = active.pop(track_id)
                    event.finalized_at = now
                    if not event.recording_complete:
                        event.recording_complete = True
                        event.recording_completed_at = now
                    out.append(event)
        return out

    def record_for_delivery(
        self, events: Iterable[ViolationEvent], now: datetime | None = None
    ) -> None:
        """Make finalized events visible to ``drain_finalized``."""
        marker = now or utc_now()
        for event in events:
            self._finalized.append((marker, event))

    def _prune_finalized(self, now: datetime) -> None:
        while self._finalized:
            ts, _ = self._finalized[0]
            if (now - ts).total_seconds() > self.finalized_retention_sec:
                self._finalized.popleft()
            else:
                break

    def drain_finalized(self, now: datetime | None = None) -> list[ViolationEvent]:
        """Return finalized events still inside the retention window."""
        if now is not None:
            self._prune_finalized(now)
        return [event for _, event in self._finalized]

    def active_event_count(self, camera_id: str | None = None) -> int:
        if camera_id is not None:
            return len(self._active.get(camera_id, {}))
        return sum(len(events) for events in self._active.values())

    def _purge_track_locks(self, camera_id: str, now: datetime) -> None:
        locks = self._recent_track_locks.get(camera_id)
        if not locks:
            return
        cutoff = self.post_record_grace_sec
        expired = [
            track_id
            for track_id, locked_at in locks.items()
            if (now - locked_at).total_seconds() > cutoff
        ]
        for track_id in expired:
            locks.pop(track_id, None)

    def reset(self) -> None:
        """Drop all in-memory state. Tests use this between cases."""
        self._rolling.clear()
        self._active.clear()
        self._finalized.clear()
        self._started.clear()
        self._recent_track_locks.clear()
        self._locks.clear()


def utc_now() -> datetime:
    return datetime.now(timezone.utc)
