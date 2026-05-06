#!/usr/bin/env python3
"""
PPE Ingestion Service — entrypoint.

Starts two concurrent async services:
  1. StreamManager  — reads RTSP streams, enqueues frames to Redis
  2. InferenceWorker — dequeues frames, calls inference, reports violations
"""

import asyncio
import signal
import sys

from dotenv import load_dotenv
load_dotenv()

from workers.stream_manager import StreamManager
from workers.inference_worker import InferenceWorker
from config.settings import settings


async def main() -> None:
    print("=" * 55)
    print("  PPE Ingestion Service")
    print("=" * 55)

    manager = StreamManager()
    worker  = InferenceWorker(concurrency=settings.worker_concurrency)

    loop = asyncio.get_running_loop()

    # Graceful shutdown on SIGINT / SIGTERM
    stop_event = asyncio.Event()

    def _handle_signal():
        print("\n[main] Shutdown signal received…")
        stop_event.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, _handle_signal)

    try:
        await manager.start()
        await worker.start()

        print("[main] Ingestion service running. Ctrl-C to stop.\n")
        await stop_event.wait()

    finally:
        print("[main] Stopping services…")
        await worker.stop()
        await manager.stop()
        print("[main] Clean shutdown complete.")


if __name__ == "__main__":
    asyncio.run(main())
