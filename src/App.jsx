import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import MasterView from './pages/MasterView';
import DetailView from './pages/DetailView';
import CalendarView from './pages/CalendarView';
import AdminUsersPage from './pages/AdminUsersPage';
import PatientsPage from './pages/PatientsPage';
import TodayPage from './pages/TodayPage';
import PrivacyPage from './pages/PrivacyPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import Navbar from './components/Navbar';
import DemoBanner from './components/DemoBanner';
import { AuthProvider, useAuth } from './store/AuthContext';
import { DataProvider } from './store/DataStore';
import './App.css';

// Redirect unauthenticated users to login
function ProtectedRoute({ children }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

// Only admins can access this route
function AdminRoute({ children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'admin') return <Navigate to="/today" replace />;
  return children;
}

// Clinic staff only (admin, doctor, assistant)
function StaffRoute({ children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'patient') return <Navigate to="/appointments" replace />;
  return children;
}

// Redirect already-logged-in users away from auth pages
function GuestRoute({ children }) {
  const { user } = useAuth();
  if (!user) return children;
  return <Navigate to={user.role === 'patient' ? '/appointments' : '/today'} replace />;
}

function AppContent() {
  const { authReady } = useAuth();
  // Wait for the start-up session refresh so pages don't fire requests with
  // an expired token (which would race the refresh and log the user out).
  if (!authReady) return <div className="app-loading" aria-busy="true" />;
  return (
    <Router>
      <div className="app-container">
        <DemoBanner />
        <Navbar />
        <main className="main-content">
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/appointments" element={<ProtectedRoute><MasterView /></ProtectedRoute>} />
            <Route path="/patient/:id" element={<ProtectedRoute><DetailView /></ProtectedRoute>} />
            <Route path="/calendar" element={<StaffRoute><CalendarView /></StaffRoute>} />
            <Route path="/patients" element={<StaffRoute><PatientsPage /></StaffRoute>} />
            <Route path="/today" element={<StaffRoute><TodayPage /></StaffRoute>} />
            <Route path="/admin/users" element={<AdminRoute><AdminUsersPage /></AdminRoute>} />
            <Route path="/confidentialitate" element={<PrivacyPage />} />
            <Route path="/login" element={<GuestRoute><LoginPage /></GuestRoute>} />
            <Route path="/register" element={<GuestRoute><RegisterPage /></GuestRoute>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

function App() {
  return (
    <AuthProvider>
      <DataProvider>
        <AppContent />
      </DataProvider>
    </AuthProvider>
  );
}

export default App;
