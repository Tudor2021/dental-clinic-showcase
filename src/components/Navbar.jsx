import { useState } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Shield, LogOut, User, CalendarDays, Smile, LayoutDashboard, Users, Calendar, Menu, X, Settings } from 'lucide-react';
import { CLINIC } from '../config/clinic';
import { useAuth } from '../store/AuthContext';
import styles from './Navbar.module.css';

const ROLE_LABELS = {
  admin:     'Admin',
  doctor:    'Doctor',
  assistant: 'Assistant',
  patient:   'Patient',
};

const ROLE_BADGE_CLASS = {
  admin:     'badgeAdmin',
  doctor:    'badgeDoctor',
  assistant: 'badgeAssistant',
  patient:   'badgePatient',
};

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isLanding = location.pathname === '/';
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/');
  };

  const closeMenu = () => setMenuOpen(false);

  const navLinkClass = ({ isActive }) =>
    `${styles.navItem} ${isActive ? styles.navItemActive : ''}`;

  // Links shown in the centre of the navbar
  let centreLinks = null;

  if (!user) {
    // Only meaningful on the landing page
    centreLinks = isLanding ? (
      <>
        <a href="#how-it-works" className={styles.navItem}>How it works</a>
        <a href="#services" className={styles.navItem}>Services</a>
        <a href="#demo" className={styles.navItem}>Try it</a>
        <a href="#contact" className={styles.navItem}>Contact</a>
      </>
    ) : null;
  } else if (user.role === 'patient') {
    centreLinks = (
      <>
        <NavLink to="/appointments" className={navLinkClass}>
          <CalendarDays size={15} /> My appointments
        </NavLink>
        {user.patientId && (
          <NavLink to={`/patient/${user.patientId}`} className={navLinkClass}>
            <Smile size={15} /> My file
          </NavLink>
        )}
      </>
    );
  } else {
    // Clinic staff: admin, doctor, assistant
    centreLinks = (
      <>
        <NavLink to="/today" className={navLinkClass}>
          <LayoutDashboard size={15} /> Today
        </NavLink>
        <NavLink to="/appointments" className={navLinkClass}>
          <CalendarDays size={15} /> Appointments
        </NavLink>
        <NavLink to="/calendar" className={navLinkClass}>
          <Calendar size={15} /> Calendar
        </NavLink>
        <NavLink to="/patients" className={navLinkClass}>
          <Users size={15} /> Patients
        </NavLink>
        {user.role === 'admin' && (
          <NavLink to="/admin/users" className={navLinkClass}>
            <Settings size={15} /> Admin
          </NavLink>
        )}
      </>
    );
  }

  return (
    <header className={styles.navbar}>
      <Link to={!user ? '/' : user.role === 'patient' ? '/appointments' : '/today'} className={styles.logo}>
        <Shield className={styles.icon} size={26} />
        <span className={styles.brand}>{CLINIC.name}</span>
      </Link>

      <nav className={styles.navLinks}>
        {centreLinks}
      </nav>

      {/* Mobile: hamburger button */}
      <div className={styles.mobileNav}>
        <button
          className={styles.hamburger}
          onClick={() => setMenuOpen(o => !o)}
          aria-label="Menu"
        >
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className={styles.drawer} onClick={closeMenu}>
          <div className={styles.drawerInner} onClick={e => e.stopPropagation()}>
            {user ? (
              <>
                <div className={styles.drawerUser}>
                  <User size={16} />
                  <span>{user.firstName} {user.lastName}</span>
                  <span className={`${styles.roleBadge} ${styles[ROLE_BADGE_CLASS[user.role] ?? 'badgePatient']}`}>
                    {ROLE_LABELS[user.role] ?? user.role}
                  </span>
                </div>
                <nav className={styles.drawerLinks} onClick={closeMenu}>
                  {centreLinks}
                </nav>
                <button className={`btn ${styles.logoutBtn} ${styles.drawerLogout}`} onClick={handleLogout}>
                  <LogOut size={15} /> Log out
                </button>
              </>
            ) : (
              <nav className={styles.drawerLinks} onClick={closeMenu}>
                <Link to="/login" className={styles.navItem}>Log in</Link>
                <Link to="/register" className={styles.navItem}>Sign up</Link>
              </nav>
            )}
          </div>
        </div>
      )}

      <div className={styles.actions}>
        {user ? (
          <div className={styles.userMenu}>
            <div className={styles.userInfo}>
              <User size={15} />
              <span className={styles.userName}>{user.firstName} {user.lastName}</span>
              <span className={`${styles.roleBadge} ${styles[ROLE_BADGE_CLASS[user.role] ?? 'badgePatient']}`}>
                {ROLE_LABELS[user.role] ?? user.role}
              </span>
            </div>
            <button className={`btn ${styles.logoutBtn}`} onClick={handleLogout}>
              <LogOut size={15} />
              <span>Log out</span>
            </button>
          </div>
        ) : location.pathname === '/login' ? (
          <Link to="/register" className="btn btn-outline">
            Sign up
          </Link>
        ) : (
          <Link to="/login" className="btn btn-primary">
            Log in
          </Link>
        )}
      </div>
    </header>
  );
}
