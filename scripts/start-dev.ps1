# Start KHS MUSE AI ROUTER PRO (FastAPI Backend + Vite Frontend)
Write-Host "Starting KHS MUSE AI ROUTER PRO..." -ForegroundColor Cyan

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example. Please configure secrets for production." -ForegroundColor Yellow
}

$backend = Start-Process -FilePath ".\.venv\Scripts\python.exe" -ArgumentList "-m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload" -PassThru
Write-Host "Backend started (PID $($backend.Id)) at http://127.0.0.1:8000" -ForegroundColor Green

try {
    Set-Location frontend
    npm run dev
} finally {
    if ($backend -and -not $backend.HasExited) {
        Stop-Process -Id $backend.Id -Force
    }
}
