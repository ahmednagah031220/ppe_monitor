import os

import uvicorn

if __name__ == "__main__":
    log_level = os.getenv("UVICORN_LOG_LEVEL", os.getenv("LOG_LEVEL", "warning")).lower()
    access = os.getenv("UVICORN_ACCESS_LOG", "0").strip().lower()
    access_log = access in ("1", "true", "yes", "on")
    uvicorn.run(
        "api.main:app",
        host="0.0.0.0",
        port=8000,
        reload=False,
        workers=1,       # single worker — model is loaded once in lifespan
        log_level=log_level,
        access_log=access_log,
    )
