# Build KHS MUSE AI ROUTER PRO for Windows
$ErrorActionPreference = "Stop"

Write-Host "[1/3] Running backend tests..." -ForegroundColor Cyan
.\.venv\Scripts\pytest.exe tests/backend

Write-Host "[2/3] Building unified React frontend..." -ForegroundColor Cyan
Set-Location frontend
npm run build
Set-Location ..

Write-Host "[3/3] Packaging Electron Windows app..." -ForegroundColor Cyan
Set-Location desktop
npm install
npm run build
Set-Location ..

Write-Host "Build completed! Output in dist-desktop/" -ForegroundColor Green
