import crypto from 'node:crypto';
import fs from 'node:fs';

const TMP_DB_FILE = '/tmp/varisaix-db.json';
const KV_URL =
  process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOKEN =
  process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const KV_KEY = 'varisaix:db:v1';

const MAX_PATIENTS = 500;
const MAX_DOCTORS = 100;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

async function kvCommand(args) {
  const res = await fetch(KV_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KV_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  if (!res.ok) throw new Error(`KV error ${res.status}`);
  const data = await res.json();
  return data.result;
}

async function readDb() {
  if (KV_URL && KV_TOKEN) {
    try {
      const raw = await kvCommand(['GET', KV_KEY]);
      if (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return {
          meta: parsed.meta || emptyDb().meta,
          patients: Array.isArray(parsed.patients) ? parsed.patients : [],
          doctors: Array.isArray(parsed.doctors) ? parsed.doctors : [],
          doctorStates:
            parsed.doctorStates && typeof parsed.doctorStates === 'object'
              ? parsed.doctorStates
              : {}
        };
      }
    } catch {
      // fall through to /tmp
    }
  }

  try {
    if (fs.existsSync(TMP_DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TMP_DB_FILE, 'utf8'));
      return {
        meta: parsed.meta || emptyDb().meta,
        patients: Array.isArray(parsed.patients) ? parsed.patients : [],
        doctors: Array.isArray(parsed.doctors) ? parsed.doctors : [],
        doctorStates:
          parsed.doctorStates && typeof parsed.doctorStates === 'object'
            ? parsed.doctorStates
            : {}
      };
    }
  } catch {
    // ignore corrupt tmp
  }
  return emptyDb();
}

async function writeDb(db) {
  db.meta.updatedAt = new Date().toISOString();
  const payload = JSON.stringify(db);
  if (KV_URL && KV_TOKEN) {
    await kvCommand(['SET', KV_KEY, payload]);
    return;
  }
  fs.writeFileSync(TMP_DB_FILE, payload, 'utf8');
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, originalHex] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

const normalizeEmail = (v) => String(v || '').trim().toLowerCase();
const normalizePhone = (v) => String(v || '').replace(/\D/g, '').slice(-10);

function sanitizeUser(record, role) {
  const { passwordHash, ...safe } = record;
  return { ...safe, role };
}

function createInitialDoctorState(doctor) {
  const iso = new Date().toISOString();
  return {
    doctorId: doctor.id,
    roomNumber: 'Room 204',
    availability: 'available',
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
      { token: 'A-001', seq: 1, status: 'completed', isEmergency: false, arrived: true, patientRef: 'OP-101', addedAt: iso },
      { token: 'A-002', seq: 2, status: 'consulting', isEmergency: false, arrived: true, patientRef: 'OP-102', addedAt: iso },
      { token: 'A-003', seq: 3, status: 'waiting', isEmergency: false, arrived: false, patientRef: 'OP-103', addedAt: iso },
      { token: 'A-004', seq: 4, status: 'waiting', isEmergency: false, arrived: false, patientRef: 'OP-104', addedAt: iso },
      { token: 'A-005', seq: 5, status: 'waiting', isEmergency: false, arrived: false, patientRef: 'OP-105', addedAt: iso },
      { token: 'A-006', seq: 6, status: 'waiting', isEmergency: false, arrived: false, patientRef: 'OP-106', addedAt: iso }
    ],
    ipPatients: [
      {
        id: 'IP-201',
        patientName: 'Ananya Sundaram',
        ward: 'Ward A',
        bed: 'A-12',
        condition: 'Stable — Observation',
        pendingTasks: { rounds: true, tests: false, medicines: true, discharge: false }
      },
      {
        id: 'IP-202',
        patientName: 'Karthik Rajan',
        ward: 'Ward B',
        bed: 'B-04',
        condition: 'Recovering — Post-op Day 2',
        pendingTasks: { rounds: true, tests: true, medicines: true, discharge: false }
      },
      {
        id: 'IP-203',
        patientName: 'Meera Nair',
        ward: 'Ward A',
        bed: 'A-07',
        condition: 'Ready for Discharge Review',
        pendingTasks: { rounds: false, tests: false, medicines: false, discharge: true }
      }
    ],
    alerts: [],
    handovers: [],
    updatedAt: iso
  };
}

function getOrderedWaiting(opQueue) {
  return opQueue
    .filter((i) => i.status === 'waiting')
    .sort((a, b) => (a.isEmergency !== b.isEmergency ? (a.isEmergency ? -1 : 1) : a.seq - b.seq));
}

function buildPublicSnapshot(doctor, state, queryToken = '') {
  const current = state.opQueue.find((t) => t.status === 'consulting') || null;
  const waitingOrdered = getOrderedWaiting(state.opQueue);
  const avg = Number(state.avgConsultMinutes) || 8;
  const q = String(queryToken || '').trim().toUpperCase();

  let tokenInfo = null;
  if (q) {
    const match = state.opQueue.find((item) => {
      const t = item.token.toUpperCase();
      return (
        t === q ||
        String(item.seq) === q ||
        (t.replace(/\D/g, '').replace(/^0+/, '') &&
          t.replace(/\D/g, '').replace(/^0+/, '') === q.replace(/\D/g, '').replace(/^0+/, ''))
      );
    });
    if (match) {
      if (match.status === 'consulting' || match.status === 'completed') {
        tokenInfo = {
          token: match.token,
          status: match.status,
          position: 0,
          patientsAhead: 0,
          initialAhead: match.initialAhead ?? 0,
          estimatedWaitMinutes: 0,
          expectedTurnTime: match.status === 'consulting' ? new Date().toISOString() : null,
          arrived: Boolean(match.arrived),
          arrivedAt: match.arrivedAt || null,
          emergencyDelay: false,
          isEmergency: Boolean(match.isEmergency)
        };
      } else {
        const idx = waitingOrdered.findIndex((w) => w.token === match.token);
        const patientsAhead = idx >= 0 ? idx : 0;
        const estimatedWaitMinutes = patientsAhead * avg;
        const emergencyAheadCount = waitingOrdered.slice(0, Math.max(0, idx)).filter((w) => w.isEmergency).length;
        tokenInfo = {
          token: match.token,
          status: 'waiting',
          position: patientsAhead + 1,
          patientsAhead,
          initialAhead: Math.max(match.initialAhead ?? patientsAhead, patientsAhead),
          estimatedWaitMinutes,
          expectedTurnTime: new Date(Date.now() + estimatedWaitMinutes * 60000).toISOString(),
          arrived: Boolean(match.arrived),
          arrivedAt: match.arrivedAt || null,
          emergencyDelay: !match.isEmergency && emergencyAheadCount > 0,
          emergencyAheadCount,
          isEmergency: Boolean(match.isEmergency)
        };
      }
    } else {
      tokenInfo = { token: q, status: 'not-found', position: null, patientsAhead: null, estimatedWaitMinutes: null, arrived: false, emergencyDelay: false };
    }
  }

  return {
    doctorId: doctor.id,
    doctorName: doctor.name,
    department: doctor.specialization || 'General Medicine',
    roomNumber: state.roomNumber || 'Room 204',
    availability: state.availability,
    shiftStart: state.shiftStart,
    shiftEnd: state.shiftEnd,
    nextDoctor: state.nextDoctor || { name: 'To be assigned', department: doctor.specialization || 'General Medicine', shiftStart: '--:--', shiftEnd: '--:--' },
    currentToken: current ? current.token : 'None',
    waitingCount: waitingOrdered.length,
    avgConsultMinutes: avg,
    nextEstimatedWaitMinutes: waitingOrdered.length > 0 ? (current ? avg : 0) : 0,
    totalEstimatedWaitMinutes: waitingOrdered.length * avg,
    lastEmergencyAt: state.lastEmergencyAt || null,
    tokenInfo,
    updatedAt: state.updatedAt
  };
}

function buildDashboard(doctor, state) {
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
      return { ...item, position, estimatedWaitMinutes: waitMinutes };
    })
    .sort((a, b) => {
      const rank = { consulting: 0, waiting: 1, completed: 2 };
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      if (a.status === 'waiting' && a.isEmergency !== b.isEmergency) return a.isEmergency ? -1 : 1;
      return a.seq - b.seq;
    });

  return {
    doctor: sanitizeUser(doctor, 'doctor'),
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

async function getBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(204).end();

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const db = await readDb();

  const ensureDoc = (doctorId) => {
    const doc = db.doctors.find((d) => d.id === doctorId);
    if (!doc) return null;
    if (!db.doctorStates[doctorId]) {
      db.doctorStates[doctorId] = createInitialDoctorState(doc);
    }
    return { doctor: doc, state: db.doctorStates[doctorId] };
  };

  if (req.method === 'GET' && pathname === '/api/health') {
    return res.status(200).json({
      ok: true,
      storage: KV_URL && KV_TOKEN ? 'kv' : 'tmp',
      patientsRegistered: db.patients.length,
      maxPatients: MAX_PATIENTS,
      doctorsRegistered: db.doctors.length,
      maxDoctors: MAX_DOCTORS
    });
  }

  if (req.method === 'GET' && pathname === '/api/doctors') {
    return res.status(200).json({
      ok: true,
      doctors: db.doctors.map((d) => {
        const s = db.doctorStates[d.id];
        return {
          id: d.id,
          name: d.name,
          department: d.specialization || 'General Medicine',
          roomNumber: s?.roomNumber || 'Room 204',
          availability: s?.availability || 'available',
          shiftStart: s?.shiftStart || '09:00',
          shiftEnd: s?.shiftEnd || '17:00'
        };
      })
    });
  }

  // SSE stream (short-lived snapshot for serverless compatibility; clients auto-poll)
  const sseMatch = pathname.match(/^\/api\/stream\/doctor\/([^/]+)$/);
  if (req.method === 'GET' && sseMatch) {
    const ctx = ensureDoc(decodeURIComponent(sseMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const token = url.searchParams.get('token') || '';
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.status(200).end(`data: ${JSON.stringify(buildPublicSnapshot(ctx.doctor, ctx.state, token))}\nretry: 3000\n\n`);
    return;
  }

  const pubMatch = pathname.match(/^\/api\/public\/doctor\/([^/]+)$/);
  if (req.method === 'GET' && pubMatch) {
    const ctx = ensureDoc(decodeURIComponent(pubMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const token = url.searchParams.get('token') || '';
    return res.status(200).json({ ok: true, status: buildPublicSnapshot(ctx.doctor, ctx.state, token) });
  }

  const dashMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/dashboard$/);
  if (req.method === 'GET' && dashMatch) {
    const ctx = ensureDoc(decodeURIComponent(dashMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    return res.status(200).json({ ok: true, dashboard: buildDashboard(ctx.doctor, ctx.state) });
  }

  const body = await getBody(req);

  // Patient register / login
  if (req.method === 'POST' && pathname === '/api/patients/register') {
    const required = ['name', 'age', 'dob', 'address', 'district', 'state', 'phone', 'disability', 'gender', 'email', 'password'];
    for (const f of required) {
      if (!body[f] || String(body[f]).trim() === '') return res.status(400).json({ ok: false, error: `Please enter your ${f}.` });
    }
    const email = normalizeEmail(body.email);
    const phone = normalizePhone(body.phone);
    if (!EMAIL_RE.test(email)) return res.status(400).json({ ok: false, error: 'Invalid email address.' });
    if (phone.length !== 10) return res.status(400).json({ ok: false, error: 'Phone number must be 10 digits.' });
    if (db.patients.length >= MAX_PATIENTS) return res.status(409).json({ ok: false, error: `Limit of ${MAX_PATIENTS} patients reached.` });
    if (db.patients.some((p) => p.email === email)) return res.status(409).json({ ok: false, error: 'Email already exists.' });
    if (db.patients.some((p) => p.phone === phone)) return res.status(409).json({ ok: false, error: 'Phone already exists.' });

    const record = {
      id: `PAT-${String(db.patients.length + 1).padStart(4, '0')}`,
      name: String(body.name).trim(),
      age: Number(body.age),
      dob: String(body.dob).trim(),
      address: String(body.address).trim(),
      district: String(body.district).trim(),
      state: String(body.state).trim(),
      phone,
      disability: String(body.disability).trim(),
      gender: String(body.gender).trim(),
      email,
      passwordHash: hashPassword(String(body.password)),
      createdAt: new Date().toISOString()
    };
    db.patients.push(record);
    await writeDb(db);
    return res.status(201).json({ ok: true, user: sanitizeUser(record, 'patient') });
  }

  if (req.method === 'POST' && pathname === '/api/patients/login') {
    const id = String(body.identifier || '').trim();
    const email = normalizeEmail(id);
    const phone = normalizePhone(id);
    const patient = db.patients.find((p) => p.email === email || (phone.length === 10 && p.phone === phone));
    if (!patient || !verifyPassword(String(body.password || ''), patient.passwordHash)) {
      return res.status(401).json({ ok: false, error: 'Invalid email/phone number or password.' });
    }
    return res.status(200).json({ ok: true, user: sanitizeUser(patient, 'patient') });
  }

  // Doctor register / login
  if (req.method === 'POST' && pathname === '/api/doctors/register') {
    const required = ['name', 'email', 'phone', 'specialization', 'password'];
    for (const f of required) {
      if (!body[f] || String(body[f]).trim() === '') return res.status(400).json({ ok: false, error: `Please enter your ${f}.` });
    }
    const email = normalizeEmail(body.email);
    const phone = normalizePhone(body.phone);
    if (!EMAIL_RE.test(email)) return res.status(400).json({ ok: false, error: 'Invalid email address.' });
    if (phone.length !== 10) return res.status(400).json({ ok: false, error: 'Phone number must be 10 digits.' });
    if (db.doctors.some((d) => d.email === email)) return res.status(409).json({ ok: false, error: 'Doctor email already exists.' });

    const record = {
      id: `DOC-${String(db.doctors.length + 1).padStart(4, '0')}`,
      name: String(body.name).trim(),
      email,
      phone,
      specialization: String(body.specialization).trim(),
      passwordHash: hashPassword(String(body.password)),
      createdAt: new Date().toISOString()
    };
    db.doctors.push(record);
    db.doctorStates[record.id] = createInitialDoctorState(record);
    await writeDb(db);
    return res.status(201).json({ ok: true, user: sanitizeUser(record, 'doctor') });
  }

  if (req.method === 'POST' && pathname === '/api/doctors/login') {
    const email = normalizeEmail(body.email);
    const doctor = db.doctors.find((d) => d.email === email);
    if (!doctor || !verifyPassword(String(body.password || ''), doctor.passwordHash)) {
      return res.status(401).json({ ok: false, error: 'Invalid email or password.' });
    }
    return res.status(200).json({ ok: true, user: sanitizeUser(doctor, 'doctor') });
  }

  // QR Registration
  if (req.method === 'POST' && pathname === '/api/qr/register') {
    const name = String(body.name || '').trim();
    const phone = normalizePhone(body.phone);
    const ctx = ensureDoc(String(body.doctorId || '').trim());
    if (!name) return res.status(400).json({ ok: false, error: 'Please enter patient name.' });
    if (phone.length !== 10) return res.status(400).json({ ok: false, error: 'Phone number must be 10 digits.' });
    if (!ctx) return res.status(404).json({ ok: false, error: 'Selected doctor not found.' });

    const { doctor, state } = ctx;
    const seq = state.nextTokenSeq++;
    const token = `A-${String(seq).padStart(3, '0')}`;
    const existingWaiting = getOrderedWaiting(state.opQueue).length;
    state.opQueue.push({
      token,
      seq,
      status: 'waiting',
      isEmergency: false,
      arrived: false,
      arrivedAt: null,
      initialAhead: existingWaiting,
      patientRef: `OP-${100 + seq}`,
      patientName: name,
      patientPhone: phone,
      addedAt: new Date().toISOString()
    });
    state.updatedAt = new Date().toISOString();
    await writeDb(db);
    return res.status(201).json({ ok: true, token, doctorId: doctor.id, status: buildPublicSnapshot(doctor, state, token) });
  }

  // Pass Arrived
  const arriveMatch = pathname.match(/^\/api\/pass\/([^/]+)\/([^/]+)\/arrive$/);
  if (req.method === 'POST' && arriveMatch) {
    const ctx = ensureDoc(decodeURIComponent(arriveMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const token = decodeURIComponent(arriveMatch[2]).toUpperCase();
    const target = ctx.state.opQueue.find((t) => t.token.toUpperCase() === token);
    if (!target) return res.status(404).json({ ok: false, error: 'Token pass not found.' });
    target.arrived = true;
    target.arrivedAt = new Date().toISOString();
    ctx.state.updatedAt = target.arrivedAt;
    await writeDb(db);
    return res.status(200).json({ ok: true, status: buildPublicSnapshot(ctx.doctor, ctx.state, target.token) });
  }

  // Doctor mutations
  const availMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/availability$/);
  if (req.method === 'POST' && availMatch) {
    const ctx = ensureDoc(decodeURIComponent(availMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const { state } = ctx;
    if (['available', 'on break', 'shift over'].includes(body.availability)) state.availability = body.availability;
    if (body.shiftStart) state.shiftStart = String(body.shiftStart).trim();
    if (body.shiftEnd) state.shiftEnd = String(body.shiftEnd).trim();
    if (body.avgConsultMinutes) state.avgConsultMinutes = Math.max(2, Math.min(60, Math.round(Number(body.avgConsultMinutes))));
    if (body.nextDoctor) state.nextDoctor = { ...state.nextDoctor, ...body.nextDoctor };
    state.updatedAt = new Date().toISOString();
    await writeDb(db);
    return res.status(200).json({ ok: true, dashboard: buildDashboard(ctx.doctor, state) });
  }

  const nextMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/op\/next$/);
  if (req.method === 'POST' && nextMatch) {
    const ctx = ensureDoc(decodeURIComponent(nextMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const { state } = ctx;
    const cur = state.opQueue.find((t) => t.status === 'consulting');
    if (cur) cur.status = 'completed';
    const waiting = getOrderedWaiting(state.opQueue);
    if (waiting.length > 0) waiting[0].status = 'consulting';
    state.updatedAt = new Date().toISOString();
    await writeDb(db);
    return res.status(200).json({ ok: true, dashboard: buildDashboard(ctx.doctor, state) });
  }

  const addOpMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/op\/add$/);
  if (req.method === 'POST' && addOpMatch) {
    const ctx = ensureDoc(decodeURIComponent(addOpMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const { state } = ctx;
    const seq = state.nextTokenSeq++;
    const isEmergency = Boolean(body.isEmergency);
    const token = `${isEmergency ? 'E' : 'A'}-${String(seq).padStart(3, '0')}`;
    const nowIso = new Date().toISOString();
    state.opQueue.push({
      token,
      seq,
      status: 'waiting',
      isEmergency,
      arrived: false,
      initialAhead: isEmergency ? 0 : getOrderedWaiting(state.opQueue).length,
      patientRef: `OP-${100 + seq}`,
      addedAt: nowIso
    });
    if (isEmergency) state.lastEmergencyAt = nowIso;
    state.updatedAt = nowIso;
    await writeDb(db);
    return res.status(201).json({ ok: true, token, dashboard: buildDashboard(ctx.doctor, state) });
  }

  const opStatusMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/op\/([^/]+)\/status$/);
  if (req.method === 'POST' && opStatusMatch) {
    const ctx = ensureDoc(decodeURIComponent(opStatusMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const target = ctx.state.opQueue.find((t) => t.token === decodeURIComponent(opStatusMatch[2]));
    if (!target) return res.status(404).json({ ok: false, error: 'Token not found.' });
    if (body.status === 'consulting') ctx.state.opQueue.forEach((t) => { if (t.status === 'consulting') t.status = 'completed'; });
    target.status = body.status;
    ctx.state.updatedAt = new Date().toISOString();
    await writeDb(db);
    return res.status(200).json({ ok: true, dashboard: buildDashboard(ctx.doctor, ctx.state) });
  }

  const ipTaskMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/ip\/([^/]+)\/task$/);
  if (req.method === 'POST' && ipTaskMatch) {
    const ctx = ensureDoc(decodeURIComponent(ipTaskMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const pat = ctx.state.ipPatients.find((p) => p.id === decodeURIComponent(ipTaskMatch[2]));
    if (!pat) return res.status(404).json({ ok: false, error: 'IP patient not found.' });
    pat.pendingTasks[body.taskKey] = !pat.pendingTasks[body.taskKey];
    ctx.state.updatedAt = new Date().toISOString();
    await writeDb(db);
    return res.status(200).json({ ok: true, dashboard: buildDashboard(ctx.doctor, ctx.state) });
  }

  const alertMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/alerts$/);
  if (req.method === 'POST' && alertMatch) {
    const ctx = ensureDoc(decodeURIComponent(alertMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const alert = {
      id: `ALT-${Date.now().toString(36).toUpperCase()}`,
      patient: String(body.patient || '').trim(),
      location: String(body.location || '').trim(),
      priority: body.priority || 'High',
      note: String(body.note || '').trim(),
      sentBy: body.sentBy || 'Medical Assistant',
      acknowledged: false,
      createdAt: new Date().toISOString()
    };
    ctx.state.alerts.unshift(alert);
    ctx.state.updatedAt = new Date().toISOString();
    await writeDb(db);
    return res.status(201).json({ ok: true, alert, dashboard: buildDashboard(ctx.doctor, ctx.state) });
  }

  const ackMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/alerts\/([^/]+)\/ack$/);
  if (req.method === 'POST' && ackMatch) {
    const ctx = ensureDoc(decodeURIComponent(ackMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const al = ctx.state.alerts.find((a) => a.id === decodeURIComponent(ackMatch[2]));
    if (al) al.acknowledged = true;
    ctx.state.updatedAt = new Date().toISOString();
    await writeDb(db);
    return res.status(200).json({ ok: true, dashboard: buildDashboard(ctx.doctor, ctx.state) });
  }

  const handoverMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/handover$/);
  if (req.method === 'POST' && handoverMatch) {
    const ctx = ensureDoc(decodeURIComponent(handoverMatch[1]));
    if (!ctx) return res.status(404).json({ ok: false, error: 'Doctor not found.' });
    const { doctor, state } = ctx;
    const pendingOp = state.opQueue.filter((t) => t.status === 'waiting' || t.status === 'consulting');
    const activeIp = state.ipPatients.filter((p) => Object.values(p.pendingTasks).some(Boolean));
    const nextDoc = state.nextDoctor;
    const handover = {
      id: `HND-${Date.now().toString(36).toUpperCase()}`,
      fromDoctor: doctor.name,
      toDoctor: nextDoc.name,
      toShift: `${nextDoc.shiftStart} – ${nextDoc.shiftEnd}`,
      transferredOpCount: pendingOp.length,
      transferredIpCount: activeIp.length,
      transferredAt: new Date().toISOString()
    };
    state.opQueue = state.opQueue.map((t) =>
      t.status === 'waiting' || t.status === 'consulting' ? { ...t, status: 'completed', transferredTo: nextDoc.name } : t
    );
    state.availability = 'shift over';
    state.handovers.unshift(handover);
    state.updatedAt = new Date().toISOString();
    await writeDb(db);
    return res.status(200).json({ ok: true, handover, dashboard: buildDashboard(doctor, state) });
  }

  return res.status(404).json({ ok: false, error: `Endpoint not found: ${req.method} ${pathname}` });
}
