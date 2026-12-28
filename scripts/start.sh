#!/usr/bin/env bash
set -Eeuo pipefail

# Render runs this script from the service Root Directory.
# The FastAPI application lives at backend/app/main.py.
echo "Starting KHS MUSE AI ROUTER PRO..."

exec python -m uvicorn backend.app.main:app \
  --host 0.0.0.0 \
  --port "${PORT:-10000}" \
  --proxy-headers
