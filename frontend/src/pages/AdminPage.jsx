import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserCheck,
  ShieldAlert,
  Clock,
  Shield,
  LogOut,
  Search,
  Ban,
  CheckCircle2,
  XCircle,
  Trash2,
  Menu,
  Loader,
  Inbox,
  Mail,
  Lock,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../api/client';
import AuthLayout from '../components/forms/AuthLayout';
import Button from '../components/common/Button';
import ConfirmModal from '../components/common/ConfirmModal';
import '../styles/landing.css';
import '../styles/auth.css';
import '../styles/dashboard.css';
import '../styles/settings.css';

function formatDate(dateString) {
  if (!dateString) return '—';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function StatusPill({ status }) {
  const stylesMap = {
    Active: {
      background: 'var(--success-bg)',
      color: 'var(--success-text)',
      borderColor: 'var(--success-border)',
    },
    Approved: {
      background: 'var(--success-bg)',
      color: 'var(--success-text)',
      borderColor: 'var(--success-border)',
    },
    Banned: {
      background: 'var(--error-bg)',
      color: 'var(--error-text)',
      borderColor: 'var(--error-border)',
    },
    Rejected: {
      background: 'var(--error-bg)',
      color: 'var(--error-text)',
      borderColor: 'var(--error-border)',
    },
    Pending: {
      background: 'var(--warning-bg)',
      color: 'var(--warning-text)',
      borderColor: 'var(--warning-border)',
    },
  };

  const s = stylesMap[status] || {
    background: 'var(--surface-hover)',
    color: 'var(--text-muted)',
    borderColor: 'var(--border)',
  };

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 12,
        fontWeight: 600,
        padding: '4px 10px',
        borderRadius: 999,
        border: `1px solid ${s.borderColor}`,
        backgroundColor: s.background,
        color: s.color,
        whiteSpace: 'nowrap',
      }}
    >
      {status}
    </span>
  );
}

function AdminLoginView({ currentUser, onAdminLoginSuccess }) {
  const { adminLogin, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both email and password.');
      return;
    }

    setLoading(true);
    try {
      const userData = await adminLogin(email, password);
      if (userData && onAdminLoginSuccess) {
        onAdminLoginSuccess();
      }
    } catch (err) {
      setError(err.message || 'Invalid administrator credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className="auth-head">
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 700,
            color: 'var(--primary)',
            background: 'rgba(79, 70, 229, 0.08)',
            border: '1px solid rgba(79, 70, 229, 0.18)',
            padding: '4px 10px',
            borderRadius: 999,
            marginBottom: 12,
          }}
        >
          <Shield size={13} />
          Administrator Access
        </div>
        <h1>Admin Portal</h1>
        <p>Sign in with your administrator credentials to manage StudySmart AI.</p>
      </div>

      {currentUser && currentUser.role !== 'admin' && (
        <div
          style={{
            marginBottom: 18,
            padding: '12px 14px',
            background: 'var(--warning-bg)',
            border: '1px solid var(--warning-border)',
            borderRadius: 12,
            fontSize: 13,
            color: 'var(--warning-text)',
            fontWeight: 500,
          }}
          role="alert"
        >
          <div>
            Signed in as <strong>{currentUser.email}</strong> (standard user). Administrator privileges are required.
          </div>
          <div style={{ marginTop: 8, display: 'flex', gap: 12, alignItems: 'center' }}>
            <Link
              to="/dashboard"
              style={{ color: 'var(--warning-text)', textDecoration: 'underline', fontWeight: 600 }}
            >
              Return to Dashboard
            </Link>
            <button
              type="button"
              onClick={() => logout()}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: 'var(--warning-text)',
                textDecoration: 'underline',
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'inherit',
                fontSize: 'inherit',
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          style={{
            marginBottom: 18,
            padding: '11px 14px',
            background: 'var(--error-bg)',
            border: '1px solid var(--error-border)',
            borderRadius: 12,
            fontSize: 13.5,
            color: 'var(--error-text)',
            fontWeight: 500,
          }}
          role="alert"
        >
          {error}
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="admin-email" className="form-label">
            Admin Email
          </label>
          <div className="input-wrap">
            <span className="input-icon">
              <Mail size={16} strokeWidth={1.8} />
            </span>
            <input
              id="admin-email"
              type="email"
              className="auth-input"
              placeholder="Enter admin email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="admin-password" className="form-label">
            Password
          </label>
          <div className="input-wrap">
            <span className="input-icon">
              <Lock size={16} strokeWidth={1.8} />
            </span>
            <input
              id="admin-password"
              type={showPw ? 'text' : 'password'}
              className="auth-input has-suffix"
              placeholder="Enter admin password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="input-suffix"
              aria-label={showPw ? 'Hide password' : 'Show password'}
              onClick={() => setShowPw((v) => !v)}
            >
              {showPw ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
          </div>
        </div>

        <button
          id="admin-login-submit"
          type="submit"
          className="auth-submit"
          disabled={loading}
        >
          {loading ? <span className="auth-spinner" /> : null}
          {loading ? 'Signing in…' : 'Sign in to Admin Dashboard'}
        </button>
      </form>

      <div className="auth-switch">
        Looking for the student portal?
        <Link to="/login">Go to user login →</Link>
      </div>
    </AuthLayout>
  );
}

export default function AdminPage() {
  const { user, loading: authLoading, logout } = useAuth();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('users'); // 'users' | 'requests'

  const [stats, setStats] = useState({
    total_users: 0,
    active_users: 0,
    banned_users: 0,
    pending_unban_requests: 0,
  });
  const [users, setUsers] = useState([]);
  const [unbanRequests, setUnbanRequests] = useState([]);
  const [loadingData, setLoadingData] = useState(false);

  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('all'); // all | active | banned
  const [requestStatusFilter, setRequestStatusFilter] = useState('all'); // all | Pending | Approved | Rejected

  const [notification, setNotification] = useState(null); // { type: 'success' | 'error', text: string }
  const [busyActionId, setBusyActionId] = useState(null);

  const [deleteModal, setDeleteModal] = useState({
    isOpen: false,
    user: null,
    isDeleting: false,
  });

  const showToast = (text, type = 'success') => {
    setNotification({ text, type });
    setTimeout(() => {
      setNotification((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const fetchAdminData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [statsRes, usersRes, reqsRes] = await Promise.all([
        apiFetch('/api/admin/stats'),
        apiFetch('/api/admin/users'),
        apiFetch('/api/admin/unban-requests'),
      ]);

      if (statsRes.ok) {
        setStats(await statsRes.json());
      }
      if (usersRes.ok) {
        const data = await usersRes.json();
        setUsers(data.items || []);
      }
      if (reqsRes.ok) {
        const data = await reqsRes.json();
        setUnbanRequests(data.items || []);
      }
    } catch (err) {
      console.error('Failed to load admin data:', err);
      showToast('Failed to load admin dashboard data.', 'error');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.role === 'admin') {
      fetchAdminData();
    }
  }, [user, fetchAdminData]);

  const handleBanUser = async (targetUser) => {
    setBusyActionId(targetUser.id);
    try {
      const res = await apiFetch(`/api/admin/users/${targetUser.id}/ban`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`${targetUser.name || targetUser.email} has been banned.`);
        await fetchAdminData();
      } else {
        showToast(data.detail || 'Failed to ban user.', 'error');
      }
    } catch {
      showToast('Failed to ban user.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleUnbanUser = async (targetUser) => {
    setBusyActionId(targetUser.id);
    try {
      const res = await apiFetch(`/api/admin/users/${targetUser.id}/unban`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`${targetUser.name || targetUser.email} has been unbanned.`);
        await fetchAdminData();
      } else {
        showToast(data.detail || 'Failed to unban user.', 'error');
      }
    } catch {
      showToast('Failed to unban user.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleConfirmDelete = async () => {
    const targetUser = deleteModal.user;
    if (!targetUser) return;
    setDeleteModal((prev) => ({ ...prev, isDeleting: true }));
    try {
      const res = await apiFetch(`/api/admin/users/${targetUser.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`User ${targetUser.email} was permanently deleted.`);
        setDeleteModal({ isOpen: false, user: null, isDeleting: false });
        await fetchAdminData();
      } else {
        showToast(data.detail || 'Failed to delete user.', 'error');
        setDeleteModal((prev) => ({ ...prev, isDeleting: false }));
      }
    } catch {
      showToast('Failed to delete user.', 'error');
      setDeleteModal((prev) => ({ ...prev, isDeleting: false }));
    }
  };

  const handleApproveRequest = async (reqItem) => {
    setBusyActionId(reqItem.id);
    try {
      const res = await apiFetch(`/api/admin/unban-requests/${reqItem.id}/approve`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Approved unban request for ${reqItem.user_email}.`);
        await fetchAdminData();
      } else {
        showToast(data.detail || 'Failed to approve unban request.', 'error');
      }
    } catch {
      showToast('Failed to approve unban request.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRejectRequest = async (reqItem) => {
    setBusyActionId(reqItem.id);
    try {
      const res = await apiFetch(`/api/admin/unban-requests/${reqItem.id}/reject`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Rejected unban request for ${reqItem.user_email}.`);
        await fetchAdminData();
      } else {
        showToast(data.detail || 'Failed to reject unban request.', 'error');
      }
    } catch {
      showToast('Failed to reject unban request.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  if (authLoading) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Loading...</div>;
  }

  if (!user || user.role !== 'admin') {
    return <AdminLoginView currentUser={user} onAdminLoginSuccess={fetchAdminData} />;
  }

  const filteredUsers = users.filter((u) => {
    if (userStatusFilter === 'active' && u.is_banned) return false;
    if (userStatusFilter === 'banned' && !u.is_banned) return false;
    if (userSearch.trim()) {
      const q = userSearch.trim().toLowerCase();
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredRequests = unbanRequests.filter((r) => {
    if (requestStatusFilter !== 'all' && r.status !== requestStatusFilter) return false;
    return true;
  });

  const statCards = [
    {
      title: 'Total Registered Users',
      value: stats.total_users,
      icon: Users,
      iconBg: 'rgba(79,70,229,0.09)',
      iconColor: '#4F46E5',
    },
    {
      title: 'Active Users',
      value: stats.active_users,
      icon: UserCheck,
      iconBg: 'rgba(34,197,94,0.09)',
      iconColor: '#22C55E',
    },
    {
      title: 'Banned Users',
      value: stats.banned_users,
      icon: ShieldAlert,
      iconBg: 'rgba(239,68,68,0.09)',
      iconColor: '#EF4444',
    },
    {
      title: 'Pending Unban Requests',
      value: stats.pending_unban_requests,
      icon: Clock,
      iconBg: 'rgba(245,158,11,0.1)',
      iconColor: '#F59E0B',
    },
  ];

  return (
    <div className="app">
      {/* Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`} id="admin-sidebar">
        <div className="sidebar-brand">
          <div className="logo-mark">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
              <path
                d="M4 4h11l5 5v11a1 1 0 01-1 1H4a1 1 0 01-1-1V5a1 1 0 011-1z"
                stroke="#fff"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path
                d="M9 12h6M9 16h6M9 8h2"
                stroke="#fff"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <span>StudySmart AI</span>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Admin Panel</div>
          <button
            type="button"
            className={`nav-item ${activeTab === 'users' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('users');
              setSidebarOpen(false);
            }}
            style={{
              background: activeTab === 'users' ? undefined : 'none',
              border: 'none',
              width: '100%',
              textAlign: 'left',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            <Users size={18} strokeWidth={1.7} />
            User Management
            {stats.total_users > 0 && (
              <span className="badge-count">{stats.total_users}</span>
            )}
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'requests' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('requests');
              setSidebarOpen(false);
            }}
            style={{
              background: activeTab === 'requests' ? undefined : 'none',
              border: 'none',
              width: '100%',
              textAlign: 'left',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            <Inbox size={18} strokeWidth={1.7} />
            Unban Requests
            {stats.pending_unban_requests > 0 && (
              <span className="badge-count">{stats.pending_unban_requests}</span>
            )}
          </button>
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            onClick={() => logout()}
            className="nav-item"
            style={{
              background: 'none',
              border: 'none',
              width: '100%',
              textAlign: 'left',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: 'inherit',
              color: 'inherit',
            }}
          >
            <LogOut size={18} strokeWidth={1.7} />
            Logout
          </button>
          <div className="sidebar-user">
            <div className="avatar">
              {user?.name?.substring(0, 2).toUpperCase() || 'AD'}
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="name" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.name || 'Administrator'}
              </div>
              <div className="plan">Administrator</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      <div
        className={`overlay ${sidebarOpen ? 'show' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <div className="main">
        {/* Mobile topbar */}
        <div className="mobile-topbar">
          <button
            className="icon-btn"
            aria-label="Open menu"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={18} stroke="currentColor" strokeWidth={1.8} />
          </button>
          <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text)' }}>
            Admin Dashboard
          </div>
          <Button
            variant="secondary"
            onClick={() => logout()}
            style={{ marginLeft: 'auto', padding: '7px 12px', fontSize: 13 }}
          >
            <LogOut size={14} /> Logout
          </Button>
        </div>

        {/* Desktop topnav */}
        <div className="topnav">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                fontWeight: 700,
                color: 'var(--primary)',
                background: 'rgba(79,70,229,0.08)',
                border: '1px solid rgba(79,70,229,0.18)',
                padding: '5px 12px',
                borderRadius: 999,
              }}
            >
              <Shield size={13} />
              Admin Console
            </span>
          </div>

          <div className="topnav-right">
            <Button
              variant="secondary"
              onClick={fetchAdminData}
              disabled={loadingData}
              style={{ padding: '8px 14px', fontSize: 13 }}
            >
              <RefreshCw size={14} className={loadingData ? 'spinning' : ''} />
              Refresh
            </Button>
            <Button
              id="admin-logout-btn"
              variant="secondary"
              onClick={() => logout()}
              style={{ padding: '8px 14px', fontSize: 13 }}
            >
              <LogOut size={14} />
              Logout
            </Button>
          </div>
        </div>

        <div className="content">
          {/* Page Head */}
          <div className="page-head">
            <div>
              <h1>Admin Dashboard</h1>
              <p>Manage registered users, account access, and unban requests.</p>
            </div>
          </div>

          {/* Notification banner */}
          {notification && (
            <div
              role="status"
              style={{
                marginBottom: 20,
                padding: '12px 16px',
                borderRadius: 12,
                fontSize: 13.5,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                backgroundColor:
                  notification.type === 'error' ? 'var(--error-bg)' : 'var(--success-bg)',
                border: `1px solid ${
                  notification.type === 'error'
                    ? 'var(--error-border)'
                    : 'var(--success-border)'
                }`,
                color:
                  notification.type === 'error'
                    ? 'var(--error-text)'
                    : 'var(--success-text)',
              }}
            >
              {notification.type === 'error' ? (
                <XCircle size={16} />
              ) : (
                <CheckCircle2 size={16} />
              )}
              <span>{notification.text}</span>
            </div>
          )}

          {/* Statistics Grid */}
          <div className="stat-grid">
            {statCards.map((card) => {
              const Icon = card.icon;
              return (
                <div className="stat-card" key={card.title}>
                  <div className="stat-top">
                    <div className="stat-icon" style={{ background: card.iconBg }}>
                      <Icon size={18} color={card.iconColor} strokeWidth={1.7} />
                    </div>
                  </div>
                  <div className="stat-num">{loadingData ? '—' : card.value}</div>
                  <div className="stat-label">{card.title}</div>
                </div>
              );
            })}
          </div>

          {/* Main Panel with Tabs */}
          <div className="panel" style={{ marginBottom: 0 }}>
            <div className="settings-tabs">
              <button
                type="button"
                id="admin-tab-users"
                className={`settings-tab ${activeTab === 'users' ? 'active' : ''}`}
                onClick={() => setActiveTab('users')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
              >
                <Users size={15} />
                User Management
              </button>
              <button
                type="button"
                id="admin-tab-requests"
                className={`settings-tab ${activeTab === 'requests' ? 'active' : ''}`}
                onClick={() => setActiveTab('requests')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
              >
                <Inbox size={15} />
                Unban Requests
                {stats.pending_unban_requests > 0 && (
                  <span
                    style={{
                      background: 'var(--primary)',
                      color: '#fff',
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '1px 7px',
                      borderRadius: 999,
                    }}
                  >
                    {stats.pending_unban_requests}
                  </span>
                )}
              </button>
            </div>

            {activeTab === 'users' && (
              <div>
                {/* Filter & Search Row */}
                <div
                  style={{
                    display: 'flex',
                    gap: 16,
                    marginBottom: 20,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', gap: 8 }}>
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'active', label: 'Active' },
                      { id: 'banned', label: 'Banned' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setUserStatusFilter(f.id)}
                        style={{
                          padding: '6px 16px',
                          borderRadius: '20px',
                          fontSize: '13.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          border: 'none',
                          fontFamily: 'inherit',
                          backgroundColor:
                            userStatusFilter === f.id
                              ? 'var(--text)'
                              : 'var(--surface-hover)',
                          color:
                            userStatusFilter === f.id
                              ? 'var(--card)'
                              : 'var(--text-muted)',
                          transition: 'all 0.2s',
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div
                    className="input-wrap"
                    style={{ width: '100%', maxWidth: 300, margin: 0 }}
                  >
                    <span className="input-icon">
                      <Search size={16} />
                    </span>
                    <input
                      type="text"
                      className="auth-input"
                      placeholder="Search by name or email..."
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      style={{ height: 40 }}
                    />
                  </div>
                </div>

                {loadingData && users.length === 0 ? (
                  <div style={{ padding: '60px 20px', textAlign: 'center' }}>
                    <Loader
                      size={28}
                      className="spinning"
                      style={{ margin: '0 auto 12px', color: 'var(--primary)' }}
                    />
                    <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
                      Loading registered users...
                    </p>
                  </div>
                ) : filteredUsers.length === 0 ? (
                  <div
                    style={{
                      padding: '60px 20px',
                      textAlign: 'center',
                      backgroundColor: 'var(--surface-muted)',
                      borderRadius: 12,
                      border: '1px dashed var(--border)',
                    }}
                  >
                    <Users
                      size={40}
                      color="var(--text-muted)"
                      style={{ margin: '0 auto 12px' }}
                    />
                    <h3
                      style={{
                        fontSize: 16,
                        color: 'var(--text)',
                        marginBottom: 6,
                      }}
                    >
                      {userSearch || userStatusFilter !== 'all'
                        ? 'No matching users found'
                        : 'No registered users yet'}
                    </h3>
                    <p style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                      {userSearch || userStatusFilter !== 'all'
                        ? 'Try clearing your search or status filter.'
                        : 'Registered users will appear here once accounts are created.'}
                    </p>
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        textAlign: 'left',
                        fontSize: 13.5,
                      }}
                    >
                      <thead>
                        <tr
                          style={{
                            borderBottom: '2px solid var(--border)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <th style={{ padding: '12px 16px', fontWeight: 600 }}>User Name</th>
                          <th style={{ padding: '12px 16px', fontWeight: 600 }}>Email Address</th>
                          <th style={{ padding: '12px 16px', fontWeight: 600 }}>Status</th>
                          <th style={{ padding: '12px 16px', fontWeight: 600 }}>Created</th>
                          <th
                            style={{
                              padding: '12px 16px',
                              fontWeight: 600,
                              textAlign: 'right',
                            }}
                          >
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredUsers.map((u) => {
                          const isBusy = busyActionId === u.id;
                          return (
                            <tr
                              key={u.id}
                              style={{ borderBottom: '1px solid var(--border)' }}
                            >
                              <td
                                style={{
                                  padding: '14px 16px',
                                  fontWeight: 600,
                                  color: 'var(--text)',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <div
                                    className="avatar"
                                    style={{ width: 32, height: 32, fontSize: 12 }}
                                  >
                                    {(u.name || u.email || 'U')
                                      .substring(0, 2)
                                      .toUpperCase()}
                                  </div>
                                  <span>{u.name || '—'}</span>
                                </div>
                              </td>
                              <td style={{ padding: '14px 16px', color: 'var(--text-muted)' }}>
                                {u.email}
                              </td>
                              <td style={{ padding: '14px 16px' }}>
                                <StatusPill status={u.is_banned ? 'Banned' : 'Active'} />
                              </td>
                              <td style={{ padding: '14px 16px', color: 'var(--text-muted)' }}>
                                {formatDate(u.created_at)}
                              </td>
                              <td
                                style={{
                                  padding: '14px 16px',
                                  textAlign: 'right',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                <div
                                  style={{
                                    display: 'inline-flex',
                                    gap: 8,
                                    justifyContent: 'flex-end',
                                    alignItems: 'center',
                                  }}
                                >
                                  {u.is_banned ? (
                                    <Button
                                      variant="secondary"
                                      onClick={() => handleUnbanUser(u)}
                                      disabled={isBusy}
                                      style={{
                                        padding: '6px 12px',
                                        fontSize: 12.5,
                                        color: 'var(--success-text)',
                                        borderColor: 'var(--success-border)',
                                      }}
                                    >
                                      <CheckCircle2 size={14} />
                                      Unban
                                    </Button>
                                  ) : (
                                    <Button
                                      variant="secondary"
                                      onClick={() => handleBanUser(u)}
                                      disabled={isBusy}
                                      style={{
                                        padding: '6px 12px',
                                        fontSize: 12.5,
                                        color: 'var(--warning-text)',
                                        borderColor: 'var(--warning-border)',
                                      }}
                                    >
                                      <Ban size={14} />
                                      Ban
                                    </Button>
                                  )}

                                  <Button
                                    variant="secondary"
                                    onClick={() =>
                                      setDeleteModal({
                                        isOpen: true,
                                        user: u,
                                        isDeleting: false,
                                      })
                                    }
                                    disabled={isBusy}
                                    style={{
                                      padding: '6px 12px',
                                      fontSize: 12.5,
                                      color: 'var(--error-text)',
                                      borderColor: 'var(--error-border)',
                                    }}
                                  >
                                    <Trash2 size={14} />
                                    Delete
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'requests' && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    marginBottom: 20,
                    flexWrap: 'wrap',
                  }}
                >
                  {['all', 'Pending', 'Approved', 'Rejected'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setRequestStatusFilter(st)}
                      style={{
                        padding: '6px 16px',
                        borderRadius: '20px',
                        fontSize: '13.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: 'none',
                        fontFamily: 'inherit',
                        backgroundColor:
                          requestStatusFilter === st
                            ? 'var(--text)'
                            : 'var(--surface-hover)',
                        color:
                          requestStatusFilter === st
                            ? 'var(--card)'
                            : 'var(--text-muted)',
                        transition: 'all 0.2s',
                      }}
                    >
                      {st === 'all' ? 'All' : st}
                    </button>
                  ))}
                </div>

                {loadingData && unbanRequests.length === 0 ? (
                  <div style={{ padding: '60px 20px', textAlign: 'center' }}>
                    <Loader
                      size={28}
                      className="spinning"
                      style={{ margin: '0 auto 12px', color: 'var(--primary)' }}
                    />
                    <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
                      Loading unban requests...
                    </p>
                  </div>
                ) : filteredRequests.length === 0 ? (
                  <div
                    style={{
                      padding: '60px 20px',
                      textAlign: 'center',
                      backgroundColor: 'var(--surface-muted)',
                      borderRadius: 12,
                      border: '1px dashed var(--border)',
                    }}
                  >
                    <Inbox
                      size={40}
                      color="var(--text-muted)"
                      style={{ margin: '0 auto 12px' }}
                    />
                    <h3
                      style={{
                        fontSize: 16,
                        color: 'var(--text)',
                        marginBottom: 6,
                      }}
                    >
                      No unban requests found
                    </h3>
                    <p style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                      {requestStatusFilter === 'all'
                        ? 'When banned users submit unban requests, they will appear here.'
                        : `No ${requestStatusFilter.toLowerCase()} unban requests at the moment.`}
                    </p>
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        textAlign: 'left',
                        fontSize: 13.5,
                      }}
                    >
                      <thead>
                        <tr
                          style={{
                            borderBottom: '2px solid var(--border)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <th style={{ padding: '12px 16px', fontWeight: 600 }}>User Name</th>
                          <th style={{ padding: '12px 16px', fontWeight: 600 }}>User Email</th>
                          <th style={{ padding: '12px 16px', fontWeight: 600 }}>Request Date</th>
                          <th style={{ padding: '12px 16px', fontWeight: 600 }}>Status</th>
                          <th
                            style={{
                              padding: '12px 16px',
                              fontWeight: 600,
                              textAlign: 'right',
                            }}
                          >
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRequests.map((reqItem) => {
                          const isBusy = busyActionId === reqItem.id;
                          return (
                            <tr
                              key={reqItem.id}
                              style={{ borderBottom: '1px solid var(--border)' }}
                            >
                              <td
                                style={{
                                  padding: '14px 16px',
                                  fontWeight: 600,
                                  color: 'var(--text)',
                                }}
                              >
                                {reqItem.user_name || '—'}
                              </td>
                              <td style={{ padding: '14px 16px', color: 'var(--text-muted)' }}>
                                {reqItem.user_email}
                              </td>
                              <td style={{ padding: '14px 16px', color: 'var(--text-muted)' }}>
                                {formatDate(reqItem.request_date)}
                              </td>
                              <td style={{ padding: '14px 16px' }}>
                                <StatusPill status={reqItem.status} />
                              </td>
                              <td
                                style={{
                                  padding: '14px 16px',
                                  textAlign: 'right',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {reqItem.status === 'Pending' ? (
                                  <div
                                    style={{
                                      display: 'inline-flex',
                                      gap: 8,
                                      justifyContent: 'flex-end',
                                    }}
                                  >
                                    <Button
                                      variant="secondary"
                                      onClick={() => handleApproveRequest(reqItem)}
                                      disabled={isBusy}
                                      style={{
                                        padding: '6px 12px',
                                        fontSize: 12.5,
                                        color: 'var(--success-text)',
                                        borderColor: 'var(--success-border)',
                                      }}
                                    >
                                      <CheckCircle2 size={14} />
                                      Approve
                                    </Button>
                                    <Button
                                      variant="secondary"
                                      onClick={() => handleRejectRequest(reqItem)}
                                      disabled={isBusy}
                                      style={{
                                        padding: '6px 12px',
                                        fontSize: 12.5,
                                        color: 'var(--error-text)',
                                        borderColor: 'var(--error-border)',
                                      }}
                                    >
                                      <XCircle size={14} />
                                      Reject
                                    </Button>
                                  </div>
                                ) : (
                                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                                    {reqItem.decision_date
                                      ? `Decided ${formatDate(reqItem.decision_date)}`
                                      : 'Reviewed'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Permanent Deletion Confirmation Dialog */}
      <ConfirmModal
        isOpen={deleteModal.isOpen}
        title="Permanently Delete User?"
        message={
          deleteModal.user
            ? `This action is permanent and cannot be undone. Deleting "${deleteModal.user.name || deleteModal.user.email}" (${deleteModal.user.email}) will permanently remove their account, uploaded documents, study sessions, quiz history, and unban requests.`
            : ''
        }
        onCancel={() =>
          !deleteModal.isDeleting &&
          setDeleteModal({ isOpen: false, user: null, isDeleting: false })
        }
        onConfirm={handleConfirmDelete}
        isLoading={deleteModal.isDeleting}
      />
    </div>
  );
}
