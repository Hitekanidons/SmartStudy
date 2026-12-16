import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './lib/auth'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'

import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Modules from './pages/Modules'
import Marks from './pages/Marks'
import Planner from './pages/Planner'
import Tasks from './pages/Tasks'
import Exams from './pages/Exams'
import Notes from './pages/Notes'
import Goals from './pages/Goals'
import Reports from './pages/Reports'
import Settings from './pages/Settings'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route path="/"        element={<Dashboard />} />
            <Route path="/modules" element={<Modules />} />
            <Route path="/marks"   element={<Marks />} />
            <Route path="/planner" element={<Planner />} />
            <Route path="/tasks"   element={<Tasks />} />
            <Route path="/exams"   element={<Exams />} />
            <Route path="/notes"   element={<Notes />} />
            <Route path="/goals"   element={<Goals />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}