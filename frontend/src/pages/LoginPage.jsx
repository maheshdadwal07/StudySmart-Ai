import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldAlert, CheckCircle2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../api/client';
import AuthLayout from '../components/forms/AuthLayout';
import '../styles/landing.css';
import '../styles/auth.css';

/* ── tiny inline SVG helpers (Lucide-style, no extra import cost) ── */
function IconMail() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="M2 7l10 7 10-7" />
    </svg>
  );
}
function IconLock() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0110 0v4" />
    </svg>
  );
}
function IconEye({ open }) {
  return open ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

/* ── Validation helpers ── */
function isValidEmail(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

/* ============================================================
   LOGIN PAGE  —  one logical feature = one component
   ============================================================ */
export default function LoginPage() {
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [bannedModal, setBannedModal] = useState(null);
  const [unbanStatus, setUnbanStatus] = useState('idle'); // idle | submitting | submitted | error
  const [unbanFeedback, setUnbanFeedback] = useState('');
  const { login } = useAuth();

  /* ── Validation ── */
  function validate() {
    const errs = {};
    if (!email.trim()) errs.email = 'Email is required.';
    else if (!isValidEmail(email)) errs.email = 'Enter a valid email address.';
    if (!password) errs.password = 'Password is required.';
    return errs;
  }

  /* ── Submit ── */
  async function handleSubmit(e) {
    e.preventDefault();
    setApiError('');
    const errs = validate();
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({});
    setLoading(true);

    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      if (err.code === 'ACCOUNT_BANNED') {
        setBannedModal({
          message:
            err.message ||
            'Your account has been temporarily suspended due to security reasons. Please contact the administrator to request access restoration.',
          unbanToken: err.unbanToken || '',
        });
        setUnbanStatus('idle');
        setUnbanFeedback('');
      } else if (err.message === 'UNVERIFIED_EMAIL') {
        setApiError('Your email address has not been verified yet.');
      } else {
        setApiError(err.message || 'Invalid email or password. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestUnban() {
    if (!bannedModal?.unbanToken || unbanStatus === 'submitting' || unbanStatus === 'submitted') {
      return;
    }
    setUnbanStatus('submitting');
    setUnbanFeedback('');

    try {
      const res = await apiFetch('/api/unban-requests', {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bannedModal.unbanToken}`,
        },
      });
      const data = await res.json();
      if (res.ok) {
        setUnbanStatus('submitted');
        setUnbanFeedback(
          data.detail ||
            'Your unban request has been successfully submitted. Please wait for administrator approval.'
        );
      } else {
        setUnbanStatus('error');
        setUnbanFeedback(
          typeof data.detail === 'string'
            ? data.detail
            : data.detail?.message || 'Unable to submit unban request. Please try again later.'
        );
      }
    } catch {
      setUnbanStatus('error');
      setUnbanFeedback('Unable to submit unban request. Please try again later.');
    }
  }

  /* ── Render ── */
  return (
    <AuthLayout>
      {/* Header */}
      <div className="auth-head">
        <h1>Welcome back</h1>
        <p>
          Don't have an account?{' '}
          <Link to="/signup">Create one free</Link>
        </p>
      </div>

      {/* Global API error */}
      {apiError && (
        <div
          style={{
            marginBottom: 18,
            padding: '11px 14px',
            background: 'rgba(239,68,68,0.08)',
            border: '1px solid rgba(239,68,68,0.22)',
            borderRadius: 12,
            fontSize: 13.5,
            color: '#EF4444',
            fontWeight: 500,
          }}
          role="alert"
        >
          {apiError}
          {apiError === 'Your email address has not been verified yet.' && (
            <div style={{ marginTop: 8 }}>
              <Link to={`/verify-email?email=${encodeURIComponent(email)}`} style={{ color: '#EF4444', textDecoration: 'underline', fontWeight: 600 }}>
                Click here to verify your email
              </Link>
            </div>
          )}
        </div>
      )}

      <form
        id="login-form"
        className="auth-form"
        onSubmit={handleSubmit}
        noValidate
      >
        {/* Email */}
        <div className="form-group">
          <label htmlFor="login-email" className="form-label">
            Email address
          </label>
          <div className="input-wrap">
            <span className="input-icon"><IconMail /></span>
            <input
              id="login-email"
              type="email"
              className={`auth-input${errors.email ? ' error' : ''}`}
              placeholder="you@example.com"
              autoComplete="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setErrors((p) => ({ ...p, email: '' })); }}
            />
          </div>
          {errors.email && <p className="form-error">{errors.email}</p>}
        </div>

        {/* Password */}
        <div className="form-group">
          <label htmlFor="login-password" className="form-label">
            Password
            <Link to="/forgot-password" className="form-label-link">
              Forgot password?
            </Link>
          </label>
          <div className="input-wrap">
            <span className="input-icon"><IconLock /></span>
            <input
              id="login-password"
              type={showPw ? 'text' : 'password'}
              className={`auth-input has-suffix${errors.password ? ' error' : ''}`}
              placeholder="Enter your password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setErrors((p) => ({ ...p, password: '' })); }}
            />
            <button
              type="button"
              className="input-suffix"
              aria-label={showPw ? 'Hide password' : 'Show password'}
              onClick={() => setShowPw((v) => !v)}
            >
              <IconEye open={showPw} />
            </button>
          </div>
          {errors.password && <p className="form-error">{errors.password}</p>}
        </div>

        {/* Submit */}
        <button
          id="login-submit"
          type="submit"
          className="auth-submit"
          disabled={loading}
        >
          {loading ? <span className="auth-spinner" /> : null}
          {loading ? 'Signing in…' : 'Sign in'}
        </button>

      </form>

      {/* Bottom switch */}
      <div className="auth-switch">
        New to StudySmart AI?
        <Link to="/signup">Create a free account →</Link>
      </div>

      {/* Banned User Suspension Popup */}
      {bannedModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '16px',
          }}
          onClick={() => setBannedModal(null)}
        >
          <div
            style={{
              backgroundColor: 'var(--card)',
              border: '1px solid var(--border)',
              borderRadius: '16px',
              padding: '24px',
              width: '100%',
              maxWidth: '440px',
              boxShadow: 'var(--shadow-lg)',
              position: 'relative',
            }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="banned-modal-title"
          >
            <button
              type="button"
              onClick={() => setBannedModal(null)}
              aria-label="Close"
              style={{
                position: 'absolute',
                top: 16,
                right: 16,
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: 4,
              }}
            >
              <X size={18} />
            </button>

            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, marginBottom: 16 }}>
              <div
                style={{
                  backgroundColor: 'var(--error-bg)',
                  color: 'var(--error-text)',
                  border: '1px solid var(--error-border)',
                  borderRadius: '50%',
                  padding: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <ShieldAlert size={22} />
              </div>
              <div>
                <h3
                  id="banned-modal-title"
                  style={{
                    margin: '0 0 8px 0',
                    fontSize: '18px',
                    fontWeight: 700,
                    color: 'var(--text)',
                  }}
                >
                  Account Suspended
                </h3>
                <p
                  style={{
                    margin: 0,
                    fontSize: '14px',
                    color: 'var(--text-muted)',
                    lineHeight: '1.55',
                  }}
                >
                  {bannedModal.message}
                </p>
              </div>
            </div>

            {unbanFeedback && (
              <div
                style={{
                  marginBottom: 16,
                  padding: '11px 14px',
                  borderRadius: 12,
                  fontSize: 13.5,
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  backgroundColor:
                    unbanStatus === 'submitted' ? 'var(--success-bg)' : 'var(--warning-bg)',
                  border: `1px solid ${
                    unbanStatus === 'submitted' ? 'var(--success-border)' : 'var(--warning-border)'
                  }`,
                  color:
                    unbanStatus === 'submitted' ? 'var(--success-text)' : 'var(--warning-text)',
                }}
                role="status"
              >
                {unbanStatus === 'submitted' && (
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                )}
                <span>{unbanFeedback}</span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                id="request-unban-btn"
                className="auth-submit"
                onClick={handleRequestUnban}
                disabled={unbanStatus === 'submitting' || unbanStatus === 'submitted'}
                style={{ marginTop: 0 }}
              >
                {unbanStatus === 'submitting' ? <span className="auth-spinner" /> : null}
                {unbanStatus === 'submitting'
                  ? 'Submitting Request…'
                  : unbanStatus === 'submitted'
                    ? 'Request Submitted'
                    : 'Request Unban'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setBannedModal(null)}
                style={{ width: '100%' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
