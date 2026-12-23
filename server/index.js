import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  acknowledgeAlert,
  addEmergencyAlert,
  addOpToken,
  advanceNextOpToken,
  createDoctor,
  createPatient,
  findDoctorByEmail,
  findPatientByEmailOrPhone,
  getDoctorDashboard,
  getPublicDoctorStatus,
  getStats,
  listPublicDoctors,
  markPassArrived,
  performShiftHandover,
  sanitizeDoctor,
  sanitizePatient,
  setOpTokenStatus,
  toggleIpTask,
  updateDoctorShift,
  verifyPassword
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 4000;
const DIST_DIR = path.join(__dirname, '..', 'dist');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

// Active SSE subscribers per doctorId: Map<doctorId, Set<{ res, token }>>
const sseClients = new Map();

function broadcastDoctorUpdate(doctorId) {
  const subs = sseClients.get(doctorId);
  if (!subs || subs.size === 0) return;

  for (const client of subs) {
    const publicPayload = getPublicDoctorStatus(doctorId, client.token);
    if (!publicPayload) continue;
    try {
      client.res.write(`data: ${JSON.stringify(publicPayload)}\n\n`);
    } catch {
      subs.delete(client);
    }
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 64) {
        reject(new Error('Request payload too large.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Invalid JSON body.');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function validatePatientRegistration(body) {
  const required = [
    'name',
    'age',
    'dob',
    'address',
    'district',
    'state',
    'phone',
    'disability',
    'gender',
    'email',
    'password'
  ];

  for (const field of required) {
    if (!body[field] || String(body[field]).trim() === '') {
      return `Please enter your ${field === 'dob' ? 'date of birth' : field}.`;
    }
  }

  const age = Number(body.age);
  if (!Number.isFinite(age) || age < 0 || age > 130) {
    return 'Please enter a valid age between 0 and 130.';
  }

  const phoneDigits = String(body.phone).replace(/\D/g, '');
  if (phoneDigits.length !== 10) {
    return 'Phone number must be exactly 10 digits.';
  }

  if (!['Yes', 'No'].includes(body.disability)) {
    return 'Please select disability status (Yes or No).';
  }

  if (!['Male', 'Female'].includes(body.gender)) {
    return 'Please select gender (Male or Female).';
  }

  if (!EMAIL_RE.test(String(body.email).trim())) {
    return 'Please enter a valid email address.';
  }

  if (String(body.password).length < 6) {
    return 'Password must be at least 6 characters long.';
  }

  if (
    body.confirmPassword !== undefined &&
    String(body.password) !== String(body.confirmPassword)
  ) {
    return 'Passwords do not match.';
  }

  return null;
}

function validateDoctorRegistration(body) {
  const required = ['name', 'email', 'phone', 'specialization', 'password'];
  for (const field of required) {
    if (!body[field] || String(body[field]).trim() === '') {
      return `Please enter your ${field}.`;
    }
  }

  if (!EMAIL_RE.test(String(body.email).trim())) {
    return 'Please enter a valid email address.';
  }

  const phoneDigits = String(body.phone).replace(/\D/g, '');
  if (phoneDigits.length !== 10) {
    return 'Phone number must be exactly 10 digits.';
  }

  if (String(body.password).length < 6) {
    return 'Password must be at least 6 characters long.';
  }

  if (
    body.confirmPassword !== undefined &&
    String(body.password) !== String(body.confirmPassword)
  ) {
    return 'Passwords do not match.';
  }

  return null;
}

function serveStatic(req, res, pathname) {
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('API server running. Build frontend with npm run build to serve static files.');
    return;
  }

  const safePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let filePath = path.join(DIST_DIR, safePath);

  if (
    !filePath.startsWith(DIST_DIR) ||
    !fs.existsSync(filePath) ||
    fs.statSync(filePath).isDirectory()
  ) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream'
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { ok: true, ...getStats() });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/doctors') {
      sendJson(res, 200, { ok: true, doctors: listPublicDoctors() });
      return;
    }

    // ---- Real-time SSE Stream (PUBLIC — zero patient names/medical data) ----
    const sseMatch = pathname.match(/^\/api\/stream\/doctor\/([^/]+)$/);
    if (req.method === 'GET' && sseMatch) {
      const doctorId = decodeURIComponent(sseMatch[1]);
      const token = url.searchParams.get('token') || '';
      const initial = getPublicDoctorStatus(doctorId, token);
      if (!initial) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*'
      });

      const client = { res, token };
      if (!sseClients.has(doctorId)) sseClients.set(doctorId, new Set());
      sseClients.get(doctorId).add(client);

      res.write(`data: ${JSON.stringify(initial)}\n\n`);

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(keepAlive);
        const subs = sseClients.get(doctorId);
        if (subs) subs.delete(client);
      });
      return;
    }

    // ---- Public Doctor Live Status (QR Scan, no login) ----
    const pubMatch = pathname.match(/^\/api\/public\/doctor\/([^/]+)$/);
    if (req.method === 'GET' && pubMatch) {
      const doctorId = decodeURIComponent(pubMatch[1]);
      const token = url.searchParams.get('token') || '';
      const snapshot = getPublicDoctorStatus(doctorId, token);
      if (!snapshot) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      sendJson(res, 200, { ok: true, status: snapshot });
      return;
    }

    // ---- Doctor Dashboard State ----
    const dashMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/dashboard$/);
    if (req.method === 'GET' && dashMatch) {
      const doctorId = decodeURIComponent(dashMatch[1]);
      const dashboard = getDoctorDashboard(doctorId);
      if (!dashboard) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      sendJson(res, 200, { ok: true, dashboard });
      return;
    }

    // ---- Update Shift / Availability ----
    const availMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/availability$/);
    if (req.method === 'POST' && availMatch) {
      const doctorId = decodeURIComponent(availMatch[1]);
      const body = await readJsonBody(req);
      const dashboard = await updateDoctorShift(doctorId, body);
      if (!dashboard) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      broadcastDoctorUpdate(doctorId);
      sendJson(res, 200, { ok: true, dashboard });
      return;
    }

    // ---- OP Queue: Next Token ----
    const nextMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/op\/next$/);
    if (req.method === 'POST' && nextMatch) {
      const doctorId = decodeURIComponent(nextMatch[1]);
      const dashboard = await advanceNextOpToken(doctorId);
      if (!dashboard) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      broadcastDoctorUpdate(doctorId);
      sendJson(res, 200, { ok: true, dashboard });
      return;
    }

    // ---- OP Queue: Add Token ----
    const addOpMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/op\/add$/);
    if (req.method === 'POST' && addOpMatch) {
      const doctorId = decodeURIComponent(addOpMatch[1]);
      const body = await readJsonBody(req);
      const result = await addOpToken(doctorId, {
        isEmergency: Boolean(body.isEmergency),
        patientName: body.patientName || '',
        phone: body.phone || ''
      });
      if (!result) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      broadcastDoctorUpdate(doctorId);
      sendJson(res, 201, { ok: true, ...result });
      return;
    }

    // ---- Patient QR Registration (Hospital Kiosk / Public) ----
    if (req.method === 'POST' && pathname === '/api/qr/register') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const phone = String(body.phone || '').replace(/\D/g, '');
      const doctorId = String(body.doctorId || '').trim();

      if (!name) {
        sendJson(res, 400, { ok: false, error: 'Please enter patient name.' });
        return;
      }
      if (phone.length !== 10) {
        sendJson(res, 400, { ok: false, error: 'Phone number must be 10 digits.' });
        return;
      }
      if (!doctorId) {
        sendJson(res, 400, { ok: false, error: 'Please select a doctor.' });
        return;
      }

      const result = await addOpToken(doctorId, {
        isEmergency: false,
        patientName: name,
        phone
      });
      if (!result) {
        sendJson(res, 404, { ok: false, error: 'Selected doctor not found.' });
        return;
      }
      broadcastDoctorUpdate(doctorId);
      sendJson(res, 201, {
        ok: true,
        token: result.token,
        doctorId,
        status: result.publicStatus
      });
      return;
    }

    // ---- Hospital Desk QR Scan: Mark Patient "Arrived" ----
    const arriveMatch = pathname.match(/^\/api\/pass\/([^/]+)\/([^/]+)\/arrive$/);
    if (req.method === 'POST' && arriveMatch) {
      const doctorId = decodeURIComponent(arriveMatch[1]);
      const tokenCode = decodeURIComponent(arriveMatch[2]);
      const status = await markPassArrived(doctorId, tokenCode);
      if (!status) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      broadcastDoctorUpdate(doctorId);
      sendJson(res, 200, { ok: true, status });
      return;
    }

    // ---- OP Queue: Update Token Status ----
    const opStatusMatch = pathname.match(
      /^\/api\/doctor\/([^/]+)\/op\/([^/]+)\/status$/
    );
    if (req.method === 'POST' && opStatusMatch) {
      const doctorId = decodeURIComponent(opStatusMatch[1]);
      const tokenCode = decodeURIComponent(opStatusMatch[2]);
      const body = await readJsonBody(req);
      const dashboard = await setOpTokenStatus(doctorId, tokenCode, body.status);
      if (!dashboard) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      broadcastDoctorUpdate(doctorId);
      sendJson(res, 200, { ok: true, dashboard });
      return;
    }

    // ---- IP Task Toggle ----
    const ipTaskMatch = pathname.match(
      /^\/api\/doctor\/([^/]+)\/ip\/([^/]+)\/task$/
    );
    if (req.method === 'POST' && ipTaskMatch) {
      const doctorId = decodeURIComponent(ipTaskMatch[1]);
      const ipId = decodeURIComponent(ipTaskMatch[2]);
      const body = await readJsonBody(req);
      const dashboard = await toggleIpTask(doctorId, ipId, body.taskKey);
      if (!dashboard) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      sendJson(res, 200, { ok: true, dashboard });
      return;
    }

    // ---- Emergency Alert: Send (Medical Assistant) ----
    const alertMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/alerts$/);
    if (req.method === 'POST' && alertMatch) {
      const doctorId = decodeURIComponent(alertMatch[1]);
      const body = await readJsonBody(req);
      const result = await addEmergencyAlert(doctorId, body);
      if (!result) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      sendJson(res, 201, { ok: true, ...result });
      return;
    }

    // ---- Emergency Alert: Acknowledge ----
    const ackMatch = pathname.match(
      /^\/api\/doctor\/([^/]+)\/alerts\/([^/]+)\/ack$/
    );
    if (req.method === 'POST' && ackMatch) {
      const doctorId = decodeURIComponent(ackMatch[1]);
      const alertId = decodeURIComponent(ackMatch[2]);
      const dashboard = await acknowledgeAlert(doctorId, alertId);
      if (!dashboard) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      sendJson(res, 200, { ok: true, dashboard });
      return;
    }

    // ---- Shift Handover ----
    const handoverMatch = pathname.match(/^\/api\/doctor\/([^/]+)\/handover$/);
    if (req.method === 'POST' && handoverMatch) {
      const doctorId = decodeURIComponent(handoverMatch[1]);
      const result = await performShiftHandover(doctorId);
      if (!result) {
        sendJson(res, 404, { ok: false, error: 'Doctor not found.' });
        return;
      }
      broadcastDoctorUpdate(doctorId);
      if (result.dashboard.nextDoctor?.id) {
        broadcastDoctorUpdate(result.dashboard.nextDoctor.id);
      }
      sendJson(res, 200, { ok: true, ...result });
      return;
    }

    // ---- Patient Auth ----
    if (req.method === 'POST' && pathname === '/api/patients/register') {
      const body = await readJsonBody(req);
      const error = validatePatientRegistration(body);
      if (error) {
        sendJson(res, 400, { ok: false, error });
        return;
      }
      const user = await createPatient(body);
      sendJson(res, 201, {
        ok: true,
        message: 'Patient registration completed successfully.',
        user,
        stats: getStats()
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/patients/login') {
      const body = await readJsonBody(req);
      const identifier = String(body.identifier || '').trim();
      const password = String(body.password || '');

      if (!identifier || !password) {
        sendJson(res, 400, {
          ok: false,
          error: 'Please enter your email or phone number and password.'
        });
        return;
      }

      const patient = findPatientByEmailOrPhone(identifier);
      if (!patient || !verifyPassword(password, patient.passwordHash)) {
        sendJson(res, 401, {
          ok: false,
          error: 'Invalid email/phone number or password.'
        });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        message: 'Login successful.',
        user: sanitizePatient(patient)
      });
      return;
    }

    // ---- Doctor Auth ----
    if (req.method === 'POST' && pathname === '/api/doctors/register') {
      const body = await readJsonBody(req);
      const error = validateDoctorRegistration(body);
      if (error) {
        sendJson(res, 400, { ok: false, error });
        return;
      }
      const user = await createDoctor(body);
      sendJson(res, 201, {
        ok: true,
        message: 'Doctor registration completed successfully.',
        user,
        stats: getStats()
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/doctors/login') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim();
      const password = String(body.password || '');

      if (!email || !password) {
        sendJson(res, 400, {
          ok: false,
          error: 'Please enter your email and password.'
        });
        return;
      }

      const doctor = findDoctorByEmail(email);
      if (!doctor || !verifyPassword(password, doctor.passwordHash)) {
        sendJson(res, 401, {
          ok: false,
          error: 'Invalid email or password.'
        });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        message: 'Login successful.',
        user: sanitizeDoctor(doctor)
      });
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, {
        ok: false,
        error: `Endpoint not found: ${req.method} ${pathname}. Please restart "npm run server".`
      });
      return;
    }

    serveStatic(req, res, pathname);
  } catch (err) {
    sendJson(res, err.status || 500, {
      ok: false,
      error: err.message || 'Internal server error.'
    });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`VARISAIX Auth Server running on http://localhost:${PORT}`);
});
