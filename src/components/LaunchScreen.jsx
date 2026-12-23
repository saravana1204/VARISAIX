import { useState } from 'react';
import DoctorDashboard from './DoctorDashboard.jsx';
import PatientDashboard from './PatientDashboard.jsx';
import {
  DoctorLoginForm,
  DoctorRegisterForm,
  PatientLoginForm,
  PatientRegisterForm
} from './PortalForms.jsx';

const THEME_OPTIONS = [
  { id: 'white', label: 'White', swatch: '#FFFFFF', ring: '#B6D9E5' },
  { id: 'black', label: 'Black', swatch: '#000000', ring: '#384654' },
  { id: 'dark', label: 'Dark', swatch: '#0F1B2D', ring: '#2C4464' }
];

const PORTALS = [
  {
    id: 'doctor',
    title: 'Doctor Portal',
    accent: 'linear-gradient(90deg, #0077C8 0%, #00A8C6 100%)',
    color: '#0077C8',
    icon: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4v16" />
        <path d="M4 12h16" />
        <circle cx="12" cy="12" r="9" />
      </svg>
    )
  },
  {
    id: 'patient',
    title: 'Patient Portal',
    accent: 'linear-gradient(90deg, #00A98F 0%, #00A8C6 100%)',
    color: '#00A98F',
    icon: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" />
      </svg>
    )
  }
];

export default function LaunchScreen({ theme, onThemeChange }) {
  const [expandedPortal, setExpandedPortal] = useState(null);
  // view: 'home' | 'doctor-login' | 'doctor-register' | 'patient-login' | 'patient-register' | 'logged-in'
  const [view, setView] = useState('home');
  const [activeUser, setActiveUser] = useState(null);

  const handlePortalToggle = (portalId) => {
    setExpandedPortal((prev) => (prev === portalId ? null : portalId));
  };

  const handleAuthSuccess = (user) => {
    setActiveUser(user);
    setView('logged-in');
  };

  const handleLogout = () => {
    setActiveUser(null);
    setView('home');
  };

  const goHome = () => {
    setView('home');
  };

  return (
    <div className="launch-shell">
      <header className="title-bar">
        <div className="title-bar-inner">
          <button
            type="button"
            className="title-brand"
            onClick={view === 'logged-in' ? undefined : goHome}
            aria-label="VARISAIX Home"
          >
            <img
              src="/icons/varisaix-logo.jpg"
              alt="VARISAIX logo"
              className="title-logo-img"
              width="40"
              height="40"
            />
            <span className="title-brand-name">
              VARISAI<span className="title-brand-x">X</span>
            </span>
          </button>

          <div
            className="theme-switcher"
            role="group"
            aria-label="Background color theme"
          >
            {THEME_OPTIONS.map((option) => {
              const isActive = theme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`theme-btn ${isActive ? 'is-active' : ''}`}
                  aria-pressed={isActive}
                  aria-label={`${option.label} background`}
                  title={option.label}
                  onClick={() => onThemeChange(option.id)}
                >
                  <span
                    className="theme-swatch"
                    style={{
                      backgroundColor: option.swatch,
                      borderColor: option.ring
                    }}
                    aria-hidden="true"
                  />
                  <span className="theme-btn-label">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className={view === 'logged-in' && activeUser ? 'dash-stage' : 'portal-stage'}>
        {view === 'home' && (
          <div className="portal-stack" aria-label="Portal options">
            {PORTALS.map((portal) => {
              const isOpen = expandedPortal === portal.id;
              return (
                <section
                  key={portal.id}
                  className={`portal-card-vertical ${isOpen ? 'is-open' : ''}`}
                  style={{
                    '--portal-accent': portal.accent,
                    '--portal-color': portal.color
                  }}
                >
                  <button
                    type="button"
                    className="portal-head-btn"
                    aria-expanded={isOpen}
                    onClick={() => handlePortalToggle(portal.id)}
                  >
                    <div className="portal-head-left">
                      <div className="portal-icon-box">{portal.icon}</div>
                      <h2 className="portal-title">{portal.title}</h2>
                    </div>

                    <svg
                      className={`portal-chevron ${isOpen ? 'is-open' : ''}`}
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>

                  {isOpen && (
                    <div className="portal-actions-row">
                      <button
                        type="button"
                        className="portal-action-btn is-primary"
                        onClick={() => setView(`${portal.id}-login`)}
                      >
                        Login
                      </button>
                      <button
                        type="button"
                        className="portal-action-btn is-secondary"
                        onClick={() => setView(`${portal.id}-register`)}
                      >
                        Registration
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {view === 'doctor-login' && (
          <DoctorLoginForm
            onBack={goHome}
            onSwitchRegister={() => setView('doctor-register')}
            onSuccess={handleAuthSuccess}
          />
        )}

        {view === 'doctor-register' && (
          <DoctorRegisterForm
            onBack={goHome}
            onSwitchLogin={() => setView('doctor-login')}
            onSuccess={handleAuthSuccess}
          />
        )}

        {view === 'patient-login' && (
          <PatientLoginForm
            onBack={goHome}
            onSwitchRegister={() => setView('patient-register')}
            onSuccess={handleAuthSuccess}
          />
        )}

        {view === 'patient-register' && (
          <PatientRegisterForm
            onBack={goHome}
            onSwitchLogin={() => setView('patient-login')}
            onSuccess={handleAuthSuccess}
          />
        )}

        {view === 'logged-in' && activeUser && activeUser.role === 'doctor' && (
          <DoctorDashboard doctor={activeUser} onLogout={handleLogout} />
        )}

        {view === 'logged-in' && activeUser && activeUser.role === 'patient' && (
          <PatientDashboard patient={activeUser} onLogout={handleLogout} />
        )}
      </main>
    </div>
  );
}
