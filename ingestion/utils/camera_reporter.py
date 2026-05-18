import httpx

from config.settings import backend_auth_headers, settings
from utils.logger import get_logger

log = get_logger("ingestion.camera_reporter")


async def report_camera_connections(reports: list[dict]) -> None:
    if not reports:
        return
    headers = backend_auth_headers()
    try:
        async with httpx.AsyncClient(timeout=settings.backend_fetch_timeout_sec) as client:
            resp = await client.post(
                f"{settings.backend_url}/system/cameras/connection-report",
                headers=headers,
                json={"cameras": reports},
            )
            resp.raise_for_status()
    except Exception as error:
        log.warning("camera connection report failed: %s", error)
