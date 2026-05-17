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
from pathlib import Path

from dotenv import load_dotenv

_INGESTION_ROOT = Path(__file__).resolve().parent
load_dotenv(_INGESTION_ROOT / ".env")

from workers.stream_manager import StreamManager
from workers.inference_worker import InferenceWorker
from workers.heartbeat import HeartbeatWorker
from config.settings import settings
from utils.logger import get_logger

logger = get_logger("ingestion")


async def main() -> None:
    logger.info("=" * 55)
    logger.info("  PPE Ingestion Service")
    logger.info("=" * 55)

    manager = StreamManager()
    worker  = InferenceWorker(concurrency=settings.worker_concurrency)
    heartbeat = HeartbeatWorker()

    loop = asyncio.get_running_loop()

    # Graceful shutdown on SIGINT / SIGTERM
    stop_event = asyncio.Event()

    def _handle_signal():
        logger.info("Shutdown signal received…")
        stop_event.set()

    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, _handle_signal)

    try:
        await manager.start()
        await worker.start()
        await heartbeat.start()

        logger.info("Ingestion service running. Ctrl-C to stop.")
        await stop_event.wait()

    finally:
        logger.info("Stopping services…")
        await heartbeat.stop()
        await worker.stop()
        await manager.stop()
        logger.info("Clean shutdown complete.")


if __name__ == "__main__":
    asyncio.run(main())
