import { useEffect, useMemo, useRef, useState } from 'react';
import YaraAssistant from './YaraAssistant.jsx';
import { fetchPublicDoctors, fetchPublicDoctorStatus } from '../api/doctor.js';
import { markPassArrived, qrRegisterPatient } from '../api/patient.js';
import { renderQrToCanvas } from '../utils/qrCode.js';

const PASS_STORAGE_KEY = 'varisaix-active-pass';

function playTurnChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  } catch {
    // browser blocked autoplay audio
  }
}

function formatClock(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatAvailability(status) {
  if (status === 'on break') return { label: 'On Break', cls: 'is-break' };
  if (status === 'shift over') return { label: 'Shift Over', cls: 'is-over' };
  return { label: 'Available', cls: 'is-available' };
}

function loadSavedPass() {
  try {
    const raw = window.localStorage.getItem(PASS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function PatientDashboard({
  patient = null,
  initialPass = null,
  isPublicPass = false,
  onLogout,
  onExit
}) {
  const [activePass, setActivePass] = useState(
    () => initialPass || (!isPublicPass ? loadSavedPass() : null)
  );
  const [status, setStatus] = useState(null);
  const [liveState, setLiveState] = useState('connecting');
  const [doctors, setDoctors] = useState([]);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const playedTurnRef = useRef(false);
  const qrCanvasRef = useRef(null);

  // QR Registration form state
  const [regForm, setRegForm] = useState({
    name: patient?.name || '',
    phone: patient?.phone || '',
    department: '',
    doctorId: ''
  });

  const departments = useMemo(() => {
    const set = new Set(doctors.map((d) => d.department).filter(Boolean));
    return Array.from(set);
  }, [doctors]);

  const filteredDoctors = useMemo(() => {
    if (!regForm.department) return doctors;
    return doctors.filter((d) => d.department === regForm.department);
  }, [doctors, regForm.department]);

  const passUrl = useMemo(() => {
    if (!activePass) return '';
    const base =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : 'http://localhost:5173/';
    return `${base}?pass=${encodeURIComponent(
      `${activePass.doctorId}:${activePass.token}`
    )}`;
  }, [activePass]);

  const showToast = (msg) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3200);
  };

  // Load registered doctors for QR registration selector
  useEffect(() => {
    let active = true;
    fetchPublicDoctors()
      .then((res) => {
        if (!active) return;
        const list = res.doctors || [];
        setDoctors(list);
        if (list.length > 0) {
          setRegForm((prev) => ({
            ...prev,
            department: prev.department || list[0].department,
            doctorId: prev.doctorId || list[0].id
          }));
        }
      })
      .catch(() => {
        // silent when offline
      });
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to real-time SSE updates when tracking a token pass
  useEffect(() => {
    if (!activePass?.doctorId || !activePass?.token) return;
    let active = true;
    let source = null;

    const loadInitial = async () => {
      try {
        const res = await fetchPublicDoctorStatus(
          activePass.doctorId,
          activePass.token
        );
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
      const qs = `?token=${encodeURIComponent(activePass.token)}`;
      source = new EventSource(
        `/api/stream/doctor/${encodeURIComponent(activePass.doctorId)}${qs}`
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
          // ignore malformed SSE event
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
  }, [activePass?.doctorId, activePass?.token]);

  // Play sound once when token is called ("consulting")
  useEffect(() => {
    const tokenStatus = status?.tokenInfo?.status;
    if (tokenStatus === 'consulting' && !playedTurnRef.current) {
      playedTurnRef.current = true;
      if (soundEnabled) playTurnChime();
    }
    if (tokenStatus === 'waiting') {
      playedTurnRef.current = false;
    }
  }, [status?.tokenInfo?.status, soundEnabled]);

  // Render scannable QR pass onto canvas
  useEffect(() => {
    if (activePass && passUrl && qrCanvasRef.current) {
      try {
        renderQrToCanvas(qrCanvasRef.current, passUrl, {
          size: 260,
          margin: 4,
          dark: '#08142B',
          light: '#FFFFFF'
        });
      } catch (err) {
        setError(err.message);
      }
    }
  }, [activePass, passUrl]);

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await qrRegisterPatient(regForm);
      const nextPass = {
        doctorId: res.doctorId,
        token: res.token
      };
      setActivePass(nextPass);
      setStatus(res.status);
      if (!isPublicPass) {
        try {
          window.localStorage.setItem(
            PASS_STORAGE_KEY,
            JSON.stringify(nextPass)
          );
        } catch {
          // ignore storage error
        }
      }
      showToast(`Token ${res.token} issued! Your QR Pass is ready.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleMarkArrived = async () => {
    if (!activePass) return;
    setBusy(true);
    setError('');
    try {
      const res = await markPassArrived(activePass.doctorId, activePass.token);
      setStatus(res.status);
      showToast('Checked in! Status marked as Arrived.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadQr = () => {
    if (!qrCanvasRef.current || !activePass) return;
    const url = qrCanvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `VARISAIX-PASS-${activePass.token}.png`;
    a.click();
    showToast('QR Pass downloaded.');
  };

  const handleNewRegistration = () => {
    setActivePass(null);
    setStatus(null);
    playedTurnRef.current = false;
    try {
      window.localStorage.removeItem(PASS_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const tokenInfo = status?.tokenInfo;
  const avail = formatAvailability(status?.availability);
  const ahead = tokenInfo?.patientsAhead ?? 0;
  const initialAhead = Math.max(tokenInfo?.initialAhead ?? ahead, ahead, 1);
  const progressPct =
    tokenInfo?.status === 'consulting' || tokenInfo?.status === 'completed'
      ? 100
      : Math.min(95, Math.max(8, Math.round(((initialAhead - ahead) / initialAhead) * 100)));

  const isGetReady =
    tokenInfo?.status === 'waiting' && ahead > 0 && ahead <= 2;
  const isMyTurn = tokenInfo?.status === 'consulting';
  const isEmergencyDelayed =
    tokenInfo?.status === 'waiting' && Boolean(tokenInfo?.emergencyDelay);

  return (
    <div className="dash-wrap">
      {/* Top Patient Bar */}
      <section className="dash-card dash-top-card">
        <div className="dash-top-row">
          <div>
            <span className="role-tag">
              {isPublicPass ? 'Live Token Pass' : 'Patient Portal'}
              {patient?.id ? ` • ${patient.id}` : ''}
            </span>
            <h1 className="dash-title">
              {patient?.name
                ? `Welcome, ${patient.name}`
                : activePass
                ? `Token ${activePass.token}`
                : 'Hospital QR Registration'}
            </h1>
            {activePass && (
              <div className="live-sync-inline">
                <span
                  className={`live-dot ${liveState === 'live' ? 'is-live' : ''}`}
                  aria-hidden="true"
                />
                {liveState === 'live'
                  ? 'Real-time updates active (no refresh needed)'
                  : 'Connecting to live queue...'}
              </div>
            )}
          </div>

          <div className="dash-top-actions">
            {activePass && (
              <button
                type="button"
                className="btn-back"
                onClick={() => setSoundEnabled((s) => !s)}
                aria-pressed={soundEnabled}
              >
                {soundEnabled ? 'Sound: On' : 'Sound: Off'}
              </button>
            )}
            {activePass && !isPublicPass && (
              <button
                type="button"
                className="btn-back"
                onClick={handleNewRegistration}
              >
                New Token
              </button>
            )}
            {onLogout && (
              <button type="button" className="btn-back" onClick={onLogout}>
                Logout
              </button>
            )}
            {!onLogout && onExit && (
              <button type="button" className="btn-back" onClick={onExit}>
                Home
              </button>
            )}
          </div>
        </div>
      </section>

      {toast && (
        <div className="form-alert is-success" role="status">
          {toast}
        </div>
      )}
      {error && (
        <div className="form-alert is-error" role="alert">
          {error}
        </div>
      )}

      {/* ============ VIEW A: QR REGISTRATION FORM ============ */}
      {!activePass ? (
        <section className="dash-card pat-reg-card">
          <h2 className="dash-section-title">Get Your Live Token</h2>
          <p className="form-subtitle" style={{ marginTop: '4px', marginBottom: '14px' }}>
            Enter your details and select your department and doctor to receive
            a unique token number and scannable QR pass.
          </p>

          {doctors.length === 0 ? (
            <div className="form-alert is-error">
              No doctors are registered yet. Register a doctor in the Doctor
              Portal first, then refresh this page.
            </div>
          ) : (
            <form className="vx-form" onSubmit={handleRegisterSubmit}>
              <div className="form-grid-2">
                <div className="field-group">
                  <label htmlFor="qr-pat-name" className="field-label">
                    Patient Name
                  </label>
                  <input
                    id="qr-pat-name"
                    type="text"
                    className="vx-input"
                    value={regForm.name}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, name: e.target.value }))
                    }
                    placeholder="Enter full name"
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="qr-pat-phone" className="field-label">
                    Phone Number
                  </label>
                  <input
                    id="qr-pat-phone"
                    type="tel"
                    inputMode="numeric"
                    className="vx-input"
                    value={regForm.phone}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, phone: e.target.value }))
                    }
                    placeholder="10-digit mobile number"
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="qr-pat-dept" className="field-label">
                    Department
                  </label>
                  <select
                    id="qr-pat-dept"
                    className="vx-input"
                    value={regForm.department}
                    onChange={(e) => {
                      const dept = e.target.value;
                      const firstDoc = doctors.find((d) => d.department === dept);
                      setRegForm((f) => ({
                        ...f,
                        department: dept,
                        doctorId: firstDoc ? firstDoc.id : ''
                      }));
                    }}
                    required
                  >
                    {departments.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="qr-pat-doc" className="field-label">
                    Doctor
                  </label>
                  <select
                    id="qr-pat-doc"
                    className="vx-input"
                    value={regForm.doctorId}
                    onChange={(e) =>
                      setRegForm((f) => ({ ...f, doctorId: e.target.value }))
                    }
                    required
                  >
                    {filteredDoctors.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.name} ({doc.roomNumber})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button type="submit" className="btn-submit" disabled={busy}>
                {busy ? 'Generating Token...' : 'Get Token & QR Pass'}
              </button>
            </form>
          )}
        </section>
      ) : (
        /* ============ VIEW B: LIVE QUEUE STATUS & MY QR PASS ============ */
        <>
          {/* Dynamic Alerts */}
          {isMyTurn && (
            <section className="turn-alert is-now" role="alert">
              <div>
                <strong>It’s your turn!</strong>
                <p>
                  Token {activePass.token} is now being served. Please proceed
                  to {status?.roomNumber || 'the consultation room'}.
                </p>
              </div>
              <button
                type="button"
                className="btn-back"
                onClick={playTurnChime}
              >
                Replay Sound
              </button>
            </section>
          )}

          {isGetReady && (
            <section className="turn-alert is-ready" role="status">
              <div>
                <strong>Get ready!</strong>
                <p>
                  Only {ahead} {ahead === 1 ? 'patient is' : 'patients are'}{' '}
                  ahead of your token ({activePass.token}). Please stay near{' '}
                  {status?.roomNumber || 'the consultation room'}.
                </p>
              </div>
            </section>
          )}

          {isEmergencyDelayed && (
            <section className="handover-banner" role="status">
              <div>
                <strong>Emergency Priority Delay</strong>
                <p>
                  Your estimated wait time was updated because an emergency
                  case was prioritized ahead in the queue. Thank you for your
                  patience.
                </p>
              </div>
            </section>
          )}

          {/* Hero Waiting Count, Waiting Time & Progress Bar */}
          <section className="dash-card pat-hero-card">
            <div className="pat-hero-grid">
              <div className="pat-hero-stat is-primary">
                <span className="pat-hero-label">Patients Ahead of You</span>
                <span className="pat-hero-big">
                  {tokenInfo?.status === 'completed'
                    ? 'Done'
                    : tokenInfo?.status === 'consulting'
                    ? '0'
                    : tokenInfo?.patientsAhead ?? '—'}
                </span>
              </div>

              <div className="pat-hero-stat">
                <span className="pat-hero-label">Approx. Wait Time</span>
                <span className="pat-hero-big">
                  {tokenInfo?.status === 'consulting'
                    ? 'Now'
                    : tokenInfo?.status === 'completed'
                    ? '0m'
                    : `~${tokenInfo?.estimatedWaitMinutes ?? 0}m`}
                </span>
                <span className="pat-hero-sub">
                  Expected turn: {formatClock(tokenInfo?.expectedTurnTime)}
                </span>
              </div>
            </div>

            <div className="pat-progress-wrap">
              <div className="pat-progress-head">
                <span>Queue Progress</span>
                <span>{progressPct}%</span>
              </div>
              <div className="pat-progress-track">
                <div
                  className="pat-progress-fill"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className="pat-calc-note">
                Calculated as {ahead} ahead × {status?.avgConsultMinutes ?? 8}{' '}
                min avg consultation time
              </span>
            </div>

            <div className="live-metrics-grid" style={{ marginTop: '14px' }}>
              <div className="metric-card is-highlight">
                <span className="metric-label">My Token</span>
                <span className="metric-value">{activePass.token}</span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Now Serving</span>
                <span className="metric-value">
                  {status?.currentToken || '—'}
                </span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Check-In</span>
                <span className="metric-value" style={{ fontSize: '1.15rem' }}>
                  {tokenInfo?.arrived ? 'Arrived' : 'Pending'}
                </span>
              </div>
            </div>
          </section>

          <div className="alerts-layout">
            {/* My QR Pass */}
            <section className="dash-card pat-qr-card">
              <h2 className="dash-section-title">My QR Pass</h2>
              <p className="form-subtitle" style={{ marginTop: '4px' }}>
                Show this pass at the hospital desk to mark yourself as Arrived,
                or scan with any phone to open live status with no login.
              </p>

              <div className="qr-canvas-box pat-qr-center">
                <canvas
                  ref={qrCanvasRef}
                  className="qr-canvas"
                  aria-label="My patient QR pass"
                />
              </div>

              <div className="qr-actions" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn-submit"
                  onClick={handleDownloadQr}
                >
                  Download QR Pass
                </button>
                <button
                  type="button"
                  className="portal-action-btn is-secondary"
                  disabled={busy || tokenInfo?.arrived}
                  onClick={handleMarkArrived}
                >
                  {tokenInfo?.arrived
                    ? '✓ Arrived at Desk'
                    : 'Mark Arrived (Desk)'}
                </button>
              </div>
            </section>

            {/* Doctor Details */}
            <section className="dash-card">
              <div className="live-doctor-top" style={{ marginBottom: '14px' }}>
                <div>
                  <h2 className="dash-section-title">Doctor Details</h2>
                  <p className="live-doctor-name" style={{ marginTop: '6px' }}>
                    {status?.doctorName || '—'}
                  </p>
                  <p className="live-doctor-dept">
                    {status?.department || '—'} • {status?.roomNumber || 'Room 204'}
                  </p>
                </div>
                <span className={`avail-pill ${avail.cls}`}>
                  {avail.label}
                </span>
              </div>

              <div className="confirm-details">
                <div className="detail-row">
                  <span className="detail-key">Shift Timing</span>
                  <span className="detail-val">
                    {status?.shiftStart} – {status?.shiftEnd}
                  </span>
                </div>
                <div className="detail-row">
                  <span className="detail-key">Room Number</span>
                  <span className="detail-val">
                    {status?.roomNumber || 'Room 204'}
                  </span>
                </div>
                <div className="detail-row">
                  <span className="detail-key">Availability</span>
                  <span className="detail-val">{avail.label}</span>
                </div>
              </div>

              {status?.availability === 'shift over' && (
                <div className="next-doc-banner" style={{ marginTop: '14px' }}>
                  <span className="shift-label">Next Doctor on Duty</span>
                  <strong className="shift-value">
                    {status?.nextDoctor?.name}
                  </strong>
                  <span className="shift-sub">
                    {status?.nextDoctor?.department} • Shift{' '}
                    {status?.nextDoctor?.shiftStart} –{' '}
                    {status?.nextDoctor?.shiftEnd}
                  </span>
                </div>
              )}

              <p
                className="privacy-footnote"
                style={{ marginTop: '14px', textAlign: 'left' }}
              >
                Privacy protected: Other patients’ names and medical details are
                never displayed.
              </p>
            </section>
          </div>
        </>
      )}

      <YaraAssistant
        role="patient"
        patientData={{ activePass, status }}
      />
    </div>
  );
}
