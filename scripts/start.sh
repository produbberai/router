#!/usr/bin/env bash
set -e

echo "Starting AI Video Translator..."

# Install dependencies if needed
python -m pip install -r requirements.txt

# Start application
exec uvicorn app.main:app \
    --host 0.0.0.0 \
    --port "${PORT:-10000}"
