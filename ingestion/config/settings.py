from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Redis
    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_password: str = ""

    # Inference service
    inference_url: str = "http://localhost:8000"

    # Backend API (to fetch camera list)
    backend_url: str = "http://localhost:4000/api"
    backend_jwt: str = ""                    # service-level JWT for internal calls

    # Ingestion behaviour
    camera_poll_interval: int = 30          # seconds between re-fetching camera list
    frame_queue_name: str = "frames"        # BullMQ queue name

    # RTSP
    rtsp_reconnect_delay: int = 5           # seconds before reconnect attempt

    class Config:
        env_file = ".env"


settings = Settings()
