import asyncio

import httpx

from config.settings import backend_auth_headers, settings
from utils.logger import get_logger

log = get_logger("ingestion.heartbeat")


class HeartbeatWorker:
    def __init__(self, meta_provider=None) -> None:
        self._meta_provider = meta_provider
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
                    meta = {"source": settings.video_source}
                    if self._meta_provider:
                        try:
                            extra = self._meta_provider()
                            if isinstance(extra, dict):
                                meta.update(extra)
                        except Exception as err:
                            log.warning("heartbeat meta_provider failed: %s", err)
                    await client.post(
                        f"{settings.backend_url}/system/heartbeat",
                        headers=headers,
                        json={"service_name": "ingestion", "meta": meta},
                    )
            except Exception as error:
                log.warning("heartbeat failed: %s", error)
            await asyncio.sleep(settings.heartbeat_interval_sec)
