from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Redis
    redis_host: str
    redis_port: int
    redis_password: str = ""

    # Inference service
    inference_url: str

    # Backend API
    backend_url: str
    ppe_internal_api_secret: str

    # Ingestion behaviour
    camera_poll_interval: int
    frame_queue_name: str
    fallback_cameras_json: str = ""
    default_required_ppe: str
    worker_concurrency: int = 4
    redis_brpop_timeout_sec: int
    worker_error_sleep_sec: int
    inference_request_timeout_sec: int
    backend_report_timeout_sec: int
    backend_fetch_timeout_sec: int
    heartbeat_interval_sec: int = 5
    stream_graceful_shutdown_timeout_sec: int
    violation_cooldown_sec: int = 30
    max_frame_queue_depth: int = 300
    max_completed_jobs: int = 5000
    max_failed_jobs: int = 2000
    adaptive_throttle_min_fps: int = 2
    adaptive_throttle_max_fps: int = 12
    log_format: str = "text"

    # RTSP
    rtsp_reconnect_delay: int
    # Unified video source mode: rtsp | file | webcam
    video_source: str = "rtsp"
    video_path: str = ""
    rtsp_url: str = ""
    webcam_index: int = 0
    video_camera_id: str = "11111111-1111-4111-8111-111111111111"
    video_zone_id: str | None = None
    strict_live_mode: bool = False

    @model_validator(mode="after")
    def validate_video_source(self) -> "Settings":
        source = self.video_source.strip().lower()
        if source not in {"rtsp", "file", "webcam"}:
            raise ValueError("VIDEO_SOURCE must be one of: rtsp, file, webcam")
        self.video_source = source
        if self.strict_live_mode and source != "rtsp":
            raise ValueError("STRICT_LIVE_MODE=true requires VIDEO_SOURCE=rtsp")
        if source == "file" and not self.video_path.strip():
            raise ValueError("VIDEO_PATH is required when VIDEO_SOURCE=file")
        if source == "rtsp" and not self.rtsp_url.strip():
            raise ValueError("RTSP_URL is required when VIDEO_SOURCE=rtsp")
        if self.max_frame_queue_depth < 1:
            raise ValueError("MAX_FRAME_QUEUE_DEPTH must be >= 1")
        if self.max_completed_jobs < 1:
            raise ValueError("MAX_COMPLETED_JOBS must be >= 1")
        if self.max_failed_jobs < 1:
            raise ValueError("MAX_FAILED_JOBS must be >= 1")
        if self.adaptive_throttle_min_fps < 1:
            raise ValueError("ADAPTIVE_THROTTLE_MIN_FPS must be >= 1")
        if self.adaptive_throttle_max_fps < self.adaptive_throttle_min_fps:
            raise ValueError("ADAPTIVE_THROTTLE_MAX_FPS must be >= ADAPTIVE_THROTTLE_MIN_FPS")
        if self.heartbeat_interval_sec < 1:
            raise ValueError("HEARTBEAT_INTERVAL_SEC must be >= 1")
        if not self.ppe_internal_api_secret.strip():
            raise ValueError("PPE_INTERNAL_API_SECRET must be configured")
        return self

    model_config = SettingsConfigDict(env_file=".env")


settings = Settings()


def backend_auth_headers() -> dict[str, str]:
    return {"X-PPE-Internal-Api-Secret": settings.ppe_internal_api_secret}
