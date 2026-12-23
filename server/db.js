import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'varisaix-db.json');

export const MAX_PATIENTS = 500;
export const MAX_DOCTORS = 100;

function emptyDb() {
  return {
    meta: {
      version: 3,
      maxPatients: MAX_PATIENTS,
      maxDoctors: MAX_DOCTORS,
      updatedAt: new Date().toISOString()
    },
    patients: [],
    doctors: [],
    doctorStates: {}
  };
}

let db = emptyDb();
let writeChain = Promise.resolve();

function ensureStorage() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(emptyDb(), null, 2), 'utf8');
  }
}

export function loadDatabase() {
  ensureStorage();
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    db = {
      meta: parsed.meta || emptyDb().meta,
      patients: Array.isArray(parsed.patients) ? parsed.patients : [],
      doctors: Array.isArray(parsed.doctors) ? parsed.doctors : [],
      doctorStates:
        parsed.doctorStates && typeof parsed.doctorStates === 'object'
          ? parsed.doctorStates
          : {}
    };
  } catch {
    db = emptyDb();
    persistAtomic();
  }
}

function persistAtomic() {
  db.meta.updatedAt = new Date().toISOString();
  const payload = JSON.stringify(db, null, 2);
  writeChain = writeChain.then(async () => {
    const tmpFile = `${DB_FILE}.tmp`;
    await fs.promises.writeFile(tmpFile, payload, 'utf8');
    await fs.promises.rename(tmpFile, DB_FILE);
  });
  return writeChain;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, originalHex] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function normalizePhone(value) {
  return String(value || '').replace(/\D/g, '').slice(-10);
}

export function sanitizePatient(record) {
  const { passwordHash, ...safe } = record;
  return { ...safe, role: 'patient' };
}

export function sanitizeDoctor(record) {
  const { passwordHash, ...safe } = record;
  return { ...safe, role: 'doctor' };
}

export function getStats() {
  return {
    patientsRegistered: db.patients.length,
    maxPatients: MAX_PATIENTS,
    doctorsRegistered: db.doctors.length,
    maxDoctors: MAX_DOCTORS
  };
}

export function listPublicDoctors() {
  return db.doctors.map((d) => {
    const state = db.doctorStates[d.id];
    return {
      id: d.id,
      name: d.name,
      department: d.specialization || 'General Medicine',
      roomNumber: state?.roomNumber || 'Room 204',
      availability: state?.availability || 'available',
      shiftStart: state?.shiftStart || '09:00',
      shiftEnd: state?.shiftEnd || '17:00'
    };
  });
}

export function findPatientByEmailOrPhone(identifier) {
  const raw = String(identifier || '').trim();
  const email = normalizeEmail(raw);
  const phone = normalizePhone(raw);

  return (
    db.patients.find((p) => {
      if (email && p.email === email) return true;
      if (phone.length === 10 && p.phone === phone) return true;
      return false;
    }) || null
  );
}

export function findDoctorByEmail(emailInput) {
  const email = normalizeEmail(emailInput);
  return db.doctors.find((d) => d.email === email) || null;
}

export function findDoctorById(doctorId) {
  return db.doctors.find((d) => d.id === doctorId) || null;
}

function createInitialDoctorState(doctor) {
  const iso = new Date().toISOString();
  return {
    doctorId: doctor.id,
    roomNumber: 'Room 204',
    availability: 'available', // 'available' | 'on break' | 'shift over'
    shiftStart: '09:00',
    shiftEnd: '17:00',
    avgConsultMinutes: 8,
    lastEmergencyAt: null,
    nextDoctor: {
      id: 'DOC-NEXT',
      name: 'Dr. Kavitha Raman',
      department: doctor.specialization || 'General Medicine',
      shiftStart: '17:00',
      shiftEnd: '01:00'
    },
    nextTokenSeq: 7,
    opQueue: [
      {
        token: 'A-001',
        seq: 1,
        status: 'completed',
        isEmergency: false,
        arrived: true,
        patientRef: 'OP-101',
        addedAt: iso
      },
      {
        token: 'A-002',
        seq: 2,
        status: 'consulting',
        isEmergency: false,
        arrived: true,
        patientRef: 'OP-102',
        addedAt: iso
      },
      {
        token: 'A-003',
        seq: 3,
        status: 'waiting',
        isEmergency: false,
        arrived: false,
        patientRef: 'OP-103',
        addedAt: iso
      },
      {
        token: 'A-004',
        seq: 4,
        status: 'waiting',
        isEmergency: false,
        arrived: false,
        patientRef: 'OP-104',
        addedAt: iso
      },
      {
        token: 'A-005',
        seq: 5,
        status: 'waiting',
        isEmergency: false,
        arrived: false,
        patientRef: 'OP-105',
        addedAt: iso
      },
      {
        token: 'A-006',
        seq: 6,
        status: 'waiting',
        isEmergency: false,
        arrived: false,
        patientRef: 'OP-106',
        addedAt: iso
      }
    ],
    ipPatients: [
      {
        id: 'IP-201',
        patientName: 'Ananya Sundaram',
        ward: 'Ward A',
        bed: 'A-12',
        condition: 'Stable — Observation',
        pendingTasks: {
          rounds: true,
          tests: false,
          medicines: true,
          discharge: false
        }
      },
      {
        id: 'IP-202',
        patientName: 'Karthik Rajan',
        ward: 'Ward B',
        bed: 'B-04',
        condition: 'Recovering — Post-op Day 2',
        pendingTasks: {
          rounds: true,
          tests: true,
          medicines: true,
          discharge: false
        }
      },
      {
        id: 'IP-203',
        patientName: 'Meera Nair',
        ward: 'Ward A',
        bed: 'A-07',
        condition: 'Ready for Discharge Review',
        pendingTasks: {
          rounds: false,
          tests: false,
          medicines: false,
          discharge: true
        }
      }
    ],
    alerts: [],
    handovers: [],
    updatedAt: iso
  };
}

export function ensureDoctorState(doctorId) {
  const doctor = findDoctorById(doctorId);
  if (!doctor) return null;
  if (!db.doctorStates[doctorId]) {
    db.doctorStates[doctorId] = createInitialDoctorState(doctor);
    persistAtomic();
  }
  return { doctor, state: db.doctorStates[doctorId] };
}

function getOrderedWaiting(opQueue) {
  return opQueue
    .filter((item) => item.status === 'waiting')
    .sort((a, b) => {
      if (a.isEmergency !== b.isEmergency) return a.isEmergency ? -1 : 1;
      return a.seq - b.seq;
    });
}

function buildPublicSnapshot(doctor, state, queryToken = '') {
  const current = state.opQueue.find((t) => t.status === 'consulting') || null;
  const waitingOrdered = getOrderedWaiting(state.opQueue);
  const avg = Number(state.avgConsultMinutes) || 8;

  const normalizedQuery = String(queryToken || '')
    .trim()
    .toUpperCase();

  let tokenInfo = null;
  if (normalizedQuery) {
    const match = state.opQueue.find((item) => {
      const tUpper = item.token.toUpperCase();
      return (
        tUpper === normalizedQuery ||
        String(item.seq) === normalizedQuery ||
        (tUpper.replace(/\D/g, '').replace(/^0+/, '') &&
          tUpper.replace(/\D/g, '').replace(/^0+/, '') ===
            normalizedQuery.replace(/\D/g, '').replace(/^0+/, ''))
      );
    });

    if (match) {
      if (match.status === 'consulting') {
        tokenInfo = {
          token: match.token,
          status: 'consulting',
          position: 0,
          patientsAhead: 0,
          initialAhead: match.initialAhead ?? 0,
          estimatedWaitMinutes: 0,
          expectedTurnTime: new Date().toISOString(),
          arrived: Boolean(match.arrived),
          arrivedAt: match.arrivedAt || null,
          emergencyDelay: false,
          isEmergency: Boolean(match.isEmergency)
        };
      } else if (match.status === 'completed') {
        tokenInfo = {
          token: match.token,
          status: 'completed',
          position: 0,
          patientsAhead: 0,
          initialAhead: match.initialAhead ?? 0,
          estimatedWaitMinutes: 0,
          expectedTurnTime: null,
          arrived: Boolean(match.arrived),
          arrivedAt: match.arrivedAt || null,
          emergencyDelay: false,
          isEmergency: Boolean(match.isEmergency)
        };
      } else {
        const idx = waitingOrdered.findIndex((w) => w.token === match.token);
        const patientsAhead = idx >= 0 ? idx : 0;
        const estimatedWaitMinutes = patientsAhead * avg;
        const turnDate = new Date(Date.now() + estimatedWaitMinutes * 60000);
        const emergencyAheadCount = waitingOrdered
          .slice(0, idx >= 0 ? idx : 0)
          .filter((w) => w.isEmergency).length;

        tokenInfo = {
          token: match.token,
          status: 'waiting',
          position: patientsAhead + 1,
          patientsAhead,
          initialAhead: Math.max(match.initialAhead ?? patientsAhead, patientsAhead),
          estimatedWaitMinutes,
          expectedTurnTime: turnDate.toISOString(),
          arrived: Boolean(match.arrived),
          arrivedAt: match.arrivedAt || null,
          emergencyDelay: !match.isEmergency && emergencyAheadCount > 0,
          emergencyAheadCount,
          isEmergency: Boolean(match.isEmergency)
        };
      }
    } else {
      tokenInfo = {
        token: normalizedQuery,
        status: 'not-found',
        position: null,
        patientsAhead: null,
        estimatedWaitMinutes: null,
        expectedTurnTime: null,
        arrived: false,
        emergencyDelay: false
      };
    }
  }

  // PRIVACY: NEVER include any patient names, phones, or medical details!
  return {
    doctorId: doctor.id,
    doctorName: doctor.name,
    department: doctor.specialization || 'General Medicine',
    roomNumber: state.roomNumber || 'Room 204',
    availability: state.availability,
    shiftStart: state.shiftStart,
    shiftEnd: state.shiftEnd,
    nextDoctor: {
      name: state.nextDoctor?.name || 'To be assigned',
      department:
        state.nextDoctor?.department ||
        doctor.specialization ||
        'General Medicine',
      shiftStart: state.nextDoctor?.shiftStart || '--:--',
      shiftEnd: state.nextDoctor?.shiftEnd || '--:--'
    },
    currentToken: current ? current.token : 'None',
    waitingCount: waitingOrdered.length,
    avgConsultMinutes: avg,
    nextEstimatedWaitMinutes:
      waitingOrdered.length > 0 ? (current ? avg : 0) : 0,
    totalEstimatedWaitMinutes: waitingOrdered.length * avg,
    lastEmergencyAt: state.lastEmergencyAt || null,
    tokenInfo,
    updatedAt: state.updatedAt
  };
}

export function getPublicDoctorStatus(doctorId, queryToken = '') {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  return buildPublicSnapshot(ctx.doctor, ctx.state, queryToken);
}

export function getDoctorDashboard(doctorId) {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  const { doctor, state } = ctx;
  const avg = Number(state.avgConsultMinutes) || 8;
  const waitingOrdered = getOrderedWaiting(state.opQueue);

  const enrichedOp = state.opQueue
    .map((item) => {
      let waitMinutes = 0;
      let position = 0;
      if (item.status === 'waiting') {
        const idx = waitingOrdered.findIndex((w) => w.token === item.token);
        position = idx + 1;
        waitMinutes = Math.max(0, idx) * avg;
      }
      return {
        ...item,
        position,
        estimatedWaitMinutes: waitMinutes
      };
    })
    .sort((a, b) => {
      const rank = { consulting: 0, waiting: 1, completed: 2 };
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      if (a.status === 'waiting' && a.isEmergency !== b.isEmergency) {
        return a.isEmergency ? -1 : 1;
      }
      return a.seq - b.seq;
    });

  return {
    doctor: sanitizeDoctor(doctor),
    roomNumber: state.roomNumber || 'Room 204',
    availability: state.availability,
    shiftStart: state.shiftStart,
    shiftEnd: state.shiftEnd,
    avgConsultMinutes: avg,
    nextDoctor: state.nextDoctor,
    opQueue: enrichedOp,
    ipPatients: state.ipPatients,
    alerts: state.alerts,
    handovers: state.handovers,
    publicSnapshot: buildPublicSnapshot(doctor, state),
    updatedAt: state.updatedAt
  };
}

export async function updateDoctorShift(doctorId, patch) {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  const { state } = ctx;

  if (
    patch.availability &&
    ['available', 'on break', 'shift over'].includes(patch.availability)
  ) {
    state.availability = patch.availability;
  }
  if (patch.roomNumber) state.roomNumber = String(patch.roomNumber).trim();
  if (patch.shiftStart) state.shiftStart = String(patch.shiftStart).trim();
  if (patch.shiftEnd) state.shiftEnd = String(patch.shiftEnd).trim();
  if (patch.avgConsultMinutes !== undefined) {
    const num = Number(patch.avgConsultMinutes);
    if (Number.isFinite(num) && num >= 2 && num <= 60) {
      state.avgConsultMinutes = Math.round(num);
    }
  }
  if (patch.nextDoctor && typeof patch.nextDoctor === 'object') {
    state.nextDoctor = {
      id: patch.nextDoctor.id || state.nextDoctor?.id || 'DOC-NEXT',
      name: String(patch.nextDoctor.name || state.nextDoctor?.name || '').trim(),
      department: String(
        patch.nextDoctor.department || state.nextDoctor?.department || ''
      ).trim(),
      shiftStart: String(
        patch.nextDoctor.shiftStart || state.nextDoctor?.shiftStart || '17:00'
      ).trim(),
      shiftEnd: String(
        patch.nextDoctor.shiftEnd || state.nextDoctor?.shiftEnd || '01:00'
      ).trim()
    };
  }

  state.updatedAt = new Date().toISOString();
  await persistAtomic();
  return getDoctorDashboard(doctorId);
}

export async function advanceNextOpToken(doctorId) {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  const { state } = ctx;

  const current = state.opQueue.find((t) => t.status === 'consulting');
  if (current) {
    current.status = 'completed';
  }

  const waitingOrdered = getOrderedWaiting(state.opQueue);
  if (waitingOrdered.length > 0) {
    const next = waitingOrdered[0];
    next.status = 'consulting';
    if (state.availability === 'shift over') {
      state.availability = 'available';
    }
  }

  state.updatedAt = new Date().toISOString();
  await persistAtomic();
  return getDoctorDashboard(doctorId);
}

export async function addOpToken(
  doctorId,
  { isEmergency = false, patientName = '', phone = '' } = {}
) {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  const { state } = ctx;

  const existingWaiting = getOrderedWaiting(state.opQueue).length;
  const seq = state.nextTokenSeq++;
  const prefix = isEmergency ? 'E' : 'A';
  const token = `${prefix}-${String(seq).padStart(3, '0')}`;
  const nowIso = new Date().toISOString();

  state.opQueue.push({
    token,
    seq,
    status: 'waiting',
    isEmergency: Boolean(isEmergency),
    arrived: false,
    arrivedAt: null,
    initialAhead: isEmergency ? 0 : existingWaiting,
    patientRef: `OP-${100 + seq}`,
    patientName: patientName ? String(patientName).trim() : '',
    patientPhone: phone ? normalizePhone(phone) : '',
    addedAt: nowIso
  });

  if (isEmergency) {
    state.lastEmergencyAt = nowIso;
  }

  state.updatedAt = nowIso;
  await persistAtomic();
  return {
    token,
    dashboard: getDoctorDashboard(doctorId),
    publicStatus: buildPublicSnapshot(ctx.doctor, state, token)
  };
}

export async function markPassArrived(doctorId, tokenCode) {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  const { state } = ctx;
  const normalized = String(tokenCode || '').trim().toUpperCase();
  const target = state.opQueue.find(
    (t) => t.token.toUpperCase() === normalized
  );
  if (!target) {
    const err = new Error('Token pass not found.');
    err.status = 404;
    throw err;
  }
  target.arrived = true;
  target.arrivedAt = new Date().toISOString();
  state.updatedAt = target.arrivedAt;
  await persistAtomic();
  return buildPublicSnapshot(ctx.doctor, state, target.token);
}

export async function setOpTokenStatus(doctorId, tokenCode, status) {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  if (!['waiting', 'consulting', 'completed'].includes(status)) {
    const err = new Error('Invalid token status.');
    err.status = 400;
    throw err;
  }
  const { state } = ctx;
  const target = state.opQueue.find((t) => t.token === tokenCode);
  if (!target) {
    const err = new Error('Token not found.');
    err.status = 404;
    throw err;
  }

  if (status === 'consulting') {
    state.opQueue.forEach((t) => {
      if (t.status === 'consulting') t.status = 'completed';
    });
  }

  target.status = status;
  state.updatedAt = new Date().toISOString();
  await persistAtomic();
  return getDoctorDashboard(doctorId);
}

export async function toggleIpTask(doctorId, ipId, taskKey) {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  const validTasks = ['rounds', 'tests', 'medicines', 'discharge'];
  if (!validTasks.includes(taskKey)) {
    const err = new Error('Invalid task key.');
    err.status = 400;
    throw err;
  }
  const { state } = ctx;
  const patient = state.ipPatients.find((p) => p.id === ipId);
  if (!patient) {
    const err = new Error('Inpatient record not found.');
    err.status = 404;
    throw err;
  }

  patient.pendingTasks[taskKey] = !patient.pendingTasks[taskKey];
  state.updatedAt = new Date().toISOString();
  await persistAtomic();
  return getDoctorDashboard(doctorId);
}

export async function addEmergencyAlert(doctorId, payload) {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  const { state } = ctx;

  const patient = String(payload.patient || '').trim();
  const location = String(payload.location || '').trim();
  const priority = String(payload.priority || 'High').trim();
  const note = String(payload.note || '').trim();

  if (!patient || !location || !note) {
    const err = new Error('Patient, location, and short note are required.');
    err.status = 400;
    throw err;
  }

  const alert = {
    id: `ALT-${Date.now().toString(36).toUpperCase()}`,
    patient,
    location,
    priority: ['Critical', 'High', 'Urgent'].includes(priority) ? priority : 'High',
    note,
    sentBy: String(payload.sentBy || 'Medical Assistant').trim(),
    acknowledged: false,
    createdAt: new Date().toISOString()
  };

  state.alerts.unshift(alert);
  state.updatedAt = new Date().toISOString();
  await persistAtomic();
  return { alert, dashboard: getDoctorDashboard(doctorId) };
}

export async function acknowledgeAlert(doctorId, alertId) {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  const { state } = ctx;
  const target = state.alerts.find((a) => a.id === alertId);
  if (!target) {
    const err = new Error('Alert not found.');
    err.status = 404;
    throw err;
  }
  target.acknowledged = true;
  target.acknowledgedAt = new Date().toISOString();
  state.updatedAt = new Date().toISOString();
  await persistAtomic();
  return getDoctorDashboard(doctorId);
}

export async function performShiftHandover(doctorId) {
  const ctx = ensureDoctorState(doctorId);
  if (!ctx) return null;
  const { doctor, state } = ctx;

  const pendingOp = state.opQueue.filter(
    (t) => t.status === 'waiting' || t.status === 'consulting'
  );
  const activeIp = state.ipPatients.filter((p) =>
    Object.values(p.pendingTasks).some(Boolean)
  );

  const nextDoc = state.nextDoctor || {
    id: 'DOC-NEXT',
    name: 'Dr. Kavitha Raman',
    department: doctor.specialization || 'General Medicine',
    shiftStart: '17:00',
    shiftEnd: '01:00'
  };

  const handoverRecord = {
    id: `HND-${Date.now().toString(36).toUpperCase()}`,
    fromDoctor: doctor.name,
    toDoctor: nextDoc.name,
    toShift: `${nextDoc.shiftStart} – ${nextDoc.shiftEnd}`,
    transferredOpCount: pendingOp.length,
    transferredIpCount: activeIp.length,
    transferredAt: new Date().toISOString()
  };

  if (nextDoc.id && nextDoc.id !== doctor.id && findDoctorById(nextDoc.id)) {
    const targetCtx = ensureDoctorState(nextDoc.id);
    if (targetCtx) {
      for (const op of pendingOp) {
        const seq = targetCtx.state.nextTokenSeq++;
        targetCtx.state.opQueue.push({
          ...op,
          seq,
          status: 'waiting',
          transferredFrom: doctor.name
        });
      }
      for (const ip of activeIp) {
        if (!targetCtx.state.ipPatients.some((p) => p.id === ip.id)) {
          targetCtx.state.ipPatients.push({ ...ip });
        }
      }
      targetCtx.state.updatedAt = new Date().toISOString();
    }
  }

  state.opQueue = state.opQueue.map((t) =>
    t.status === 'waiting' || t.status === 'consulting'
      ? { ...t, status: 'completed', transferredTo: nextDoc.name }
      : t
  );
  state.availability = 'shift over';
  state.handovers.unshift(handoverRecord);
  state.updatedAt = new Date().toISOString();

  await persistAtomic();
  return { handover: handoverRecord, dashboard: getDoctorDashboard(doctorId) };
}

export async function createPatient(data) {
  if (db.patients.length >= MAX_PATIENTS) {
    const err = new Error(`Registration limit of ${MAX_PATIENTS} patients reached.`);
    err.status = 409;
    throw err;
  }

  const email = normalizeEmail(data.email);
  const phone = normalizePhone(data.phone);

  if (db.patients.some((p) => p.email === email)) {
    const err = new Error('An account with this email already exists.');
    err.status = 409;
    throw err;
  }

  if (db.patients.some((p) => p.phone === phone)) {
    const err = new Error('An account with this phone number already exists.');
    err.status = 409;
    throw err;
  }

  const record = {
    id: `PAT-${String(db.patients.length + 1).padStart(4, '0')}`,
    name: String(data.name).trim(),
    age: Number(data.age),
    dob: String(data.dob).trim(),
    address: String(data.address).trim(),
    district: String(data.district).trim(),
    state: String(data.state).trim(),
    phone,
    disability: String(data.disability).trim(),
    gender: String(data.gender).trim(),
    email,
    passwordHash: hashPassword(String(data.password)),
    createdAt: new Date().toISOString()
  };

  db.patients.push(record);
  await persistAtomic();
  return sanitizePatient(record);
}

export async function createDoctor(data) {
  if (db.doctors.length >= MAX_DOCTORS) {
    const err = new Error(`Registration limit of ${MAX_DOCTORS} doctors reached.`);
    err.status = 409;
    throw err;
  }

  const email = normalizeEmail(data.email);
  const phone = normalizePhone(data.phone);

  if (db.doctors.some((d) => d.email === email)) {
    const err = new Error('A doctor account with this email already exists.');
    err.status = 409;
    throw err;
  }

  if (db.doctors.some((d) => d.phone === phone)) {
    const err = new Error('A doctor account with this phone number already exists.');
    err.status = 409;
    throw err;
  }

  const record = {
    id: `DOC-${String(db.doctors.length + 1).padStart(4, '0')}`,
    name: String(data.name).trim(),
    email,
    phone,
    specialization: String(data.specialization).trim(),
    passwordHash: hashPassword(String(data.password)),
    createdAt: new Date().toISOString()
  };

  db.doctors.push(record);
  db.doctorStates[record.id] = createInitialDoctorState(record);
  await persistAtomic();
  return sanitizeDoctor(record);
}

loadDatabase();
