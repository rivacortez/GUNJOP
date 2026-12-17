FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN useradd --system --no-create-home app
USER app
EXPOSE 8000
# Snapshot mode only: serves the stored JSON, no database, no source credentials.
# Live mode is for the user's own machine (see README) and is not meant for containers.
ENV SOURCE_MODE=snapshot
CMD ["sh", "-c", "uvicorn brecha.main:app_factory --factory --host 0.0.0.0 --port ${PORT:-8000}"]
