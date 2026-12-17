FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN useradd --system --no-create-home app
USER app
EXPOSE 8000
# Migrations and seeding run inside the app's startup (lifespan).
CMD ["sh", "-c", "uvicorn brecha.main:app_factory --factory --host 0.0.0.0 --port ${PORT:-8000}"]
