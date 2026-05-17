import argparse
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")

import cv2

import ppe_custom  # noqa: F401 — PPE-YOLOv11s custom parse_model before weights load
from ultralytics import YOLO

_PLACEHOLDER_RTSP = "rtsp://127.0.0.1:554/placeholder-replace-in-env"

# Override with CAMERA_1_* / CAMERA_2_* in inference/.env — no credentials are shipped in-repo.
_DEFAULT_CAMERAS: dict[int, tuple[str, str]] = {
    1: ("Camera 01", _PLACEHOLDER_RTSP),
    2: ("Camera 02", _PLACEHOLDER_RTSP),
}


def _camera_config(index: int) -> tuple[str, str]:
    name_key, url_key = (
        ("CAMERA_1_NAME", "CAMERA_1_URL")
        if index == 1
        else ("CAMERA_2_NAME", "CAMERA_2_URL")
    )
    default_name, default_url = _DEFAULT_CAMERAS[index]
    name = os.getenv(name_key, "").strip() or default_name
    url = os.getenv(url_key, "").strip() or default_url
    return name, url


def main() -> None:
    parser = argparse.ArgumentParser(description="Quick RTSP + YOLO preview (camera 1 or 2).")
    parser.add_argument(
        "camera",
        nargs="?",
        type=int,
        choices=(1, 2),
        default=1,
        help="Camera index: 1 = Channels/101, 2 = Channels/201 (default: 1)",
    )
    args = parser.parse_args()

    camera_name, rtsp_url = _camera_config(args.camera)

    model = YOLO("./model.pt")
    cap = cv2.VideoCapture(rtsp_url)
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)

    if not cap.isOpened():
        print(f"Failed to connect to {camera_name} @ {rtsp_url}")
        raise SystemExit(1)

    print(f"Connected to {camera_name}")

    while True:
        ret, frame = cap.read()

        if not ret:
            print("Failed to read frame")
            break

        frame = cv2.resize(frame, (640, 360))
        results = model(frame)
        annotated_frame = results[0].plot()
        cv2.imshow(camera_name, annotated_frame)

        if cv2.waitKey(1) & 0xFF == ord("q"):
            break

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
