# KHS MUSE AI ROUTER PRO

Unified **AI API Gateway**, **Smart Routing Engine**, and **GodMode Account Pool** platform combining **GodMode Pool PRO** and **MUSE Router v1.1** into a single production-ready Web & Windows Desktop application.

## Architecture Overview
- **Frontend (`frontend/`)**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, React Router, TanStack Query, Zustand, Recharts, Lucide Icons. Supports English & Khmer (`EN / ខ្មែរ`) and Dark / Light themes.
- **Backend (`backend/`)**: FastAPI, async SQLAlchemy 2.0 (PostgreSQL & SQLite), Alembic migrations, Fernet encrypted credential vault, JWT + RBAC auth, WebSocket live telemetry (`/ws/telemetry`), and real HTTP provider adapters (`OpenAI`, `Anthropic Claude`, `Google Gemini`, `DeepSeek`, `Qwen`, `Ollama`, `OpenRouter`, `NVIDIA NIM`, `Cerebras`).
- **Desktop (`desktop/`)**: Electron wrapper launching the local FastAPI service and serving the unified React frontend.

## Quick Start (Local Development)

### 1. Configure Environment
```powershell
Copy-Item .env.example .env
# Edit .env and set SECRET_KEY, ENCRYPTION_KEY, and DEFAULT_ADMIN_PASSWORD
```

### 2. Backend Setup
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```
Swagger / OpenAPI docs: `http://127.0.0.1:8000/docs`

### 3. Frontend Setup
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`. Or run both together on Windows via:
```powershell
.\scripts\start-dev.ps1
```

## Docker Compose (PostgreSQL + Redis + Backend + Frontend)
```bash
docker compose up --build -d
```

## Windows Desktop Build
```powershell
.\scripts\build-windows.ps1
```

## Running Automated Tests
```powershell
.\.venv\Scripts\pytest.exe tests/backend tests/integration
cd frontend && npm run test
```

## API Endpoints
- `POST /api/auth/login` — JWT authentication
- `GET /api/accounts`, `POST /api/accounts`, `POST /api/accounts/{id}/verify`, `POST /api/accounts/import`
- `GET /api/providers`, `POST /api/providers/{id}/test`
- `POST /v1/chat/completions` — OpenAI-compatible AI Gateway (supports SSE streaming & Smart Routing)
- `GET /v1/models` — Discovered & enabled models
- `GET /api/tasks`, `POST /api/tasks`, `GET /api/workers`
- `GET /api/proxies`, `POST /api/proxies/{id}/test`
- `GET /api/analytics`, `GET /api/logs`, `GET /api/network/topology`
- `WS /ws/telemetry?token=<jwt>` — Real-time WebSocket telemetry stream
