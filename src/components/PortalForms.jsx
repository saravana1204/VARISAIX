import { useState } from 'react';
import {
  loginDoctor,
  loginPatient,
  registerDoctor,
  registerPatient
} from '../api/auth.js';

function calculateAgeFromDob(dobStr) {
  if (!dobStr) return '';
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return '';
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? String(age) : '';
}

function PasswordInput({
  id,
  name,
  value,
  onChange,
  placeholder,
  autoComplete,
  required = true
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-wrap">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        className="vx-input"
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

function BackBar({ onBack, title, subtitle }) {
  return (
    <div className="form-header">
      <button type="button" className="btn-back" onClick={onBack}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5" />
          <path d="m11 18-6-6 6-6" />
        </svg>
        Back
      </button>
      <div className="form-title-block">
        <h1 className="form-title">{title}</h1>
        {subtitle && <p className="form-subtitle">{subtitle}</p>}
      </div>
    </div>
  );
}

export function DoctorLoginForm({ onBack, onSwitchRegister, onSuccess }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await loginDoctor(email, password);
      onSuccess(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="form-card">
      <BackBar
        onBack={onBack}
        title="Doctor Login"
        subtitle="Sign in with your registered email and password."
      />

      {error && (
        <div className="form-alert is-error" role="alert">
          {error}
        </div>
      )}

      <form className="vx-form" onSubmit={handleSubmit} noValidate>
        <div className="field-group">
          <label htmlFor="doc-login-email" className="field-label">
            Email Address
          </label>
          <input
            id="doc-login-email"
            type="email"
            className="vx-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="doctor@hospital.com"
            autoComplete="email"
            required
          />
        </div>

        <div className="field-group">
          <label htmlFor="doc-login-password" className="field-label">
            Password
          </label>
          <PasswordInput
            id="doc-login-password"
            name="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            autoComplete="current-password"
          />
        </div>

        <button type="submit" className="btn-submit" disabled={loading}>
          {loading ? 'Signing in...' : 'Login'}
        </button>

        <p className="form-switch">
          New doctor account?{' '}
          <button
            type="button"
            className="link-btn"
            onClick={onSwitchRegister}
          >
            Register here
          </button>
        </p>
      </form>
    </div>
  );
}

export function DoctorRegisterForm({ onBack, onSwitchLogin, onSuccess }) {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    specialization: '',
    password: '',
    confirmPassword: ''
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const update = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const phoneDigits = form.phone.replace(/\D/g, '');
    if (phoneDigits.length !== 10) {
      setError('Phone number must be exactly 10 digits.');
      return;
    }
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await registerDoctor({ ...form, phone: phoneDigits });
      onSuccess(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="form-card is-wide">
      <BackBar
        onBack={onBack}
        title="Doctor Registration"
        subtitle="Create a verified doctor account stored securely in the database."
      />

      {error && (
        <div className="form-alert is-error" role="alert">
          {error}
        </div>
      )}

      <form className="vx-form" onSubmit={handleSubmit} noValidate>
        <div className="form-grid-2">
          <div className="field-group">
            <label htmlFor="doc-reg-name" className="field-label">
              Full Name
            </label>
            <input
              id="doc-reg-name"
              type="text"
              className="vx-input"
              value={form.name}
              onChange={update('name')}
              placeholder="Dr. Full Name"
              autoComplete="name"
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="doc-reg-spec" className="field-label">
              Specialization
            </label>
            <input
              id="doc-reg-spec"
              type="text"
              className="vx-input"
              value={form.specialization}
              onChange={update('specialization')}
              placeholder="e.g., General Medicine"
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="doc-reg-email" className="field-label">
              Email Address
            </label>
            <input
              id="doc-reg-email"
              type="email"
              className="vx-input"
              value={form.email}
              onChange={update('email')}
              placeholder="doctor@hospital.com"
              autoComplete="email"
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="doc-reg-phone" className="field-label">
              Phone Number
            </label>
            <input
              id="doc-reg-phone"
              type="tel"
              inputMode="numeric"
              className="vx-input"
              value={form.phone}
              onChange={update('phone')}
              placeholder="10-digit mobile number"
              autoComplete="tel"
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="doc-reg-pass" className="field-label">
              Create Password
            </label>
            <PasswordInput
              id="doc-reg-pass"
              name="password"
              value={form.password}
              onChange={update('password')}
              placeholder="Minimum 6 characters"
              autoComplete="new-password"
            />
          </div>

          <div className="field-group">
            <label htmlFor="doc-reg-confirm" className="field-label">
              Confirm Password
            </label>
            <PasswordInput
              id="doc-reg-confirm"
              name="confirmPassword"
              value={form.confirmPassword}
              onChange={update('confirmPassword')}
              placeholder="Re-enter password"
              autoComplete="new-password"
            />
          </div>
        </div>

        <button type="submit" className="btn-submit" disabled={loading}>
          {loading ? 'Creating Account...' : 'Create Doctor Account'}
        </button>

        <p className="form-switch">
          Already registered?{' '}
          <button type="button" className="link-btn" onClick={onSwitchLogin}>
            Login here
          </button>
        </p>
      </form>
    </div>
  );
}

export function PatientLoginForm({ onBack, onSwitchRegister, onSuccess }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await loginPatient(identifier, password);
      onSuccess(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="form-card">
      <BackBar
        onBack={onBack}
        title="Patient Login"
        subtitle="Sign in using your registered email address or phone number."
      />

      {error && (
        <div className="form-alert is-error" role="alert">
          {error}
        </div>
      )}

      <form className="vx-form" onSubmit={handleSubmit} noValidate>
        <div className="field-group">
          <label htmlFor="pat-login-id" className="field-label">
            Email or Phone Number
          </label>
          <input
            id="pat-login-id"
            type="text"
            className="vx-input"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="name@example.com or 10-digit phone"
            autoComplete="username"
            required
          />
        </div>

        <div className="field-group">
          <label htmlFor="pat-login-password" className="field-label">
            Password
          </label>
          <PasswordInput
            id="pat-login-password"
            name="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            autoComplete="current-password"
          />
        </div>

        <button type="submit" className="btn-submit" disabled={loading}>
          {loading ? 'Signing in...' : 'Login'}
        </button>

        <p className="form-switch">
          New patient?{' '}
          <button
            type="button"
            className="link-btn"
            onClick={onSwitchRegister}
          >
            Register here
          </button>
        </p>
      </form>
    </div>
  );
}

export function PatientRegisterForm({ onBack, onSwitchLogin, onSuccess }) {
  const [form, setForm] = useState({
    name: '',
    dob: '',
    age: '',
    gender: '',
    disability: '',
    phone: '',
    email: '',
    address: '',
    district: '',
    state: '',
    password: '',
    confirmPassword: ''
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const update = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleDobChange = (e) => {
    const dob = e.target.value;
    const autoAge = calculateAgeFromDob(dob);
    setForm((prev) => ({ ...prev, dob, age: autoAge }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const phoneDigits = form.phone.replace(/\D/g, '');
    if (!form.name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!form.dob) {
      setError('Please select your date of birth.');
      return;
    }
    const ageNum = Number(form.age);
    if (!form.age || !Number.isFinite(ageNum) || ageNum < 0 || ageNum > 130) {
      setError('Please enter a valid age.');
      return;
    }
    if (!form.gender) {
      setError('Please select your gender (Male or Female).');
      return;
    }
    if (!form.disability) {
      setError('Please select disability status (Yes or No).');
      return;
    }
    if (phoneDigits.length !== 10) {
      setError('Phone number must be exactly 10 digits.');
      return;
    }
    if (!form.address.trim() || !form.district.trim() || !form.state.trim()) {
      setError('Please complete your address, district, and state.');
      return;
    }
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await registerPatient({
        ...form,
        phone: phoneDigits,
        age: ageNum
      });
      onSuccess(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="form-card is-wide">
      <BackBar
        onBack={onBack}
        title="Patient Registration"
        subtitle="Fill in your details below to create your VARISAIX patient account."
      />

      {error && (
        <div className="form-alert is-error" role="alert">
          {error}
        </div>
      )}

      <form className="vx-form" onSubmit={handleSubmit} noValidate>
        {/* Section 1: Personal Details */}
        <p className="form-section-label">Personal Details</p>

        <div className="field-group">
          <label htmlFor="pat-name" className="field-label">
            Full Name
          </label>
          <input
            id="pat-name"
            type="text"
            className="vx-input"
            value={form.name}
            onChange={update('name')}
            placeholder="Enter your full name"
            autoComplete="name"
            required
          />
        </div>

        <div className="form-grid-2">
          <div className="field-group">
            <label htmlFor="pat-dob" className="field-label">
              Date of Birth
            </label>
            <input
              id="pat-dob"
              type="date"
              className="vx-input"
              value={form.dob}
              onChange={handleDobChange}
              max={new Date().toISOString().split('T')[0]}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="pat-age" className="field-label">
              Age (auto-calculated from DOB)
            </label>
            <input
              id="pat-age"
              type="number"
              min="0"
              max="130"
              className="vx-input"
              value={form.age}
              onChange={update('age')}
              placeholder="Age in years"
              required
            />
          </div>

          <div className="field-group">
            <span className="field-label">Gender</span>
            <div className="choice-row" role="radiogroup" aria-label="Gender">
              {['Male', 'Female'].map((option) => (
                <label
                  key={option}
                  className={`choice-pill ${
                    form.gender === option ? 'is-selected' : ''
                  }`}
                >
                  <input
                    type="radio"
                    name="gender"
                    value={option}
                    checked={form.gender === option}
                    onChange={update('gender')}
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Disability Status</span>
            <div
              className="choice-row"
              role="radiogroup"
              aria-label="Disability status"
            >
              {['Yes', 'No'].map((option) => (
                <label
                  key={option}
                  className={`choice-pill ${
                    form.disability === option ? 'is-selected' : ''
                  }`}
                >
                  <input
                    type="radio"
                    name="disability"
                    value={option}
                    checked={form.disability === option}
                    onChange={update('disability')}
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Section 2: Address Details */}
        <p className="form-section-label">Address</p>

        <div className="field-group">
          <label htmlFor="pat-address" className="field-label">
            Residential Address
          </label>
          <textarea
            id="pat-address"
            className="vx-input vx-textarea"
            rows="2"
            value={form.address}
            onChange={update('address')}
            placeholder="House no., street name, area"
            autoComplete="street-address"
            required
          />
        </div>

        <div className="form-grid-2">
          <div className="field-group">
            <label htmlFor="pat-district" className="field-label">
              District
            </label>
            <input
              id="pat-district"
              type="text"
              className="vx-input"
              value={form.district}
              onChange={update('district')}
              placeholder="Enter district"
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="pat-state" className="field-label">
              State
            </label>
            <input
              id="pat-state"
              type="text"
              className="vx-input"
              value={form.state}
              onChange={update('state')}
              placeholder="Enter state"
              autoComplete="address-level1"
              required
            />
          </div>
        </div>

        {/* Section 3: Contact & Account Credentials */}
        <p className="form-section-label">Contact &amp; Account Security</p>

        <div className="form-grid-2">
          <div className="field-group">
            <label htmlFor="pat-phone" className="field-label">
              Phone Number
            </label>
            <input
              id="pat-phone"
              type="tel"
              inputMode="numeric"
              className="vx-input"
              value={form.phone}
              onChange={update('phone')}
              placeholder="10-digit mobile number"
              autoComplete="tel"
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="pat-email" className="field-label">
              Email Address
            </label>
            <input
              id="pat-email"
              type="email"
              className="vx-input"
              value={form.email}
              onChange={update('email')}
              placeholder="name@example.com"
              autoComplete="email"
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="pat-pass" className="field-label">
              Create Password
            </label>
            <PasswordInput
              id="pat-pass"
              name="password"
              value={form.password}
              onChange={update('password')}
              placeholder="Minimum 6 characters"
              autoComplete="new-password"
            />
          </div>

          <div className="field-group">
            <label htmlFor="pat-confirm" className="field-label">
              Confirm Password
            </label>
            <PasswordInput
              id="pat-confirm"
              name="confirmPassword"
              value={form.confirmPassword}
              onChange={update('confirmPassword')}
              placeholder="Re-enter password"
              autoComplete="new-password"
            />
          </div>
        </div>

        <button type="submit" className="btn-submit" disabled={loading}>
          {loading ? 'Registering...' : 'Register Patient'}
        </button>

        <p className="form-switch">
          Already registered?{' '}
          <button type="button" className="link-btn" onClick={onSwitchLogin}>
            Login here
          </button>
        </p>
      </form>
    </div>
  );
}

export function LoggedInView({ user, onLogout }) {
  const isDoctor = user.role === 'doctor';
  return (
    <div className="form-card confirmation-card">
      <div className="confirm-badge" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </div>

      <span className="role-tag">
        {isDoctor ? 'Doctor Portal' : 'Patient Portal'}
      </span>

      <h1 className="form-title">Welcome, {user.name}</h1>
      <p className="form-subtitle">
        You are signed in to VARISAIX.
      </p>

      <div className="confirm-details">
        <div className="detail-row">
          <span className="detail-key">Account ID</span>
          <span className="detail-val">{user.id}</span>
        </div>
        <div className="detail-row">
          <span className="detail-key">Email</span>
          <span className="detail-val">{user.email}</span>
        </div>
        <div className="detail-row">
          <span className="detail-key">Phone</span>
          <span className="detail-val">{user.phone}</span>
        </div>
        {isDoctor && user.specialization && (
          <div className="detail-row">
            <span className="detail-key">Specialization</span>
            <span className="detail-val">{user.specialization}</span>
          </div>
        )}
      </div>

      <button type="button" className="btn-submit is-outline" onClick={onLogout}>
        Logout
      </button>
    </div>
  );
}
