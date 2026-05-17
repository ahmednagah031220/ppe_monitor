from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Redis
    redis_host: str = Field(..., min_length=1, max_length=255)
    redis_port: int = Field(..., ge=1, le=65535)
    redis_password: str = ""

    # Inference service
    inference_url: str = Field(..., min_length=4, max_length=2048)

    # Backend API
    backend_url: str = Field(..., min_length=4, max_length=2048)
    ppe_internal_api_secret: str

    # Ingestion behaviour
    camera_poll_interval: int = Field(..., ge=5, le=3600)
    frame_queue_name: str = Field(..., min_length=1, max_length=128)
    fallback_cameras_json: str = ""
    default_required_ppe: str = Field(..., min_length=1, max_length=512)
    worker_concurrency: int = Field(default=4, ge=1, le=64)
    redis_brpop_timeout_sec: int = Field(..., ge=1, le=120)
    worker_error_sleep_sec: int = Field(..., ge=0, le=120)
    inference_request_timeout_sec: int = Field(..., ge=1, le=300)
    backend_report_timeout_sec: int = Field(..., ge=1, le=120)
    backend_fetch_timeout_sec: int = Field(..., ge=1, le=120)
    heartbeat_interval_sec: int = Field(default=5, ge=1, le=300)
    stream_graceful_shutdown_timeout_sec: int = Field(..., ge=1, le=120)
    violation_cooldown_sec: int = Field(default=30, ge=0, le=3600)
    max_frame_queue_depth: int = Field(default=300, ge=1, le=50_000)
    max_completed_jobs: int = Field(default=5000, ge=1, le=1_000_000)
    max_failed_jobs: int = Field(default=2000, ge=1, le=500_000)
    adaptive_throttle_min_fps: int = Field(default=2, ge=1, le=60)
    adaptive_throttle_max_fps: int = Field(default=12, ge=1, le=60)
    log_level: str = Field(default="INFO", max_length=16)
    log_format: str = Field(default="text", max_length=16)

    # Observability (optional)
    ingestion_log_backend_dedupe: bool = Field(default=False)

    # RTSP
    rtsp_reconnect_delay: int = Field(..., ge=1, le=3600)
    # Unified video source mode: rtsp | file | webcam
    video_source: str = Field(default="rtsp", max_length=16)
    video_path: str = ""
    rtsp_url: str = ""
    webcam_index: int = Field(default=0, ge=0, le=32)
    video_camera_id: str = "11111111-1111-4111-8111-111111111111"
    video_zone_id: str | None = None
    strict_live_mode: bool = False

    @field_validator("ingestion_log_backend_dedupe", mode="before")
    @classmethod
    def _coerce_bool_flag(cls, v: object) -> bool:
        if isinstance(v, bool):
            return v
        if v is None:
            return False
        s = str(v).strip().lower()
        return s in ("1", "true", "yes", "on")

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
        if self.adaptive_throttle_max_fps < self.adaptive_throttle_min_fps:
            raise ValueError("ADAPTIVE_THROTTLE_MAX_FPS must be >= ADAPTIVE_THROTTLE_MIN_FPS")
        secret = self.ppe_internal_api_secret.strip()
        if not secret:
            raise ValueError("PPE_INTERNAL_API_SECRET must be configured")
        if len(secret) < 8:
            raise ValueError("PPE_INTERNAL_API_SECRET must be at least 8 characters")
        self.ppe_internal_api_secret = secret
        lf = self.log_format.strip().lower()
        if lf not in {"text", "json"}:
            raise ValueError("LOG_FORMAT must be text or json")
        self.log_format = lf
        return self

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()


def backend_auth_headers() -> dict[str, str]:
    return {"X-PPE-Internal-Api-Secret": settings.ppe_internal_api_secret}
