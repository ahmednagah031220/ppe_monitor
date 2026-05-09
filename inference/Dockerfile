FROM python:3.11-slim

WORKDIR /app

# System deps for OpenCV
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Optional: bake a checkpoint at build time (set MODEL_CHECKPOINT in build args)
# ARG MODEL_CHECKPOINT=yolov8n_ppe.pt
# RUN python -c "from ultralytics import YOLO; YOLO('${MODEL_CHECKPOINT}')"

EXPOSE 8000

CMD ["python", "main.py"]
