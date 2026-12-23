const API_BASE = '/api';

async function postJson(endpoint, body) {
  let response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error(
      'Unable to reach the VARISAIX database server. Start it with "npm run server".'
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

export function registerPatient(payload) {
  return postJson('/patients/register', payload);
}

export function loginPatient(identifier, password) {
  return postJson('/patients/login', { identifier, password });
}

export function registerDoctor(payload) {
  return postJson('/doctors/register', payload);
}

export function loginDoctor(email, password) {
  return postJson('/doctors/login', { email, password });
}
