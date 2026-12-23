const API_BASE = '/api';

async function requestJson(endpoint, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options
    });
  } catch {
    throw new Error(
      'Unable to reach the VARISAIX server. Start it with "npm run server".'
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Unexpected response from server.');
  }

  if (!response.ok || !data.ok) {
    throw new Error(data.error || 'Request failed. Please try again.');
  }

  return data;
}

export function fetchPublicDoctors() {
  return requestJson('/doctors');
}

export function fetchPublicDoctorStatus(doctorId, token = '') {
  const qs = token ? `?token=${encodeURIComponent(token)}` : '';
  return requestJson(`/public/doctor/${encodeURIComponent(doctorId)}${qs}`);
}

export function fetchDoctorDashboard(doctorId) {
  return requestJson(`/doctor/${encodeURIComponent(doctorId)}/dashboard`);
}

export function updateDoctorShift(doctorId, patch) {
  return requestJson(`/doctor/${encodeURIComponent(doctorId)}/availability`, {
    method: 'POST',
    body: JSON.stringify(patch)
  });
}

export function callNextOpToken(doctorId) {
  return requestJson(`/doctor/${encodeURIComponent(doctorId)}/op/next`, {
    method: 'POST'
  });
}

export function createOpToken(doctorId, isEmergency = false) {
  return requestJson(`/doctor/${encodeURIComponent(doctorId)}/op/add`, {
    method: 'POST',
    body: JSON.stringify({ isEmergency })
  });
}

export function updateOpTokenStatus(doctorId, tokenCode, status) {
  return requestJson(
    `/doctor/${encodeURIComponent(doctorId)}/op/${encodeURIComponent(tokenCode)}/status`,
    {
      method: 'POST',
      body: JSON.stringify({ status })
    }
  );
}

export function toggleIpPatientTask(doctorId, ipId, taskKey) {
  return requestJson(
    `/doctor/${encodeURIComponent(doctorId)}/ip/${encodeURIComponent(ipId)}/task`,
    {
      method: 'POST',
      body: JSON.stringify({ taskKey })
    }
  );
}

export function sendEmergencyAlert(doctorId, payload) {
  return requestJson(`/doctor/${encodeURIComponent(doctorId)}/alerts`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function ackEmergencyAlert(doctorId, alertId) {
  return requestJson(
    `/doctor/${encodeURIComponent(doctorId)}/alerts/${encodeURIComponent(alertId)}/ack`,
    {
      method: 'POST'
    }
  );
}

export function triggerShiftHandover(doctorId) {
  return requestJson(`/doctor/${encodeURIComponent(doctorId)}/handover`, {
    method: 'POST'
  });
}
