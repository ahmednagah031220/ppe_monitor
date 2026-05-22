import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import asyncio
from unittest.mock import AsyncMock, MagicMock

import pytest

from streams.stream_reader import StreamReader
from workers.stream_manager import StreamManager


class FakeStreamReader(StreamReader):
    def __init__(self):
        self.started = False
        self.stopped = False

    async def start(self) -> None:
        self.started = True

    async def stop(self) -> None:
        self.stopped = True


@pytest.mark.asyncio
async def test_stream_manager_accepts_injected_reader_factory():
    created: list[FakeStreamReader] = []

    def factory(**_kwargs):
        reader = FakeStreamReader()
        created.append(reader)
        return reader

    manager = StreamManager(rtsp_reader_factory=factory)
    manager._sources["cam-1"] = factory()
    await manager._sources["cam-1"].start()
    assert created[0].started

    await manager._sources["cam-1"].stop()
    assert created[0].stopped
