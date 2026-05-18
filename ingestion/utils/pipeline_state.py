"""Shared Redis keys for ingestion ↔ inference idle coordination."""

PIPELINE_IDLE_KEY = "ppe:pipeline:idle"
PIPELINE_CONNECTED_CAMERAS_KEY = "ppe:pipeline:connected_cameras"


async def set_pipeline_idle(redis_client, idle: bool) -> None:
    await redis_client.set(PIPELINE_IDLE_KEY, "1" if idle else "0")


async def get_pipeline_idle(redis_client) -> bool:
    raw = await redis_client.get(PIPELINE_IDLE_KEY)
    if raw is None:
        return False
    return raw.decode() if isinstance(raw, bytes) else str(raw) == "1"


async def set_connected_camera_count(redis_client, count: int) -> None:
    await redis_client.set(PIPELINE_CONNECTED_CAMERAS_KEY, str(max(0, count)))
