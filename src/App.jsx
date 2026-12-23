import { useEffect, useState } from 'react';
import IntroScreen from './components/IntroScreen.jsx';
import LaunchScreen from './components/LaunchScreen.jsx';
import PatientDashboard from './components/PatientDashboard.jsx';
import PublicLiveStatus from './components/PublicLiveStatus.jsx';

const THEME_STORAGE_KEY = 'varisaix-theme';
const VALID_THEMES = ['white', 'black', 'dark'];
const THEME_OPTIONS = [
  { id: 'white', label: 'White', swatch: '#FFFFFF', ring: '#B6D9E5' },
  { id: 'black', label: 'Black', swatch: '#000000', ring: '#384654' },
  { id: 'dark', label: 'Dark', swatch: '#0F1B2D', ring: '#2C4464' }
];

function getInitialTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved && VALID_THEMES.includes(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return 'white';
}

function getRouteFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const live = params.get('live') || '';
    const passRaw = params.get('pass') || '';
    const qrRegister = params.get('register') === '1';

    let pass = null;
    if (passRaw && passRaw.includes(':')) {
      const [doctorId, token] = passRaw.split(':');
      if (doctorId && token) pass = { doctorId, token };
    }
    return { live, pass, qrRegister };
  } catch {
    return { live: '', pass: null, qrRegister: false };
  }
}

function PublicHeader({ theme, onThemeChange, onExit }) {
  return (
    <header className="title-bar">
      <div className="title-bar-inner">
        <button
          type="button"
          className="title-brand"
          onClick={onExit}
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
  );
}

export default function App() {
  const [route, setRoute] = useState(getRouteFromUrl);
  const hasPublicRoute = Boolean(route.live || route.pass || route.qrRegister);
  const [showIntro, setShowIntro] = useState(() => !hasPublicRoute);
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        theme === 'black' ? '#000000' : theme === 'dark' ? '#0F1B2D' : '#FFFFFF'
      );
    }
  }, [theme]);

  const handleExitPublic = () => {
    window.history.replaceState({}, '', window.location.pathname);
    setRoute({ live: '', pass: null, qrRegister: false });
    setShowIntro(false);
  };

  if (route.live) {
    return (
      <PublicLiveStatus
        doctorId={route.live}
        theme={theme}
        onThemeChange={setTheme}
        onExit={handleExitPublic}
      />
    );
  }

  if (route.pass || route.qrRegister) {
    return (
      <div className="launch-shell">
        <PublicHeader
          theme={theme}
          onThemeChange={setTheme}
          onExit={handleExitPublic}
        />
        <main className="dash-stage">
          <PatientDashboard
            initialPass={route.pass}
            isPublicPass={Boolean(route.pass)}
            onExit={handleExitPublic}
          />
        </main>
      </div>
    );
  }

  return showIntro ? (
    <IntroScreen onComplete={() => setShowIntro(false)} />
  ) : (
    <LaunchScreen theme={theme} onThemeChange={setTheme} />
  );
}
