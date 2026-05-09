import asyncio

import httpx

from config.settings import backend_auth_headers, settings
from logging_config import get_logger

log = get_logger("ingestion.heartbeat")


class HeartbeatWorker:
    def __init__(self) -> None:
        self._running = False
        self._task: asyncio.Task | None = None

    async def start(self) -> None:
        self._running = True
        self._task = asyncio.create_task(self._run(), name="heartbeat-worker")
        log.info("heartbeat worker started")

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            self._task = None

    async def _run(self) -> None:
        headers = backend_auth_headers()
        while self._running:
            try:
                async with httpx.AsyncClient(timeout=settings.backend_fetch_timeout_sec) as client:
                    await client.post(
                        f"{settings.backend_url}/system/heartbeat",
                        headers=headers,
                        json={"service_name": "ingestion", "meta": {"source": settings.video_source}},
                    )
            except Exception as error:
                log.warning("heartbeat failed: %s", error)
            await asyncio.sleep(settings.heartbeat_interval_sec)
