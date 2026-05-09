"""Capture transient pipeline state.

Reads Redis (frame queue depth + inference latency EWMA) and tails the
ingestion log to extract the recent throttle target and queue trend. Emits
text on stdout and JSON to PERF_OUT.

Designed to run from the ingestion venv (has redis client). Falls back to
docker exec on the redis container if the redis library isn't importable.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import statistics
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
LOG_PATH = ROOT_DIR / ".run" / "ingestion.log"
PERF_OUT = os.getenv("PERF_OUT", "/tmp/perf_pipeline.json")

REDIS_HOST = os.getenv("REDIS_HOST", "localhost")
REDIS_PORT = int(os.getenv("REDIS_PORT", "6379"))
REDIS_PASSWORD = os.getenv("REDIS_PASSWORD") or None
REDIS_CONTAINER = os.getenv("REDIS_DOCKER_CONTAINER", "ppe_monitor-redis-1")

QUEUE_DEPTH_RE = re.compile(r"queue depth:\s*(\d+)")
THROTTLE_TARGET_RE = re.compile(r"throttle target:\s*(\d+)\s*fps")
LATENCY_RE = re.compile(r"latency=([\d.]+)ms")
LATENCY_EWMA_RE = re.compile(r"ewma=([\d.]+)ms")


def redis_via_lib() -> dict | None:
    try:
        import redis  # type: ignore
    except Exception:
        return None
    try:
        client = redis.Redis(
            host=REDIS_HOST,
            port=REDIS_PORT,
            password=REDIS_PASSWORD,
            decode_responses=True,
            socket_timeout=2,
        )
        return {
            "wait":      client.llen("bull:frames:wait"),
            "active":    client.llen("bull:frames:active"),
            "completed": client.llen("bull:frames:completed"),
            "failed":    client.llen("bull:frames:failed"),
            "ewma_ms":   client.get("ppe:inference:latency_ms"),
        }
    except Exception as exc:
        print(f"[probe:pipeline] redis lib failed: {exc}", file=sys.stderr)
        return None


def redis_via_docker() -> dict | None:
    if not shutil.which("docker"):
        return None
    base = ["docker", "exec", REDIS_CONTAINER, "redis-cli"]

    def call(*args: str) -> str:
        try:
            out = subprocess.run(
                [*base, *args],
                capture_output=True,
                text=True,
                check=True,
                timeout=5,
            )
            return out.stdout.strip()
        except Exception:
            return ""

    try:
        return {
            "wait":      int(call("LLEN", "bull:frames:wait") or 0),
            "active":    int(call("LLEN", "bull:frames:active") or 0),
            "completed": int(call("LLEN", "bull:frames:completed") or 0),
            "failed":    int(call("LLEN", "bull:frames:failed") or 0),
            "ewma_ms":   call("GET", "ppe:inference:latency_ms") or None,
        }
    except Exception as exc:
        print(f"[probe:pipeline] docker redis-cli failed: {exc}", file=sys.stderr)
        return None


def tail_log_metrics(lines: int = 200) -> dict:
    if not LOG_PATH.exists():
        return {"queue_depths": [], "throttle_targets": [], "latency_ms": []}

    with LOG_PATH.open("r", errors="replace") as f:
        tail = f.readlines()[-lines:]

    queue_depths: list[int] = []
    throttle_targets: list[int] = []
    latency_samples: list[float] = []
    latency_ewma: list[float] = []

    for line in tail:
        m = QUEUE_DEPTH_RE.search(line)
        if m:
            queue_depths.append(int(m.group(1)))
        m = THROTTLE_TARGET_RE.search(line)
        if m:
            throttle_targets.append(int(m.group(1)))
        m = LATENCY_RE.search(line)
        if m:
            try:
                latency_samples.append(float(m.group(1)))
            except ValueError:
                pass
        m = LATENCY_EWMA_RE.search(line)
        if m:
            try:
                latency_ewma.append(float(m.group(1)))
            except ValueError:
                pass

    return {
        "queue_depths": queue_depths,
        "throttle_targets": throttle_targets,
        "latency_ms": latency_samples,
        "latency_ewma_ms": latency_ewma,
    }


def summarize(values: list[float]) -> dict:
    if not values:
        return {"n": 0}
    return {
        "n":      len(values),
        "mean":   round(statistics.mean(values), 2),
        "median": round(statistics.median(values), 2),
        "max":    round(max(values), 2),
    }


def main() -> int:
    redis_state = redis_via_lib()
    source = "redis-lib"
    if redis_state is None:
        redis_state = redis_via_docker()
        source = "docker-redis-cli"
    if redis_state is None:
        print("[probe:pipeline] could not query redis", file=sys.stderr)
        redis_state = {"wait": None, "active": None, "completed": None, "failed": None, "ewma_ms": None}
        source = "unavailable"

    log_metrics = tail_log_metrics()

    qd = redis_state.get("wait")
    qa = redis_state.get("active")
    qc = redis_state.get("completed")
    qf = redis_state.get("failed")
    ewma = redis_state.get("ewma_ms")

    print(f"[perf:pipeline] redis source                = {source}")
    print(f"[perf:pipeline] inference latency EWMA (ms) = {ewma}")
    print(f"[perf:pipeline] frame queue wait            = {qd}")
    print(f"[perf:pipeline] frame queue active          = {qa}")
    print(f"[perf:pipeline] frame queue completed       = {qc}")
    print(f"[perf:pipeline] frame queue failed          = {qf}")

    if log_metrics["queue_depths"]:
        s = summarize([float(x) for x in log_metrics["queue_depths"]])
        print(f"[perf:pipeline] log queue depth (last {s['n']:>3} samples)  median={s['median']:>5.1f}  max={s['max']:>5.1f}")
    if log_metrics["throttle_targets"]:
        last = log_metrics["throttle_targets"][-1]
        s = summarize([float(x) for x in log_metrics["throttle_targets"]])
        print(f"[perf:pipeline] adaptive throttle fps (last {s['n']:>3} samples) current={last}  median={s['median']}")
    if log_metrics["latency_ms"]:
        s = summarize(log_metrics["latency_ms"])
        print(f"[perf:pipeline] inference call latency (last {s['n']:>3} samples) median={s['median']}ms  max={s['max']}ms")

    out = {
        "redis_source": source,
        "redis": redis_state,
        "log_metrics": {
            "queue_depth": summarize([float(x) for x in log_metrics["queue_depths"]]),
            "throttle_fps": summarize([float(x) for x in log_metrics["throttle_targets"]]),
            "inference_latency_ms": summarize(log_metrics["latency_ms"]),
            "inference_latency_ewma_ms": summarize(log_metrics["latency_ewma_ms"]),
        },
    }

    os.makedirs(os.path.dirname(PERF_OUT), exist_ok=True)
    with open(PERF_OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)
    print(f"[perf:pipeline] wrote {PERF_OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
