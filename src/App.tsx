import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/layout/Layout'
import Login from './pages/Login'
import LoadingSpinner from './components/common/LoadingSpinner'
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Roster = lazy(() => import('./pages/Roster'))
const Evaluations = lazy(() => import('./pages/Evaluations'))
const AdminPanel = lazy(() => import('./pages/AdminPanel'))
const AddAthletes = lazy(() => import('./pages/AddAthletes'))
const ImportAthletes = lazy(() => import('./pages/ImportAthletes'))
const Settings = lazy(() => import('./pages/Settings'))
const CoachSchedule = lazy(() => import('./pages/CoachSchedule'))
import './App.css'

function AppContent() {
  const { coach, loading } = useAuth()

  if (loading) {
    return <LoadingSpinner />
  }

  return (
    <Routes>
      {/* Public routes - accessible without authentication */}
      <Route path="/reset-password" element={<Suspense fallback={<LoadingSpinner />}><ResetPassword /></Suspense>} />
      
      {/* Protected routes */}
      {coach ? (
        <Route path="*" element={
          <Layout>
            <Suspense fallback={<LoadingSpinner />}>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/roster" element={<Roster />} />
                <Route path="/schedule" element={<CoachSchedule />} />
                <Route path="/admin" element={<AdminPanel />} />
                <Route path="/evaluations/:athleteId" element={<Evaluations />} />
                <Route path="/add-athletes" element={<AddAthletes />} />
                <Route path="/import-athletes" element={<ImportAthletes />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </Layout>
        } />
      ) : (
        <Route path="*" element={<Login />} />
      )}
    </Routes>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
