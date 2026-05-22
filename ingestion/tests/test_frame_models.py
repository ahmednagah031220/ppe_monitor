from models.frame import EnqueuedFrame, RawFrame
from models.stream import StreamConfig, StreamState, StreamStatus


def test_enqueued_frame_defaults():
    frame = EnqueuedFrame(
        camera_id="c1",
        frame_id="f1",
        timestamp_ms=1000,
        jpeg_bytes=b"\xff\xd8\xff",
    )
    assert frame.width == 0
    assert frame.height == 0


def test_stream_config_and_status():
    cfg = StreamConfig(camera_id="c1", stream_url="rtsp://example/stream")
    status = StreamStatus(camera_id="c1", state=StreamState.CONNECTING)
    assert cfg.target_fps == 5.0
    assert status.frames_processed == 0
