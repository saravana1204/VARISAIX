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

export function qrRegisterPatient({ name, phone, department, doctorId }) {
  return requestJson('/qr/register', {
    method: 'POST',
    body: JSON.stringify({ name, phone, department, doctorId })
  });
}

export function markPassArrived(doctorId, token) {
  return requestJson(
    `/pass/${encodeURIComponent(doctorId)}/${encodeURIComponent(token)}/arrive`,
    { method: 'POST' }
  );
}
