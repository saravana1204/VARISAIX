import { useEffect, useState } from 'react';
import { fetchPublicDoctorStatus } from '../api/doctor.js';

const THEME_OPTIONS = [
  { id: 'white', label: 'White', swatch: '#FFFFFF', ring: '#B6D9E5' },
  { id: 'black', label: 'Black', swatch: '#000000', ring: '#384654' },
  { id: 'dark', label: 'Dark', swatch: '#0F1B2D', ring: '#2C4464' }
];

function formatAvailability(status) {
  if (status === 'on break') return { label: 'On Break', cls: 'is-break' };
  if (status === 'shift over') return { label: 'Shift Over', cls: 'is-over' };
  return { label: 'Available', cls: 'is-available' };
}

export default function PublicLiveStatus({
  doctorId,
  theme,
  onThemeChange,
  onExit
}) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [trackedToken, setTrackedToken] = useState('');
  const [liveState, setLiveState] = useState('connecting');

  useEffect(() => {
    let active = true;
    let source = null;

    const loadInitial = async () => {
      try {
        const res = await fetchPublicDoctorStatus(doctorId, trackedToken);
        if (active) {
          setStatus(res.status);
          setError('');
        }
      } catch (err) {
        if (active) setError(err.message);
      }
    };

    loadInitial();

    if (typeof EventSource !== 'undefined') {
      const qs = trackedToken
        ? `?token=${encodeURIComponent(trackedToken)}`
        : '';
      source = new EventSource(
        `/api/stream/doctor/${encodeURIComponent(doctorId)}${qs}`
      );
      source.onopen = () => {
        if (active) setLiveState('live');
      };
      source.onmessage = (event) => {
        if (!active) return;
        try {
          const payload = JSON.parse(event.data);
          setStatus(payload);
          setLiveState('live');
          setError('');
        } catch {
          // ignore malformed event
        }
      };
      source.onerror = () => {
        if (active) setLiveState('reconnecting');
      };
    }

    const poll = window.setInterval(loadInitial, 4000);

    return () => {
      active = false;
      window.clearInterval(poll);
      if (source) source.close();
    };
  }, [doctorId, trackedToken]);

  const handleTrackToken = (e) => {
    e.preventDefault();
    setTrackedToken(tokenInput.trim().toUpperCase());
  };

  const avail = formatAvailability(status?.availability);

  return (
    <div className="launch-shell">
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

      <main className="live-public-main">
        {error && !status ? (
          <div className="form-card">
            <h1 className="form-title">Live Status Unavailable</h1>
            <p className="form-subtitle">{error}</p>
            <button type="button" className="btn-submit" onClick={onExit}>
              Back to VARISAIX
            </button>
          </div>
        ) : !status ? (
          <div className="form-card">
            <p className="form-subtitle">Loading live doctor status...</p>
          </div>
        ) : (
          <div className="live-status-wrap">
            <div className="live-sync-pill">
              <span
                className={`live-dot ${liveState === 'live' ? 'is-live' : ''}`}
                aria-hidden="true"
              />
              {liveState === 'live'
                ? 'Live — auto-updates with no refresh'
                : 'Connecting to live updates...'}
            </div>

            <section className="dash-card live-doctor-hero">
              <div className="live-doctor-top">
                <div>
                  <h1 className="live-doctor-name">{status.doctorName}</h1>
                  <p className="live-doctor-dept">{status.department}</p>
                </div>
                <span className={`avail-pill ${avail.cls}`}>
                  {avail.label}
                </span>
              </div>

              <div className="live-shift-grid">
                <div className="shift-box">
                  <span className="shift-label">Current Shift</span>
                  <span className="shift-value">
                    {status.shiftStart} – {status.shiftEnd}
                  </span>
                </div>
                <div className="shift-box">
                  <span className="shift-label">Next Doctor on Duty</span>
                  <span className="shift-value">{status.nextDoctor.name}</span>
                  <span className="shift-sub">
                    {status.nextDoctor.shiftStart} – {status.nextDoctor.shiftEnd}
                  </span>
                </div>
              </div>
            </section>

            <section className="live-metrics-grid" aria-label="Queue status">
              <div className="metric-card is-highlight">
                <span className="metric-label">Current Token</span>
                <span className="metric-value">{status.currentToken}</span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Patients Waiting</span>
                <span className="metric-value">{status.waitingCount}</span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Est. Wait (Next)</span>
                <span className="metric-value">
                  {status.nextEstimatedWaitMinutes}m
                </span>
              </div>
            </section>

            <section className="dash-card">
              <h2 className="dash-section-title">
                Check Your Token Wait Time
              </h2>
              <form className="token-lookup-form" onSubmit={handleTrackToken}>
                <input
                  type="text"
                  className="vx-input"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Enter token (e.g., A-004)"
                  aria-label="Your token number"
                />
                <button type="submit" className="btn-submit token-check-btn">
                  Check
                </button>
              </form>

              {status.tokenInfo && (
                <div className="token-result-box" role="status">
                  {status.tokenInfo.status === 'not-found' ? (
                    <p className="form-subtitle">
                      Token <strong>{status.tokenInfo.token}</strong> was not
                      found in today’s queue.
                    </p>
                  ) : status.tokenInfo.status === 'consulting' ? (
                    <p className="token-result-strong">
                      Token {status.tokenInfo.token} is being served now.
                    </p>
                  ) : status.tokenInfo.status === 'completed' ? (
                    <p className="form-subtitle">
                      Token <strong>{status.tokenInfo.token}</strong> has been
                      completed.
                    </p>
                  ) : (
                    <div className="token-result-grid">
                      <div>
                        <span className="metric-label">Token</span>
                        <strong className="token-result-val">
                          {status.tokenInfo.token}
                        </strong>
                      </div>
                      <div>
                        <span className="metric-label">Position</span>
                        <strong className="token-result-val">
                          #{status.tokenInfo.position}
                        </strong>
                      </div>
                      <div>
                        <span className="metric-label">Est. Wait</span>
                        <strong className="token-result-val">
                          ~{status.tokenInfo.estimatedWaitMinutes} min
                        </strong>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            <p className="privacy-footnote">
              Public live status board — no patient names or medical details are
              ever displayed.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
