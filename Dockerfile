# syntax=docker/dockerfile:1.7
# ---- 1. build the React app ------------------------------------------------------------------
FROM node:22-alpine AS web
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig*.json eslint.config.js ./
COPY public ./public
COPY content ./content
COPY src ./src
RUN npm run build

# ---- 2. runtime -------------------------------------------------------------------------------
FROM python:3.12-slim AS app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    ENVIRONMENT=production PYTHONPATH=/app/backend/src
WORKDIR /app
COPY backend/requirements.txt backend/constraints.txt backend/
# Pinned to the versions this image was tested with (backend/constraints.txt), so rebuilds are repeatable.
RUN pip install -r backend/requirements.txt -c backend/constraints.txt
COPY backend ./backend
COPY content ./content
COPY --from=web /src/dist ./dist
RUN useradd --system --uid 10001 --home /app tutor && mkdir -p /app/backend/data/voice && chown -R tutor /app/backend/data
USER tutor
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import os,urllib.request,sys; sys.exit(0 if urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"8000\")}/api/ready', timeout=4).status == 200 else 1)"
WORKDIR /app/backend
# Listens on $PORT when the platform sets one (Railway, Render, Heroku-style hosts), else 8000.
# No uvicorn access log: its request lines would include query strings (the app logs requests itself).
# FORWARDED_ALLOW_IPS: which proxies may set X-Forwarded-For/-Proto. '*' suits Railway/Render, where only
# their proxy can reach the app; on your own server set it to the reverse proxy's address (e.g. 127.0.0.1).
CMD ["sh", "-c", "exec python -m uvicorn ai_tutor.asgi:app --host 0.0.0.0 --port \"${PORT:-8000}\" --proxy-headers --forwarded-allow-ips \"${FORWARDED_ALLOW_IPS:-*}\" --no-access-log"]
