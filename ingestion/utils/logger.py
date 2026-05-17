import json
import logging
import os
from datetime import datetime, timezone

_SERVICE = "ppe-ingestion"


def get_logger(name: str) -> logging.Logger:
    logger = logging.getLogger(name)
    if logger.handlers:
        return logger
    level = os.getenv("LOG_LEVEL", "INFO").upper()
    logger.setLevel(level)
    handler = logging.StreamHandler()
    log_format = os.getenv("LOG_FORMAT", "text").lower()
    if log_format == "json":

        class JsonFormatter(logging.Formatter):
            def format(self, record: logging.LogRecord) -> str:
                payload: dict[str, object] = {
                    "ts": datetime.now(timezone.utc).isoformat(),
                    "level": record.levelname,
                    "service": _SERVICE,
                    "logger": record.name,
                    "msg": record.getMessage(),
                }
                extra = getattr(record, "ppe_fields", None)
                if isinstance(extra, dict):
                    for k, v in extra.items():
                        if k not in payload:
                            payload[k] = v
                if record.exc_info:
                    exc_text = self.formatException(record.exc_info).strip()
                    max_len = 12_000
                    if len(exc_text) > max_len:
                        exc_text = exc_text[:max_len] + "...(truncated)"
                    payload["err"] = exc_text
                return json.dumps(payload, default=str)

        handler.setFormatter(JsonFormatter())
    else:
        handler.setFormatter(logging.Formatter("[%(name)s] %(message)s"))
    logger.addHandler(handler)
    logger.propagate = False
    return logger


def log_with_fields(
    logger: logging.Logger,
    level: int,
    msg: str,
    fields: dict[str, object],
) -> None:
    """Emit one log record with ``ppe_fields`` merged into JSON output (``LOG_FORMAT=json``)."""
    logger.log(level, msg, extra={"ppe_fields": fields})
