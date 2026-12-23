import { useEffect, useMemo, useRef, useState } from 'react';
import YaraAssistant from './YaraAssistant.jsx';
import {
  ackEmergencyAlert,
  callNextOpToken,
  createOpToken,
  fetchDoctorDashboard,
  fetchPublicDoctors,
  sendEmergencyAlert,
  toggleIpPatientTask,
  triggerShiftHandover,
  updateDoctorShift,
  updateOpTokenStatus
} from '../api/doctor.js';
import { renderQrToCanvas } from '../utils/qrCode.js';

const TASK_LABELS = [
  { key: 'rounds', label: 'Rounds' },
  { key: 'tests', label: 'Tests' },
  { key: 'medicines', label: 'Medicines' },
  { key: 'discharge', label: 'Discharge' }
];

function minutesUntilTime(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  const now = new Date();
  const target = new Date(now);
  target.setHours(h, m, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 60000);
}

export default function DoctorDashboard({ doctor, onLogout }) {
  const [dashboard, setDashboard] = useState(null);
  const [doctorsList, setDoctorsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [activeTab, setActiveTab] = useState('patients'); // patients | qr | alerts | handover
  const [patientTab, setPatientTab] = useState('op'); // op | ip
  const [busy, setBusy] = useState(false);
  const [showHandoverConfirm, setShowHandoverConfirm] = useState(false);
  const [qrKey, setQrKey] = useState(0);

  // Shift form state
  const [shiftStart, setShiftStart] = useState('09:00');
  const [shiftEnd, setShiftEnd] = useState('17:00');
  const [avgConsult, setAvgConsult] = useState(8);
  const [nextDocId, setNextDocId] = useState('');
  const [nextDocName, setNextDocName] = useState('');
  const [nextDocDept, setNextDocDept] = useState('');
  const [nextDocStart, setNextDocStart] = useState('17:00');
  const [nextDocEnd, setNextDocEnd] = useState('01:00');

  // Medical Assistant Alert form
  const [alertForm, setAlertForm] = useState({
    patient: '',
    location: '',
    priority: 'Critical',
    note: ''
  });

  const qrCanvasRef = useRef(null);

  const liveUrl = useMemo(() => {
    const base =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : 'http://localhost:5173/';
    return `${base}?live=${encodeURIComponent(doctor.id)}`;
  }, [doctor.id]);

  const showToast = (msg) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3200);
  };

  const syncShiftFields = (dash) => {
    if (!dash) return;
    setShiftStart(dash.shiftStart || '09:00');
    setShiftEnd(dash.shiftEnd || '17:00');
    setAvgConsult(dash.avgConsultMinutes || 8);
    if (dash.nextDoctor) {
      setNextDocId(dash.nextDoctor.id || '');
      setNextDocName(dash.nextDoctor.name || '');
      setNextDocDept(dash.nextDoctor.department || '');
      setNextDocStart(dash.nextDoctor.shiftStart || '17:00');
      setNextDocEnd(dash.nextDoctor.shiftEnd || '01:00');
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [dashRes, docsRes] = await Promise.all([
          fetchDoctorDashboard(doctor.id),
          fetchPublicDoctors()
        ]);
        if (!active) return;
        setDashboard(dashRes.dashboard);
        syncShiftFields(dashRes.dashboard);
        setDoctorsList(
          (docsRes.doctors || []).filter((d) => d.id !== doctor.id)
        );
        setError('');
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();

    // Poll every 8s so alerts sent by Medical Assistant on another device appear live
    const poll = window.setInterval(async () => {
      try {
        const res = await fetchDoctorDashboard(doctor.id);
        if (active) setDashboard(res.dashboard);
      } catch {
        // silent background refresh
      }
    }, 8000);

    return () => {
      active = false;
      window.clearInterval(poll);
    };
  }, [doctor.id]);

  useEffect(() => {
    if (activeTab === 'qr' && qrCanvasRef.current) {
      try {
        renderQrToCanvas(qrCanvasRef.current, liveUrl, {
          size: 280,
          margin: 4,
          dark: '#08142B',
          light: '#FFFFFF'
        });
      } catch (err) {
        setError(err.message);
      }
    }
  }, [activeTab, liveUrl, qrKey]);

  const runAction = async (fn, successMsg) => {
    setBusy(true);
    setError('');
    try {
      const res = await fn();
      if (res?.dashboard) {
        setDashboard(res.dashboard);
      }
      if (successMsg) showToast(successMsg);
      return res;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleAvailability = (value) =>
    runAction(
      () => updateDoctorShift(doctor.id, { availability: value }),
      `Status updated to "${value}".`
    );

  const handleNextPatient = () =>
    runAction(() => callNextOpToken(doctor.id), 'Called next patient.');

  const handleAddOp = (isEmergency) =>
    runAction(
      () => createOpToken(doctor.id, isEmergency),
      isEmergency
        ? 'Emergency token added at front of queue.'
        : 'New OP token added.'
    );

  const handleOpStatus = (token, status) =>
    runAction(
      () => updateOpTokenStatus(doctor.id, token, status),
      `Token ${token} marked ${status}.`
    );

  const handleToggleTask = (ipId, taskKey) =>
    runAction(() => toggleIpPatientTask(doctor.id, ipId, taskKey));

  const handleSaveShift = (e) => {
    e.preventDefault();
    runAction(
      () =>
        updateDoctorShift(doctor.id, {
          shiftStart,
          shiftEnd,
          avgConsultMinutes: Number(avgConsult),
          nextDoctor: {
            id: nextDocId || 'DOC-NEXT',
            name: nextDocName || 'To be assigned',
            department: nextDocDept || doctor.specialization || 'General Medicine',
            shiftStart: nextDocStart,
            shiftEnd: nextDocEnd
          }
        }),
      'Shift schedule updated & synced live.'
    );
  };

  const handleSendAlert = async (e) => {
    e.preventDefault();
    const res = await runAction(
      () =>
        sendEmergencyAlert(doctor.id, {
          ...alertForm,
          sentBy: 'Medical Assistant'
        }),
      'Emergency alert sent to doctor.'
    );
    if (res) {
      setAlertForm({ patient: '', location: '', priority: 'Critical', note: '' });
    }
  };

  const handleAckAlert = (alertId) =>
    runAction(
      () => ackEmergencyAlert(doctor.id, alertId),
      'Emergency alert acknowledged.'
    );

  const handleConfirmHandover = async () => {
    const res = await runAction(
      () => triggerShiftHandover(doctor.id),
      'Shift handover completed.'
    );
    if (res) {
      setShowHandoverConfirm(false);
    }
  };

  const handleDownloadQr = () => {
    if (!qrCanvasRef.current) return;
    const url = qrCanvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `VARISAIX-QR-${doctor.id}.png`;
    a.click();
    showToast('QR code downloaded as PNG.');
  };

  const handlePrintQr = () => {
    if (!qrCanvasRef.current) return;
    const imgData = qrCanvasRef.current.toDataURL('image/png');
    const win = window.open('', '_blank', 'width=520,height=640');
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>VARISAIX QR — ${doctor.name}</title>
          <style>
            body { font-family: system-ui, sans-serif; text-align: center; padding: 36px 24px; color: #08142B; }
            .brand { font-size: 24px; font-weight: 900; letter-spacing: 0.08em; margin-bottom: 4px; }
            .brand span { color: #00A8C6; }
            h1 { font-size: 20px; margin: 12px 0 4px; }
            p { color: #4B657D; margin: 0 0 18px; font-size: 14px; }
            img { width: 260px; height: 260px; border: 1px solid #DCEBF0; border-radius: 12px; padding: 10px; }
            .note { margin-top: 16px; font-size: 12px; color: #4B657D; }
          </style>
        </head>
        <body>
          <div class="brand">VARISAI<span>X</span></div>
          <h1>${doctor.name}</h1>
          <p>${doctor.specialization || 'General Medicine'} • Scan for Live Token Status</p>
          <img src="${imgData}" alt="Doctor Live Status QR Code" />
          <p class="note">No login required • Auto-updates in real time</p>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  if (loading) {
    return (
      <div className="dash-wrap">
        <div className="dash-card">
          <p className="form-subtitle">Loading doctor dashboard...</p>
        </div>
      </div>
    );
  }

  const opQueue = dashboard?.opQueue || [];
  const ipPatients = dashboard?.ipPatients || [];
  const alerts = dashboard?.alerts || [];
  const handovers = dashboard?.handovers || [];
  const activeAlerts = alerts.filter((a) => !a.acknowledged);
  const pendingOpCount = opQueue.filter((t) => t.status !== 'completed').length;
  const pendingIpCount = ipPatients.filter((p) =>
    Object.values(p.pendingTasks).some(Boolean)
  ).length;
  const currentToken = dashboard?.publicSnapshot?.currentToken || 'None';
  const waitingCount = dashboard?.publicSnapshot?.waitingCount || 0;

  const minsLeft = minutesUntilTime(dashboard?.shiftEnd);
  const shiftEndingSoon =
    dashboard?.availability !== 'shift over' &&
    minsLeft !== null &&
    minsLeft >= 0 &&
    minsLeft <= 15;

  return (
    <div className="dash-wrap">
      {/* Top Doctor Info Bar */}
      <section className="dash-card dash-top-card">
        <div className="dash-top-row">
          <div>
            <span className="role-tag">Doctor Portal • {doctor.id}</span>
            <h1 className="dash-title">{doctor.name}</h1>
            <p className="form-subtitle">
              {doctor.specialization || 'General Medicine'} • Shift{' '}
              {dashboard?.shiftStart} – {dashboard?.shiftEnd}
            </p>
          </div>

          <div className="dash-top-actions">
            <div
              className="avail-switcher"
              role="group"
              aria-label="Availability status"
            >
              {[
                { id: 'available', label: 'Available' },
                { id: 'on break', label: 'On Break' },
                { id: 'shift over', label: 'Shift Over' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={busy}
                  className={`avail-btn ${
                    dashboard?.availability === opt.id ? 'is-active' : ''
                  } is-${opt.id.replace(' ', '-')}`}
                  onClick={() => handleAvailability(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button type="button" className="btn-back" onClick={onLogout}>
              Logout
            </button>
          </div>
        </div>
      </section>

      {/* Toast / Error feedback */}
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

      {/* Active Emergency Alert Banner */}
      {activeAlerts.length > 0 && (
        <section className="emergency-banner" role="alert">
          <div className="emergency-banner-body">
            <span className="priority-badge is-critical">
              {activeAlerts[0].priority} Emergency Alert
            </span>
            <strong>
              {activeAlerts[0].patient} — {activeAlerts[0].location}
            </strong>
            <p>{activeAlerts[0].note}</p>
          </div>
          <div className="emergency-banner-actions">
            <button
              type="button"
              className="btn-ack"
              disabled={busy}
              onClick={() => handleAckAlert(activeAlerts[0].id)}
            >
              Acknowledge
            </button>
            {activeAlerts.length > 1 && (
              <button
                type="button"
                className="btn-back"
                onClick={() => setActiveTab('alerts')}
              >
                View all ({activeAlerts.length})
              </button>
            )}
          </div>
        </section>
      )}

      {/* Shift Ending Soon Banner */}
      {shiftEndingSoon && (
        <section className="handover-banner" role="status">
          <div>
            <strong>Shift ending in {minsLeft} min</strong>
            <p>
              Transfer {pendingOpCount} pending OP and {pendingIpCount} active
              IP patients to {dashboard?.nextDoctor?.name}.
            </p>
          </div>
          <button
            type="button"
            className="btn-submit handover-banner-btn"
            onClick={() => {
              setActiveTab('handover');
              setShowHandoverConfirm(true);
            }}
          >
            Review Handover
          </button>
        </section>
      )}

      {/* Primary Dashboard Navigation Tabs */}
      <nav className="dash-tabs" aria-label="Doctor dashboard sections">
        <button
          type="button"
          className={`dash-tab ${activeTab === 'patients' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('patients')}
        >
          Patients
          <span className="tab-count">{pendingOpCount + ipPatients.length}</span>
        </button>
        <button
          type="button"
          className={`dash-tab ${activeTab === 'qr' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('qr')}
        >
          QR Code
        </button>
        <button
          type="button"
          className={`dash-tab ${activeTab === 'alerts' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('alerts')}
        >
          Emergency Alert
          {activeAlerts.length > 0 && (
            <span className="tab-count is-alert">{activeAlerts.length}</span>
          )}
        </button>
        <button
          type="button"
          className={`dash-tab ${activeTab === 'handover' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('handover')}
        >
          Shift Handover
        </button>
      </nav>

      {/* ============ TAB 1: PATIENTS (OP / IP) ============ */}
      {activeTab === 'patients' && (
        <section className="dash-section">
          <div className="subtab-row">
            <div className="subtabs">
              <button
                type="button"
                className={`subtab-btn ${patientTab === 'op' ? 'is-active' : ''}`}
                onClick={() => setPatientTab('op')}
              >
                Outpatients (OP)
                <span className="tab-count">{opQueue.length}</span>
              </button>
              <button
                type="button"
                className={`subtab-btn ${patientTab === 'ip' ? 'is-active' : ''}`}
                onClick={() => setPatientTab('ip')}
              >
                Inpatients (IP)
                <span className="tab-count">{ipPatients.length}</span>
              </button>
            </div>

            {patientTab === 'op' && (
              <div className="op-controls">
                <button
                  type="button"
                  className="btn-submit op-next-btn"
                  disabled={busy}
                  onClick={handleNextPatient}
                >
                  Next Patient
                </button>
                <button
                  type="button"
                  className="btn-back"
                  disabled={busy}
                  onClick={() => handleAddOp(false)}
                >
                  + OP Token
                </button>
                <button
                  type="button"
                  className="btn-back is-danger-outline"
                  disabled={busy}
                  onClick={() => handleAddOp(true)}
                >
                  + Emergency
                </button>
              </div>
            )}
          </div>

          {patientTab === 'op' ? (
            <>
              <div className="live-metrics-grid">
                <div className="metric-card is-highlight">
                  <span className="metric-label">Current Token</span>
                  <span className="metric-value">{currentToken}</span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">Waiting</span>
                  <span className="metric-value">{waitingCount}</span>
                </div>
                <div className="metric-card">
                  <span className="metric-label">Completed</span>
                  <span className="metric-value">
                    {opQueue.filter((t) => t.status === 'completed').length}
                  </span>
                </div>
              </div>

              <div className="dash-card table-card">
                <table className="vx-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Waiting Time</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {opQueue.length === 0 ? (
                      <tr>
                        <td colSpan="4" className="empty-cell">
                          No outpatient tokens in queue.
                        </td>
                      </tr>
                    ) : (
                      opQueue.map((row) => (
                        <tr key={row.token}>
                          <td>
                            <span className="token-code">{row.token}</span>
                            {row.isEmergency && (
                              <span className="em-tag">Emergency</span>
                            )}
                          </td>
                          <td>
                            {row.status === 'waiting'
                              ? `~${row.estimatedWaitMinutes} min (#${row.position})`
                              : row.status === 'consulting'
                              ? 'Now serving'
                              : '—'}
                          </td>
                          <td>
                            <span className={`status-pill is-${row.status}`}>
                              {row.status}
                            </span>
                          </td>
                          <td>
                            <div className="row-actions">
                              {row.status !== 'consulting' && (
                                <button
                                  type="button"
                                  className="mini-btn"
                                  disabled={busy}
                                  onClick={() =>
                                    handleOpStatus(row.token, 'consulting')
                                  }
                                >
                                  Call
                                </button>
                              )}
                              {row.status !== 'completed' && (
                                <button
                                  type="button"
                                  className="mini-btn"
                                  disabled={busy}
                                  onClick={() =>
                                    handleOpStatus(row.token, 'completed')
                                  }
                                >
                                  Done
                                </button>
                              )}
                              {row.status === 'completed' && (
                                <span className="muted-sm">
                                  {row.transferredTo
                                    ? `Handed to ${row.transferredTo}`
                                    : 'Completed'}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="ip-grid">
              {ipPatients.map((ip) => (
                <article key={ip.id} className="dash-card ip-card">
                  <div className="ip-card-head">
                    <div>
                      <span className="token-code">
                        {ip.ward} • Bed {ip.bed}
                      </span>
                      <h3 className="ip-name">{ip.patientName}</h3>
                      <p className="form-subtitle">{ip.condition}</p>
                    </div>
                    <span className="role-tag">{ip.id}</span>
                  </div>

                  <div className="ip-tasks">
                    <span className="field-label">Pending Tasks</span>
                    <div className="task-chips">
                      {TASK_LABELS.map((task) => {
                        const isPending = Boolean(ip.pendingTasks[task.key]);
                        return (
                          <button
                            key={task.key}
                            type="button"
                            disabled={busy}
                            className={`task-chip ${
                              isPending ? 'is-pending' : 'is-done'
                            }`}
                            onClick={() => handleToggleTask(ip.id, task.key)}
                            aria-pressed={isPending}
                          >
                            <span>{isPending ? '●' : '✓'}</span>
                            {task.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ============ TAB 2: QR CODE ============ */}
      {activeTab === 'qr' && (
        <section className="dash-card qr-panel">
          <div className="qr-canvas-box">
            <canvas
              key={qrKey}
              ref={qrCanvasRef}
              className="qr-canvas"
              aria-label="Doctor live status QR code"
            />
          </div>

          <div className="qr-info">
            <h2 className="dash-section-title">Doctor Live Status QR Code</h2>
            <p className="form-subtitle">
              Patients scan this QR code to view your live availability, shift
              times, next doctor on duty, current token, queue count, and
              estimated wait time — <strong>no login required</strong>.
            </p>

            <div className="qr-url-box">
              <code>{liveUrl}</code>
            </div>

            <div className="qr-actions">
              <button
                type="button"
                className="btn-submit"
                onClick={() => {
                  setQrKey((k) => k + 1);
                  showToast('QR code regenerated.');
                }}
              >
                Generate QR
              </button>
              <button
                type="button"
                className="portal-action-btn is-secondary"
                onClick={handleDownloadQr}
              >
                Download PNG
              </button>
              <button
                type="button"
                className="portal-action-btn is-secondary"
                onClick={handlePrintQr}
              >
                Print QR
              </button>
              <a
                className="portal-action-btn is-secondary qr-open-link"
                href={liveUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open Live Page
              </a>
            </div>

            <p className="privacy-footnote" style={{ textAlign: 'left' }}>
              Privacy protected: Patient names and medical details are never
              sent to or displayed on the public QR page.
            </p>
          </div>
        </section>
      )}

      {/* ============ TAB 3: EMERGENCY ALERT ============ */}
      {activeTab === 'alerts' && (
        <section className="alerts-layout">
          <div className="dash-card">
            <h2 className="dash-section-title">
              Medical Assistant — Send Emergency Alert
            </h2>
            <p className="form-subtitle" style={{ marginBottom: '12px' }}>
              Dispatch an urgent alert directly to {doctor.name}.
            </p>

            <form className="vx-form" onSubmit={handleSendAlert}>
              <div className="form-grid-2">
                <div className="field-group">
                  <label htmlFor="al-patient" className="field-label">
                    Patient Name / ID
                  </label>
                  <input
                    id="al-patient"
                    type="text"
                    className="vx-input"
                    value={alertForm.patient}
                    onChange={(e) =>
                      setAlertForm((f) => ({ ...f, patient: e.target.value }))
                    }
                    placeholder="e.g., Arjun Kumar (IP-204)"
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="al-location" className="field-label">
                    Location
                  </label>
                  <input
                    id="al-location"
                    type="text"
                    className="vx-input"
                    value={alertForm.location}
                    onChange={(e) =>
                      setAlertForm((f) => ({ ...f, location: e.target.value }))
                    }
                    placeholder="e.g., Ward B, Bed 04"
                    required
                  />
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="al-priority" className="field-label">
                  Priority
                </label>
                <select
                  id="al-priority"
                  className="vx-input"
                  value={alertForm.priority}
                  onChange={(e) =>
                    setAlertForm((f) => ({ ...f, priority: e.target.value }))
                  }
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="al-note" className="field-label">
                  Short Note
                </label>
                <textarea
                  id="al-note"
                  rows="2"
                  className="vx-input vx-textarea"
                  value={alertForm.note}
                  onChange={(e) =>
                    setAlertForm((f) => ({ ...f, note: e.target.value }))
                  }
                  placeholder="Brief clinical summary for immediate attention"
                  required
                />
              </div>

              <button type="submit" className="btn-submit" disabled={busy}>
                Send Emergency Alert
              </button>
            </form>
          </div>

          <div className="dash-card">
            <h2 className="dash-section-title">
              Incoming Alerts ({activeAlerts.length} active)
            </h2>
            {alerts.length === 0 ? (
              <p className="form-subtitle" style={{ marginTop: '10px' }}>
                No emergency alerts yet.
              </p>
            ) : (
              <div className="alert-list">
                {alerts.map((al) => (
                  <div
                    key={al.id}
                    className={`alert-item ${
                      al.acknowledged ? 'is-ack' : 'is-unread'
                    }`}
                  >
                    <div className="alert-item-top">
                      <span
                        className={`priority-badge is-${al.priority.toLowerCase()}`}
                      >
                        {al.priority}
                      </span>
                      <span className="muted-sm">
                        {new Date(al.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    </div>
                    <strong>
                      {al.patient} • {al.location}
                    </strong>
                    <p className="form-subtitle">{al.note}</p>
                    <div className="alert-item-foot">
                      <span className="muted-sm">From: {al.sentBy}</span>
                      {!al.acknowledged ? (
                        <button
                          type="button"
                          className="mini-btn is-primary"
                          disabled={busy}
                          onClick={() => handleAckAlert(al.id)}
                        >
                          Acknowledge
                        </button>
                      ) : (
                        <span className="status-pill is-completed">
                          Acknowledged
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ============ TAB 4: SHIFT HANDOVER ============ */}
      {activeTab === 'handover' && (
        <section className="alerts-layout">
          <div className="dash-card">
            <h2 className="dash-section-title">Shift Schedule &amp; Next Doctor</h2>
            <form
              className="vx-form"
              style={{ marginTop: '12px' }}
              onSubmit={handleSaveShift}
            >
              <div className="form-grid-2">
                <div className="field-group">
                  <label htmlFor="sh-start" className="field-label">
                    Shift Start
                  </label>
                  <input
                    id="sh-start"
                    type="time"
                    className="vx-input"
                    value={shiftStart}
                    onChange={(e) => setShiftStart(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="sh-end" className="field-label">
                    Shift End
                  </label>
                  <input
                    id="sh-end"
                    type="time"
                    className="vx-input"
                    value={shiftEnd}
                    onChange={(e) => setShiftEnd(e.target.value)}
                  />
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="sh-avg" className="field-label">
                  Avg Consultation Time (minutes per patient)
                </label>
                <input
                  id="sh-avg"
                  type="number"
                  min="2"
                  max="60"
                  className="vx-input"
                  value={avgConsult}
                  onChange={(e) => setAvgConsult(e.target.value)}
                />
              </div>

              {doctorsList.length > 0 && (
                <div className="field-group">
                  <label htmlFor="sh-pick" className="field-label">
                    Pick Registered Next Doctor (optional)
                  </label>
                  <select
                    id="sh-pick"
                    className="vx-input"
                    value={nextDocId}
                    onChange={(e) => {
                      const picked = doctorsList.find(
                        (d) => d.id === e.target.value
                      );
                      setNextDocId(e.target.value);
                      if (picked) {
                        setNextDocName(picked.name);
                        setNextDocDept(picked.department);
                      }
                    }}
                  >
                    <option value="">Custom doctor name</option>
                    {doctorsList.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.department})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="form-grid-2">
                <div className="field-group">
                  <label htmlFor="nd-name" className="field-label">
                    Next Doctor on Duty
                  </label>
                  <input
                    id="nd-name"
                    type="text"
                    className="vx-input"
                    value={nextDocName}
                    onChange={(e) => setNextDocName(e.target.value)}
                    required
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="nd-dept" className="field-label">
                    Department
                  </label>
                  <input
                    id="nd-dept"
                    type="text"
                    className="vx-input"
                    value={nextDocDept}
                    onChange={(e) => setNextDocDept(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="nd-start" className="field-label">
                    Next Shift Start
                  </label>
                  <input
                    id="nd-start"
                    type="time"
                    className="vx-input"
                    value={nextDocStart}
                    onChange={(e) => setNextDocStart(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="nd-end" className="field-label">
                    Next Shift End
                  </label>
                  <input
                    id="nd-end"
                    type="time"
                    className="vx-input"
                    value={nextDocEnd}
                    onChange={(e) => setNextDocEnd(e.target.value)}
                  />
                </div>
              </div>

              <button type="submit" className="btn-submit" disabled={busy}>
                Save Shift Settings
              </button>
            </form>
          </div>

          <div className="dash-card">
            <h2 className="dash-section-title">Transfer Pending Patients</h2>
            <p className="form-subtitle" style={{ marginTop: '6px' }}>
              End your shift and transfer pending patients to{' '}
              <strong>{dashboard?.nextDoctor?.name}</strong> (
              {dashboard?.nextDoctor?.shiftStart} –{' '}
              {dashboard?.nextDoctor?.shiftEnd}).
            </p>

            <div className="live-metrics-grid" style={{ margin: '14px 0' }}>
              <div className="metric-card">
                <span className="metric-label">Pending OP</span>
                <span className="metric-value">{pendingOpCount}</span>
              </div>
              <div className="metric-card">
                <span className="metric-label">Active IP</span>
                <span className="metric-value">{pendingIpCount}</span>
              </div>
            </div>

            {!showHandoverConfirm ? (
              <button
                type="button"
                className="btn-submit"
                disabled={busy}
                onClick={() => setShowHandoverConfirm(true)}
              >
                End Shift &amp; Hand Over
              </button>
            ) : (
              <div className="confirm-handover-box">
                <p className="field-label">
                  Confirm transferring {pendingOpCount} OP and {pendingIpCount}{' '}
                  IP patients to {dashboard?.nextDoctor?.name}?
                </p>
                <div className="portal-actions-row" style={{ padding: 0 }}>
                  <button
                    type="button"
                    className="portal-action-btn is-primary"
                    disabled={busy}
                    onClick={handleConfirmHandover}
                  >
                    Confirm Handover
                  </button>
                  <button
                    type="button"
                    className="portal-action-btn is-secondary"
                    onClick={() => setShowHandoverConfirm(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {handovers.length > 0 && (
              <div style={{ marginTop: '18px' }}>
                <h3 className="field-label" style={{ marginBottom: '8px' }}>
                  Handover History
                </h3>
                <div className="alert-list">
                  {handovers.map((h) => (
                    <div key={h.id} className="alert-item is-ack">
                      <strong>
                        {h.fromDoctor} → {h.toDoctor}
                      </strong>
                      <p className="form-subtitle">
                        Transferred {h.transferredOpCount} OP &amp;{' '}
                        {h.transferredIpCount} IP • Shift {h.toShift}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <YaraAssistant role="doctor" doctorData={dashboard} />
    </div>
  );
}
