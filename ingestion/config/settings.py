from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Redis
    redis_host: str
    redis_port: int
    redis_password: str = ""

    # Inference service
    inference_url: str

    # Backend API (to fetch camera list)
    backend_url: str
    # Preferred: shared secret (header X-PPE-Internal-Api-Secret). Do not expose to browsers.
    ppe_internal_api_secret: str = ""
    # Legacy: Bearer JWT (e.g. long-lived admin token) if secret not set
    backend_jwt: str = ""

    # Ingestion behaviour
    camera_poll_interval: int
    frame_queue_name: str
    fallback_cameras_json: str = ""
    default_required_ppe: str
    worker_concurrency: int
    redis_brpop_timeout_sec: int
    worker_error_sleep_sec: int
    inference_request_timeout_sec: int
    backend_report_timeout_sec: int
    backend_fetch_timeout_sec: int
    stream_graceful_shutdown_timeout_sec: int

    # RTSP
    rtsp_reconnect_delay: int

    class Config:
        env_file = ".env"


settings = Settings()


def backend_auth_headers() -> dict[str, str]:
    """Auth for ingestion → Node API (internal secret preferred over embedding JWTs in env)."""
    if settings.ppe_internal_api_secret:
        return {"X-PPE-Internal-Api-Secret": settings.ppe_internal_api_secret}
    if settings.backend_jwt:
        return {"Authorization": f"Bearer {settings.backend_jwt}"}
    return {}
