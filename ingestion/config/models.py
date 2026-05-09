from pydantic import BaseModel, Field


class Camera(BaseModel):
    id: str
    name: str
    rtsp_url: str
    inference_fps: int = 1          # 1–5, configured per camera in DB
    detection_confidence: float | None = None
    zone_id: str | None = None
    required_ppe: list[str] = Field(default_factory=list)    # fetched from the zone
    status: str = "active"
