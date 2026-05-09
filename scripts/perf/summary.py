"""Bottleneck rollup.

Reads PERF_REST and PERF_PIPELINE JSON, ranks hotspots, and prints
deterministic suggestions tied to the numbers. Uses stdlib only.
"""

from __future__ import annotations

import json
import os
import sys
from typing import Iterable

PERF_REST = os.getenv("PERF_REST", "")
PERF_PIPELINE = os.getenv("PERF_PIPELINE", "")


def load(path: str) -> dict | None:
    if not path:
        return None
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as exc:
        print(f"[summary] could not read {path}: {exc}", file=sys.stderr)
        return None


def slowest(endpoints: Iterable[dict]) -> dict | None:
    best: dict | None = None
    for ep in endpoints:
        if not ep or not ep.get("n"):
            continue
        if best is None or ep["p95_ms"] > best["p95_ms"]:
            best = ep
    return best


def suggestions_rest(slow: dict | None, infer: dict | None) -> list[str]:
    out: list[str] = []
    if not slow:
        return out
    name = slow.get("name", "?")
    p95 = float(slow.get("p95_ms", 0))

    if "analytics" in name and p95 > 200:
        out.append(
            "/api/violations/analytics p95 is high. Either materialize the rollup "
            "into a daily summary table or add a covering index on (detected_at, status)."
        )
    if name.startswith("GET /api/violations") and "analytics" not in name and p95 > 150:
        out.append(
            "Listing violations is slow. Confirm there's an index on "
            "(detected_at DESC, camera_id) and that the LIMIT path doesn't trigger a "
            "full scan; pagination should be keyset rather than offset."
        )
    if name == "GET /api/system/status" and p95 > 250:
        out.append(
            "/api/system/status p95 is high; the inference HTTP probe runs synchronously. "
            "Cache the result for ~2s or move the probe to a background refresher."
        )
    if name.startswith("GET /api/cameras") and p95 > 150:
        out.append(
            "Cameras list latency is unexpected. Check that deactivateCamerasWithoutZone "
            "isn't taking the slow path; consider gating it to a periodic job rather than "
            "running on every GET."
        )

    if infer and infer.get("n") and float(infer.get("p95_ms", 0)) > 100:
        out.append(
            f"Inference /detect p95 = {infer['p95_ms']}ms is over budget for live RTSP. "
            "Either reduce input image size before encoding, batch frames, or move from "
            "yolov8n CPU to GPU/half-precision."
        )
    return out


def suggestions_pipeline(pipeline: dict) -> list[str]:
    out: list[str] = []
    redis = pipeline.get("redis", {}) if pipeline else {}
    log = pipeline.get("log_metrics", {}) if pipeline else {}

    failed = redis.get("failed") or 0
    completed = redis.get("completed") or 0
    wait = redis.get("wait") or 0

    try:
        ewma = float(redis.get("ewma_ms") or 0)
    except (TypeError, ValueError):
        ewma = 0.0

    if isinstance(failed, int) and failed > 0:
        out.append(
            f"{failed} frames are sitting on bull:frames:failed. Inspect the "
            "ingestion log for inference 4xx/5xx and consider a dead-letter handler "
            "instead of letting them pile up."
        )
    if isinstance(completed, int) and completed > 5000:
        out.append(
            f"{completed} entries on bull:frames:completed indicate the queue isn't "
            "trimming completed jobs. Add a TTL or run a periodic LTRIM on the list."
        )
    if isinstance(wait, int) and wait > 60:
        out.append(
            f"Wait queue depth is {wait}. The adaptive throttle should be reducing "
            "ingest fps; verify ADAPTIVE_THROTTLE_MAX_FPS isn't pinned too high."
        )

    qd = (log.get("queue_depth") or {})
    if qd.get("n", 0) and qd.get("max", 0) > 100:
        out.append(
            f"Recent peak queue depth was {qd['max']}; close to MAX_FRAME_QUEUE_DEPTH. "
            "Ingestion is dropping frames under load. Lower max fps, or scale workers."
        )

    lat = (log.get("inference_latency_ms") or {})
    if lat.get("n", 0) and lat.get("median", 0) > 60:
        out.append(
            f"Inference per-call median is {lat['median']}ms in production logs. "
            "Run the perf probe inference number for a controlled comparison; if the "
            "delta is large, frame size or warm-up is the variable."
        )
    if ewma > 80:
        out.append(
            f"Inference EWMA latency is {ewma:.1f}ms; live throughput will degrade. "
            "Consider model quantization or downscaling input frames before /detect."
        )

    return out


def main() -> int:
    rest = load(PERF_REST) or {}
    pipeline = load(PERF_PIPELINE) or {}

    endpoints = rest.get("endpoints") or []
    rest_only = [ep for ep in endpoints if "POST /detect" not in ep.get("name", "")]
    inference = next((ep for ep in endpoints if "POST /detect" in ep.get("name", "")), None)

    slow_rest = slowest(rest_only)

    print()
    print("=== Bottleneck summary ===")

    if slow_rest:
        print(
            f"Slowest REST endpoint    : {slow_rest['name']:<32} "
            f"p50={slow_rest['p50_ms']}ms  p95={slow_rest['p95_ms']}ms  max={slow_rest['max_ms']}ms"
        )
    else:
        print("Slowest REST endpoint    : (no data)")

    if inference:
        print(
            f"Inference /detect        : "
            f"p50={inference['p50_ms']}ms  p95={inference['p95_ms']}ms  max={inference['max_ms']}ms"
        )

    redis = pipeline.get("redis", {})
    if redis:
        print(
            f"Frame queue              : "
            f"wait={redis.get('wait')}  active={redis.get('active')}  "
            f"completed={redis.get('completed')}  failed={redis.get('failed')}"
        )
    ewma = redis.get("ewma_ms") if redis else None
    if ewma is not None:
        print(f"Inference EWMA           : {ewma} ms")

    print()
    print("Suggested optimisations:")
    suggestions: list[str] = []
    suggestions.extend(suggestions_rest(slow_rest, inference))
    suggestions.extend(suggestions_pipeline(pipeline))

    if not suggestions:
        print("  - No threshold breaches detected. Save these numbers as the new baseline.")
    else:
        for line in suggestions:
            print(f"  - {line}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
