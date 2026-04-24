from pydantic import BaseModel


class Camera(BaseModel):
    id: str
    name: str
    rtsp_url: str
    inference_fps: int = 1          # 1–5, configured per camera in DB
    zone_id: str | None = None
    required_ppe: list[str] = []    # fetched from the zone
    status: str = "active"
