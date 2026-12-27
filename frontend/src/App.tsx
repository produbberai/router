import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useTelemetryWebSocket } from './hooks/useTelemetryWebSocket'
import MainLayout from './layouts/MainLayout'
import AccountPoolPage from './pages/AccountPoolPage'
import AnalyticsPage from './pages/AnalyticsPage'
import DashboardPage from './pages/DashboardPage'
import GatewayPage from './pages/GatewayPage'
import ImportPage from './pages/ImportPage'
import LicensePage from './pages/LicensePage'
import LoginPage from './pages/LoginPage'
import LogsPage from './pages/LogsPage'
import MonitoringPage from './pages/MonitoringPage'
import ProvidersPage from './pages/ProvidersPage'
import ProxyPage from './pages/ProxyPage'
import SettingsPage from './pages/SettingsPage'
import TasksPage from './pages/TasksPage'
import { useAppStore } from './stores/appStore'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

function AuthenticatedApp() {
  useTelemetryWebSocket()
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/accounts" element={<AccountPoolPage />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/providers" element={<ProvidersPage />} />
        <Route path="/gateway" element={<GatewayPage />} />
        <Route path="/proxy" element={<ProxyPage />} />
        <Route path="/monitoring" element={<MonitoringPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/logs" element={<LogsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/license" element={<LicensePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  const token = useAppStore((s) => s.token)
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>{token ? <AuthenticatedApp /> : <LoginPage />}</BrowserRouter>
    </QueryClientProvider>
  )
}
