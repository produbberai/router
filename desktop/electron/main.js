const { app, BrowserWindow } = require('electron')
const { spawn } = require('child_process')
const http = require('http')
const path = require('path')

let backendProcess = null
let mainWindow = null

const isDev = process.env.NODE_ENV === 'development'
const BACKEND_PORT = 8000

function startBackend() {
  const rootDir = path.resolve(__dirname, '../..')
  const pythonBin = process.platform === 'win32'
    ? path.join(rootDir, '.venv', 'Scripts', 'python.exe')
    : path.join(rootDir, '.venv', 'bin', 'python')

  backendProcess = spawn(
    pythonBin,
    ['-m', 'uvicorn', 'backend.app.main:app', '--host', '127.0.0.1', '--port', String(BACKEND_PORT)],
    { cwd: rootDir, stdio: 'inherit' }
  )
}

function waitForHealth(retries = 30) {
  return new Promise((resolve) => {
    const attempt = (left) => {
      http
        .get(`http://127.0.0.1:${BACKEND_PORT}/health`, (res) => {
          if (res.statusCode === 200) return resolve(true)
          if (left > 0) setTimeout(() => attempt(left - 1), 500)
          else resolve(false)
        })
        .on('error', () => {
          if (left > 0) setTimeout(() => attempt(left - 1), 500)
          else resolve(false)
        })
    }
    attempt(retries)
  })
}

async function createWindow() {
  startBackend()
  await waitForHealth()

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#080b14',
    title: 'KHS MUSE AI ROUTER PRO',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (isDev) {
    await mainWindow.loadURL('http://localhost:5173')
  } else {
    await mainWindow.loadFile(path.resolve(__dirname, '../../frontend/dist/index.html'))
  }
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (backendProcess) {
    backendProcess.kill()
  }
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
