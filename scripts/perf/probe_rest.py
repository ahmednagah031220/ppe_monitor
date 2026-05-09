"""Measure REST + inference latency.

Reads PROBE_TOKEN from env (admin JWT minted by test_e2e.sh) and times every
endpoint that the frontend depends on. Emits a human-readable text block on
stdout and a machine-parseable JSON document to PERF_OUT.

Designed to run from the inference venv so opencv-python-headless is available
to synthesize a small valid JPEG for the inference /detect call. Falls back to
a tiny embedded JPEG if cv2 is unavailable.
"""

from __future__ import annotations

import json
import os
import statistics
import sys
import time
from typing import Iterable

import httpx

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:3000").rstrip("/")
INFERENCE_URL = os.getenv("INFERENCE_URL", "http://localhost:8000").rstrip("/")
PERF_OUT = os.getenv("PERF_OUT", "/tmp/perf_rest.json")
PROBE_TOKEN = os.getenv("PROBE_TOKEN", "").strip()
SAMPLES = int(os.getenv("PROBE_SAMPLES", "20"))
WARMUP = int(os.getenv("PROBE_WARMUP", "2"))
TIMEOUT = float(os.getenv("PROBE_TIMEOUT_SEC", "10"))

if not PROBE_TOKEN:
    print("[probe:rest] missing PROBE_TOKEN", file=sys.stderr)
    sys.exit(2)


def percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    if len(values) == 1:
        return values[0]
    sorted_vals = sorted(values)
    k = (len(sorted_vals) - 1) * pct
    lo = int(k)
    hi = min(lo + 1, len(sorted_vals) - 1)
    weight = k - lo
    return sorted_vals[lo] * (1 - weight) + sorted_vals[hi] * weight


def synth_jpeg() -> bytes:
    """Build a 640x480 sample frame so /detect has something realistic to chew on."""
    try:
        import cv2  # type: ignore
        import numpy as np

        img = np.full((480, 640, 3), 32, dtype=np.uint8)
        cv2.rectangle(img, (240, 120), (400, 440), (200, 180, 140), -1)
        cv2.circle(img, (320, 110), 60, (210, 190, 150), -1)
        ok, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
        if ok:
            return bytes(buf)
    except Exception:
        pass
    # Minimal 1x1 black JPEG fallback (will not produce detections but will exercise the endpoint).
    return bytes(
        bytearray.fromhex(
            "ffd8ffe000104a46494600010100000100010000ffdb0043"
            "00080606070605080707070909080a0c140d0c0b0b0c1912"
            "130f141d1a1f1e1d1a1c1c20242e2720222c231c1c283729"
            "2c30313434341f27393d38323c2e333432ffdb0043010909"
            "090c0b0c180d0d1832211c213232323232323232323232323"
            "23232323232323232323232323232323232323232323232323"
            "232323232323232323232323232ffc00011080001000103012"
            "200021101031101ffc4001f000001050101010101010100000"
            "00000000000010203040506070809000a0bffc4007310000201"
            "030302040305050404000001027700010203041105122131410"
            "61351611722718132081442917324a263758215344c2c3d4f6"
            "f7c8d8e7f1ffd9"
        )
    )


def time_request(client: httpx.Client, method: str, url: str, **kwargs) -> float:
    start = time.monotonic()
    resp = client.request(method, url, timeout=TIMEOUT, **kwargs)
    elapsed_ms = (time.monotonic() - start) * 1000.0
    if resp.status_code >= 400:
        print(
            f"[probe:rest] WARN  {method} {url} -> {resp.status_code} "
            f"(body: {resp.text[:120]})"
        )
    return elapsed_ms


def measure(name: str, calls: Iterable[float]) -> dict:
    samples = list(calls)
    return {
        "name": name,
        "n": len(samples),
        "p50_ms": round(percentile(samples, 0.50), 2),
        "p95_ms": round(percentile(samples, 0.95), 2),
        "max_ms": round(max(samples) if samples else 0.0, 2),
        "mean_ms": round(statistics.mean(samples), 2) if samples else 0.0,
    }


def fmt(metric: dict) -> str:
    return (
        f"[perf:rest] {metric['name']:<36} "
        f"n={metric['n']:>3}  "
        f"p50={metric['p50_ms']:>7.2f}ms  "
        f"p95={metric['p95_ms']:>7.2f}ms  "
        f"max={metric['max_ms']:>7.2f}ms"
    )


def main() -> int:
    headers = {"Authorization": f"Bearer {PROBE_TOKEN}"}
    endpoints = [
        ("GET /api/health",                "GET", f"{BACKEND_URL}/api/health",                 None,    False),
        ("GET /api/system/status",         "GET", f"{BACKEND_URL}/api/system/status",          headers, True),
        ("GET /api/violations?limit=50",   "GET", f"{BACKEND_URL}/api/violations?limit=50",    headers, True),
        ("GET /api/violations/analytics",  "GET", f"{BACKEND_URL}/api/violations/analytics",   headers, True),
        ("GET /api/cameras",               "GET", f"{BACKEND_URL}/api/cameras",                headers, True),
        ("GET /api/zones",                 "GET", f"{BACKEND_URL}/api/zones",                  headers, True),
    ]

    results: list[dict] = []

    with httpx.Client(http2=False, follow_redirects=False) as client:
        for label, method, url, hdrs, _auth in endpoints:
            for _ in range(WARMUP):
                try:
                    client.request(method, url, headers=hdrs or {}, timeout=TIMEOUT)
                except Exception:
                    break
            samples: list[float] = []
            for _ in range(SAMPLES):
                try:
                    samples.append(time_request(client, method, url, headers=hdrs or {}))
                except Exception as exc:
                    print(f"[probe:rest] {label} failed: {exc}")
                    break
            metric = measure(label, samples)
            results.append(metric)
            print(fmt(metric))

        # Inference /detect direct: synthesize a small JPEG and POST it.
        jpeg = synth_jpeg()
        from datetime import datetime, timezone

        def detect_payload() -> dict:
            return {
                "camera_id": "perf-probe",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "required_ppe": "helmet",
            }

        for _ in range(WARMUP):
            try:
                client.post(
                    f"{INFERENCE_URL}/detect",
                    files={"frame": ("frame.jpg", jpeg, "image/jpeg")},
                    data=detect_payload(),
                    timeout=TIMEOUT,
                )
            except Exception:
                break

        infer_samples: list[float] = []
        for _ in range(SAMPLES):
            try:
                start = time.monotonic()
                resp = client.post(
                    f"{INFERENCE_URL}/detect",
                    files={"frame": ("frame.jpg", jpeg, "image/jpeg")},
                    data=detect_payload(),
                    timeout=TIMEOUT,
                )
                elapsed_ms = (time.monotonic() - start) * 1000.0
                if resp.status_code >= 400:
                    print(
                        f"[probe:rest] WARN  POST /detect -> {resp.status_code} "
                        f"(body: {resp.text[:160]})"
                    )
                infer_samples.append(elapsed_ms)
            except Exception as exc:
                print(f"[probe:rest] inference /detect failed: {exc}")
                break

        infer_metric = measure("POST /detect (inference)", infer_samples)
        results.append(infer_metric)
        print(fmt(infer_metric))

    out = {
        "samples_per_endpoint": SAMPLES,
        "warmup": WARMUP,
        "endpoints": results,
    }
    os.makedirs(os.path.dirname(PERF_OUT), exist_ok=True)
    with open(PERF_OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)
    print(f"[perf:rest] wrote {PERF_OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
