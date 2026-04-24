"""
Frame queue — publishes encoded JPEG frames to Redis for the inference service.

BullMQ (Node.js) uses a specific Redis key format.
This publisher writes compatible jobs so BullMQ workers can consume them,
AND the inference service (Python) can also consume directly via redis-py.

Job payload stored in Redis hash:
  bull:<queue>:<job_id>  →  { data: { camera_id, timestamp, required_ppe, frame_b64 } }
"""

import base64
import json
import time
import uuid

import redis.asyncio as aioredis

from config.settings import settings


class FrameQueue:
    def __init__(self):
        self._redis: aioredis.Redis | None = None

    async def connect(self) -> None:
        self._redis = aioredis.Redis(
            host=settings.redis_host,
            port=settings.redis_port,
            password=settings.redis_password or None,
            decode_responses=False,
        )
        await self._redis.ping()
        print("[queue] Redis connected ✓")

    async def disconnect(self) -> None:
        if self._redis:
            await self._redis.aclose()

    async def enqueue_frame(
        self,
        camera_id: str,
        jpeg_bytes: bytes,
        timestamp: str,
        required_ppe: list[str],
        zone_id: str | None = None,
    ) -> str:
        """
        Push a frame job onto the BullMQ-compatible Redis queue.

        Returns the job ID.
        """
        job_id   = uuid.uuid4().hex
        queue    = settings.frame_queue_name
        frame_b64 = base64.b64encode(jpeg_bytes).decode()

        job_data = {
            "id": job_id,
            "name": "detect",
            "data": {
                "camera_id":    camera_id,
                "zone_id":      zone_id,
                "timestamp":    timestamp,
                "required_ppe": required_ppe,
                "frame_b64":    frame_b64,
            },
            "opts": {},
            "timestamp": int(time.time() * 1000),
            "attemptsMade": 0,
            "processedOn": None,
            "finishedOn": None,
            "returnvalue": None,
            "failedReason": None,
        }

        # BullMQ key format
        job_key = f"bull:{queue}:{job_id}"

        pipe = self._redis.pipeline()
        pipe.hset(job_key, mapping={k: json.dumps(v) for k, v in job_data.items()})
        pipe.lpush(f"bull:{queue}:wait", job_id)
        await pipe.execute()

        return job_id

    async def queue_length(self) -> int:
        queue = settings.frame_queue_name
        return await self._redis.llen(f"bull:{queue}:wait")


# Singleton
frame_queue = FrameQueue()
