import React, { useState, useEffect, useMemo } from 'react';
import {
  Building2,
  Plus,
  Search,
  KeyRound,
  ShieldCheck,
  ShieldAlert,
  Calendar,
  LogOut,
  Copy,
  Check,
  RefreshCw,
  X,
  Eye,
  EyeOff,
  Clock,
  SlidersHorizontal,
  Sparkles,
  Users,
  Globe,
  ExternalLink,
  Trash2
} from 'lucide-react';
import {
  listSaasTenants,
  createSaasTenant,
  updateSaasTenantSubscription,
  resetSaasTenantOwnerPassword,
  deleteSaasTenant,
  generateTempPassword
} from '../../services/firebaseAuth';

export default function SuperAdminView({ currentUser, firebaseUser, onLogout, showToast }) {
  const [tenants, setTenants] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'TRIAL' | 'BLOCKED'

  // Create Client Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [hotelName, setHotelName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState(() => generateTempPassword(10));
  const [showPass, setShowPass] = useState(true);
  const [contactEmail, setContactEmail] = useState('');
  const [websiteDomain, setWebsiteDomain] = useState('');
  const [plan, setPlan] = useState('PRO');
  const [subscriptionStatus, setSubscriptionStatus] = useState('ACTIVE');
  const [expiresAt, setExpiresAt] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().split('T')[0];
  });
  const [maxRooms, setMaxRooms] = useState(50);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Created credentials modal
  const [createdCreds, setCreatedCreds] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  // Delete Hotel Modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Edit Subscription Modal
  const [editTarget, setEditTarget] = useState(null);
  const [editPlan, setEditPlan] = useState('PRO');
  const [editStatus, setEditStatus] = useState('ACTIVE');
  const [editExpiry, setEditExpiry] = useState('');
  const [editMaxRooms, setEditMaxRooms] = useState(50);
  const [editWebsiteDomain, setEditWebsiteDomain] = useState('');

  // Website Booking Link & Embed Modal
  const [bookingLinkTarget, setBookingLinkTarget] = useState(null);
  const [bookingBaseUrl, setBookingBaseUrl] = useState(() => {
    try {
      return localStorage.getItem('saas_booking_base_url') || (typeof window !== 'undefined' ? window.location.origin : '');
    } catch {
      return typeof window !== 'undefined' ? window.location.origin : '';
    }
  });

  const handleBookingBaseUrlChange = (val) => {
    setBookingBaseUrl(val);
    try {
      localStorage.setItem('saas_booking_base_url', val);
    } catch {
      // ignore storage errors
    }
  };

  const resolvedBookingBaseUrl = useMemo(() => {
    const cleaned = String(bookingBaseUrl || '').trim().replace(/\/+$/, '');
    if (cleaned) return cleaned;
    return typeof window !== 'undefined' ? window.location.origin : '';
  }, [bookingBaseUrl]);

  const loadTenants = async () => {
    setIsLoading(true);
    setLoadError('');
    const list = await listSaasTenants((errMsg) => setLoadError(errMsg));
    setTenants(list);
    setIsLoading(false);
  };

  useEffect(() => {
    loadTenants();
  }, [firebaseUser?.uid, firebaseUser?.email]);

  const stats = useMemo(() => {
    const total = tenants.length;
    const active = tenants.filter((t) => String(t.subscriptionStatus || '').toUpperCase() === 'ACTIVE').length;
    const trial = tenants.filter((t) => String(t.subscriptionStatus || '').toUpperCase() === 'TRIAL').length;
    const blocked = tenants.filter((t) => {
      const s = String(t.subscriptionStatus || '').toUpperCase();
      return s === 'SUSPENDED' || s === 'EXPIRED' || s === 'CANCELLED';
    }).length;
    return { total, active, trial, blocked };
  }, [tenants]);

  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tenants.filter((t) => {
      const st = String(t.subscriptionStatus || 'ACTIVE').toUpperCase();
      if (statusFilter === 'ACTIVE' && st !== 'ACTIVE') return false;
      if (statusFilter === 'TRIAL' && st !== 'TRIAL') return false;
      if (statusFilter === 'BLOCKED' && st !== 'SUSPENDED' && st !== 'EXPIRED' && st !== 'CANCELLED') return false;

      if (!q) return true;
      return (
        String(t.name || '').toLowerCase().includes(q) ||
        String(t.id || '').toLowerCase().includes(q) ||
        String(t.ownerLoginId || '').toLowerCase().includes(q) ||
        String(t.ownerName || '').toLowerCase().includes(q)
      );
    });
  }, [tenants, searchQuery, statusFilter]);

  const handleCopy = (label, text) => {
    try {
      navigator.clipboard.writeText(text);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch (_) {}
  };

  const getDaysRemaining = (expiryStr) => {
    if (!expiryStr) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const exp = new Date(`${String(expiryStr).slice(0, 10)}T00:00:00`);
    if (isNaN(exp.getTime())) return null;
    return Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setIsSubmitting(true);
    try {
      const res = await createSaasTenant({
        hotelName,
        ownerName,
        loginId,
        password,
        contactEmail,
        websiteDomain,
        plan,
        subscriptionStatus,
        expiresAt,
        maxRooms
      });
      if (!res.success) {
        setFormError(res.error || 'Failed to provision client hotel.');
        setIsSubmitting(false);
        return;
      }

      setCreatedCreds({
        hotelName: res.tenant.name,
        propertyId: res.tenant.id,
        loginId: res.tenant.ownerLoginId,
        password,
        plan: res.tenant.plan,
        expiresAt: res.tenant.expiresAt
      });
      setIsCreateOpen(false);
      setHotelName('');
      setOwnerName('');
      setLoginId('');
      setPassword(generateTempPassword(10));
      setContactEmail('');
      setWebsiteDomain('');
      await loadTenants();
      if (showToast) showToast(`Client hotel "${res.tenant.name}" provisioned with a blank PMS!`, 'success');
    } catch (err) {
      setFormError(err?.message || 'Unexpected error creating tenant.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (tenant) => {
    const cur = String(tenant.subscriptionStatus || 'ACTIVE').toUpperCase();
    const next = cur === 'ACTIVE' || cur === 'TRIAL' ? 'SUSPENDED' : 'ACTIVE';
    await updateSaasTenantSubscription(tenant.id, { subscriptionStatus: next });
    await loadTenants();
    if (showToast) showToast(`${tenant.name} subscription set to ${next}.`, 'success');
  };

  const handleRenewYear = async (tenant) => {
    const todayIso = new Date().toISOString().split('T')[0];
    const base = tenant.expiresAt && tenant.expiresAt > todayIso
      ? new Date(`${tenant.expiresAt}T00:00:00`)
      : new Date();
    base.setFullYear(base.getFullYear() + 1);
    const nextExpiry = base.toISOString().split('T')[0];
    await updateSaasTenantSubscription(tenant.id, {
      subscriptionStatus: 'ACTIVE',
      expiresAt: nextExpiry
    });
    await loadTenants();
    if (showToast) showToast(`Renewed ${tenant.name} until ${nextExpiry}.`, 'success');
  };

  const handleOpenEditSubscription = (tenant) => {
    setEditTarget(tenant);
    setEditPlan(tenant.plan || 'PRO');
    setEditStatus(tenant.subscriptionStatus || 'ACTIVE');
    setEditExpiry(tenant.expiresAt || '');
    setEditMaxRooms(Number(tenant.maxRooms) || 50);
    setEditWebsiteDomain(tenant.websiteDomain || '');
  };

  const handleSaveSubscriptionEdit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    await updateSaasTenantSubscription(editTarget.id, {
      plan: editPlan,
      subscriptionStatus: editStatus,
      expiresAt: editExpiry,
      maxRooms: Number(editMaxRooms) || 50,
      websiteDomain: editWebsiteDomain
    });
    await loadTenants();
    if (showToast) showToast(`Updated subscription for ${editTarget.name}.`, 'success');
    setEditTarget(null);
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    const res = await resetSaasTenantOwnerPassword(resetTarget.id, resetTarget.ownerLoginId, newPassword);
    if (!res.success) {
      if (showToast) showToast(res.error || 'Could not update password.', 'error');
      return;
    }
    if (showToast) showToast(`Updated password for ${resetTarget.name} (${resetTarget.ownerLoginId}).`, 'success');
    setResetTarget(null);
    setNewPassword('');
  };

  const handleConfirmDeleteHotel = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    const res = await deleteSaasTenant(deleteTarget.id);
    setIsDeleting(false);
    if (!res.success) {
      if (showToast) showToast(res.error || 'Could not delete hotel.', 'error');
      return;
    }
    if (showToast) showToast(`Deleted hotel "${deleteTarget.name}".`, 'success');
    setDeleteTarget(null);
    await loadTenants();
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        width: '100%',
        background: 'linear-gradient(180deg, #eff4ff 0%, #f5f8fd 180px, #f4f7fc 100%)',
        color: '#0f172a',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {/* Top Bar */}
      <header
        style={{
          width: '100%',
          backgroundColor: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          padding: '0.9rem 2rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          boxSizing: 'border-box'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '11px',
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)'
            }}
          >
            <Building2 size={21} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em' }}>
                PMS SaaS Super Admin
              </h1>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '9999px',
                  backgroundColor: '#eff6ff',
                  color: '#2563eb',
                  border: '1px solid #bfdbfe'
                }}
              >
                Multi-Tenant Control
              </span>
            </div>
            <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
              Provision isolated client hotels, assign login IDs &amp; passwords, and manage active subscriptions
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.84rem', color: '#0f172a', fontWeight: 700 }}>
              {currentUser?.name || 'Platform Super Admin'}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
              Primary Hotel (<code>prop_astha_01</code>) Isolated
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.5rem 0.95rem',
              borderRadius: '9px',
              border: '1px solid #fecaca',
              backgroundColor: '#fff5f5',
              color: '#dc2626',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main style={{ width: '100%', padding: '1.5rem 2rem 2.5rem', boxSizing: 'border-box', flex: 1 }}>
        {/* KPI Summary Cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: '1rem',
            marginBottom: '1.35rem'
          }}
        >
          {[
            {
              label: 'Client Hotels',
              sub: 'Provisioned blank PMS tenants',
              value: stats.total,
              color: '#2563eb',
              iconBg: '#eff6ff',
              borderBottom: '#2563eb',
              icon: Building2
            },
            {
              label: 'Active Subscriptions',
              sub: 'Live & billing active',
              value: stats.active,
              color: '#059669',
              iconBg: '#ecfdf5',
              borderBottom: '#10b981',
              icon: ShieldCheck
            },
            {
              label: 'Trial Accounts',
              sub: 'Onboarding / evaluation',
              value: stats.trial,
              color: '#d97706',
              iconBg: '#fffbeb',
              borderBottom: '#f59e0b',
              icon: Clock
            },
            {
              label: 'Suspended / Expired',
              sub: 'Login access blocked',
              value: stats.blocked,
              color: '#dc2626',
              iconBg: '#fef2f2',
              borderBottom: '#ef4444',
              icon: ShieldAlert
            }
          ].map((card) => {
            const IconComp = card.icon;
            return (
              <div
                key={card.label}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderBottom: `3px solid ${card.borderBottom}`,
                  borderRadius: '14px',
                  padding: '1rem 1.2rem',
                  boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      backgroundColor: card.iconBg,
                      color: card.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <IconComp size={18} />
                  </div>
                  <span style={{ fontSize: '0.73rem', fontWeight: 600, color: '#64748b' }}>
                    {card.sub}
                  </span>
                </div>
                <div>
                  <div style={{ fontSize: '0.82rem', color: '#475569', fontWeight: 600 }}>{card.label}</div>
                  <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.15, marginTop: '2px' }}>
                    {card.value}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Filter & Action Toolbar */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '0.85rem 1rem',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', flex: 1 }}>
            <div style={{ position: 'relative', minWidth: '260px', flex: '1', maxWidth: '360px' }}>
              <Search
                size={16}
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
              />
              <input
                type="text"
                placeholder="Search hotel name, property ID, or login ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.52rem 0.85rem 0.52rem 2.25rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#f8fafc',
                  fontSize: '0.85rem',
                  outline: 'none'
                }}
              />
            </div>

            {/* Status Filter Pills */}
            <div style={{ display: 'inline-flex', backgroundColor: '#f1f5f9', padding: '3px', borderRadius: '8px', gap: '2px' }}>
              {[
                { key: 'ALL', label: `All (${stats.total})` },
                { key: 'ACTIVE', label: `Active (${stats.active})` },
                { key: 'TRIAL', label: `Trial (${stats.trial})` },
                { key: 'BLOCKED', label: `Suspended (${stats.blocked})` }
              ].map((tab) => {
                const isSel = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    style={{
                      padding: '5px 11px',
                      borderRadius: '6px',
                      border: 'none',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      backgroundColor: isSel ? '#ffffff' : 'transparent',
                      color: isSel ? '#2563eb' : '#64748b',
                      boxShadow: isSel ? '0 1px 2px rgba(15, 23, 42, 0.08)' : 'none'
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.6rem' }}>
            <button
              type="button"
              onClick={loadTenants}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '0.52rem 0.9rem',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#334155',
                fontSize: '0.84rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setPassword(generateTempPassword(10));
                setIsCreateOpen(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '0.52rem 1.1rem',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(37, 99, 235, 0.25)'
              }}
            >
              <Plus size={16} />
              <span>Add Client Hotel</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.85rem 1rem',
              borderRadius: '10px',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#991b1b',
              fontSize: '0.84rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem'
            }}
          >
            <span>
              <strong>Failed to load hotels:</strong> {loadError}
            </span>
            <button
              type="button"
              onClick={loadTenants}
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: '6px',
                border: '1px solid #fca5a5',
                backgroundColor: '#ffffff',
                color: '#991b1b',
                fontWeight: 600,
                fontSize: '0.78rem',
                cursor: 'pointer'
              }}
            >
              Retry
            </button>
          </div>
        )}

        {/* Client Hotels Table */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            overflow: 'hidden',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)'
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                <th style={{ padding: '0.85rem 1.1rem', fontWeight: 700 }}>Client Hotel</th>
                <th style={{ padding: '0.85rem 1rem', fontWeight: 700 }}>Owner &amp; Login ID</th>
                <th style={{ padding: '0.85rem 1rem', fontWeight: 700 }}>Plan &amp; Limit</th>
                <th style={{ padding: '0.85rem 1rem', fontWeight: 700 }}>Status</th>
                <th style={{ padding: '0.85rem 1rem', fontWeight: 700 }}>Expires On</th>
                <th style={{ padding: '0.85rem 1.1rem', fontWeight: 700, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
                    Loading client hotels...
                  </td>
                </tr>
              ) : filteredTenants.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      {tenants.length === 0 ? 'No client hotels provisioned yet' : 'No matching client hotels found'}
                    </div>
                    <div style={{ fontSize: '0.82rem' }}>
                      {tenants.length === 0
                        ? 'Click "Add Client Hotel" to create a blank PMS with a dedicated Login ID & Password.'
                        : 'Try clearing your search or switching status filters.'}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredTenants.map((t) => {
                  const st = String(t.subscriptionStatus || 'ACTIVE').toUpperCase();
                  const isGood = st === 'ACTIVE' || st === 'TRIAL';
                  const daysLeft = getDaysRemaining(t.expiresAt);
                  const initials =
                    t.initials ||
                    String(t.name || 'H')
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((w) => w[0].toUpperCase())
                      .join('');
                  return (
                    <tr key={t.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.9rem 1.1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <div
                            style={{
                              width: '36px',
                              height: '36px',
                              borderRadius: '9px',
                              backgroundColor: '#eff6ff',
                              color: '#2563eb',
                              fontWeight: 800,
                              fontSize: '0.82rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                              border: '1px solid #dbeafe'
                            }}
                          >
                            {initials}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{t.name}</div>
                            <div style={{ fontSize: '0.74rem', color: '#64748b', fontFamily: 'monospace' }}>{t.id}</div>
                            {t.websiteDomain && (
                              <div style={{ fontSize: '0.72rem', color: '#059669', display: 'inline-flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                                <Globe size={11} /> {t.websiteDomain}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '0.9rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <Users size={13} color="#64748b" />
                          <span>{t.ownerName}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                          <span style={{ fontSize: '0.77rem', color: '#2563eb', fontWeight: 700 }}>
                            ID: {t.ownerLoginId}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(`row-${t.id}`, t.ownerLoginId)}
                            title="Copy Login ID"
                            style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', color: '#64748b', display: 'inline-flex' }}
                          >
                            {copiedKey === `row-${t.id}` ? <Check size={12} color="#059669" /> : <Copy size={12} />}
                          </button>
                        </div>
                      </td>
                      <td style={{ padding: '0.9rem 1rem' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 9px',
                            borderRadius: '6px',
                            backgroundColor: '#f1f5f9',
                            color: '#0f172a',
                            fontWeight: 700,
                            fontSize: '0.75rem'
                          }}
                        >
                          {t.plan || 'PRO'}
                        </span>
                        <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '3px' }}>
                          Up to {t.maxRooms || 50} rooms
                        </div>
                      </td>
                      <td style={{ padding: '0.9rem 1rem' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '3px 10px',
                            borderRadius: '9999px',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            backgroundColor: st === 'ACTIVE' ? '#ecfdf5' : st === 'TRIAL' ? '#fffbeb' : '#fef2f2',
                            color: st === 'ACTIVE' ? '#059669' : st === 'TRIAL' ? '#d97706' : '#dc2626'
                          }}
                        >
                          {isGood ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
                          {st}
                        </span>
                      </td>
                      <td style={{ padding: '0.9rem 1rem', color: '#334155' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600 }}>
                          <Calendar size={13} color="#64748b" />
                          <span>{t.expiresAt || '—'}</span>
                        </div>
                        {daysLeft !== null && (
                          <div style={{ fontSize: '0.73rem', color: daysLeft < 15 ? '#dc2626' : '#64748b', marginTop: '2px' }}>
                            {daysLeft >= 0 ? `${daysLeft} days left` : `Expired ${Math.abs(daysLeft)}d ago`}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '0.9rem 1.1rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={() => setBookingLinkTarget(t)}
                            style={{
                              padding: '5px 10px',
                              borderRadius: '7px',
                              border: '1px solid #a7f3d0',
                              backgroundColor: '#ecfdf5',
                              color: '#059669',
                              fontSize: '0.76rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <Globe size={12} />
                            <span>Book Link</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditSubscription(t)}
                            style={{
                              padding: '5px 10px',
                              borderRadius: '7px',
                              border: '1px solid #cbd5e1',
                              backgroundColor: '#ffffff',
                              color: '#334155',
                              fontSize: '0.76rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <SlidersHorizontal size={12} />
                            <span>Plan</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRenewYear(t)}
                            style={{
                              padding: '5px 10px',
                              borderRadius: '7px',
                              border: '1px solid #bfdbfe',
                              backgroundColor: '#eff6ff',
                              color: '#2563eb',
                              fontSize: '0.76rem',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            +1 Yr
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(t);
                              setNewPassword(generateTempPassword(10));
                            }}
                            style={{
                              padding: '5px 10px',
                              borderRadius: '7px',
                              border: '1px solid #cbd5e1',
                              backgroundColor: '#ffffff',
                              color: '#334155',
                              fontSize: '0.76rem',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            Reset Pass
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(t)}
                            style={{
                              padding: '5px 10px',
                              borderRadius: '7px',
                              border: 'none',
                              backgroundColor: isGood ? '#fee2e2' : '#dcfce7',
                              color: isGood ? '#dc2626' : '#059669',
                              fontSize: '0.76rem',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            {isGood ? 'Suspend' : 'Activate'}
                          </button>
                          {t.id !== 'prop_astha_01' && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(t)}
                              title={`Delete ${t.name}`}
                              style={{
                                padding: '5px 9px',
                                borderRadius: '7px',
                                border: '1px solid #fecaca',
                                backgroundColor: '#fff1f2',
                                color: '#dc2626',
                                fontSize: '0.76rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <Trash2 size={12} />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </main>

      {/* Create Client Hotel Modal */}
      {isCreateOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '1rem'
          }}
          onClick={() => setIsCreateOpen(false)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '520px',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.22)',
              overflow: 'hidden'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '1.1rem 1.35rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={18} color="#2563eb" />
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Provision New Client Hotel</h2>
              </div>
              <button type="button" onClick={() => setIsCreateOpen(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} style={{ padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {formError && (
                <div style={{ padding: '0.6rem 0.85rem', borderRadius: '8px', backgroundColor: '#fef2f2', color: '#dc2626', fontSize: '0.82rem', fontWeight: 600 }}>
                  {formError}
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Hotel Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Hotel Sunrise"
                  value={hotelName}
                  onChange={(e) => setHotelName(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Owner Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Rahul Patel"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Contact Email</label>
                  <input
                    type="email"
                    placeholder="owner@hotel.com"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Website Domain (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. hotelsunrise.com"
                  value={websiteDomain}
                  onChange={(e) => setWebsiteDomain(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Assign Login ID *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SUN-0001"
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Assign Password *</label>
                  <div style={{ position: 'relative', display: 'flex', gap: '4px' }}>
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      style={{ width: '100%', padding: '0.55rem 2rem 0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      style={{ position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}
                    >
                      {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '0.65rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Plan</label>
                  <select
                    value={plan}
                    onChange={(e) => setPlan(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem 0.5rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                  >
                    <option value="STARTER">STARTER</option>
                    <option value="PRO">PRO</option>
                    <option value="ENTERPRISE">ENTERPRISE</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Status</label>
                  <select
                    value={subscriptionStatus}
                    onChange={(e) => setSubscriptionStatus(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem 0.5rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="TRIAL">TRIAL</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Max Rooms</label>
                  <input
                    type="number"
                    min={1}
                    value={maxRooms}
                    onChange={(e) => setMaxRooms(e.target.value)}
                    style={{ width: '100%', padding: '0.52rem 0.55rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Expires On</label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem 0.45rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  style={{ padding: '0.55rem 1rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontWeight: 600, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{ padding: '0.55rem 1.15rem', borderRadius: '8px', border: 'none', backgroundColor: '#2563eb', color: '#ffffff', fontWeight: 600, cursor: 'pointer' }}
                >
                  {isSubmitting ? 'Creating...' : 'Create Blank PMS & Credentials'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Plan & Expiry Modal */}
      {editTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10001,
            padding: '1rem'
          }}
          onClick={() => setEditTarget(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '430px',
              padding: '1.35rem',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.22)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 0.25rem', fontSize: '1.02rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '7px' }}>
              <SlidersHorizontal size={17} color="#2563eb" /> Edit Subscription — {editTarget.name}
            </h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.8rem', color: '#64748b' }}>
              Property ID: <code>{editTarget.id}</code>
            </p>
            <form onSubmit={handleSaveSubscriptionEdit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Plan</label>
                  <select
                    value={editPlan}
                    onChange={(e) => setEditPlan(e.target.value)}
                    style={{ width: '100%', padding: '0.52rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  >
                    <option value="STARTER">STARTER</option>
                    <option value="PRO">PRO</option>
                    <option value="ENTERPRISE">ENTERPRISE</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    style={{ width: '100%', padding: '0.52rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="TRIAL">TRIAL</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                    <option value="EXPIRED">EXPIRED</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Max Rooms</label>
                  <input
                    type="number"
                    min={1}
                    value={editMaxRooms}
                    onChange={(e) => setEditMaxRooms(e.target.value)}
                    style={{ width: '100%', padding: '0.52rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Expires On</label>
                  <input
                    type="date"
                    value={editExpiry}
                    onChange={(e) => setEditExpiry(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                  />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Website Domain</label>
                <input
                  type="text"
                  placeholder="e.g. hotelsunrise.com"
                  value={editWebsiteDomain}
                  onChange={(e) => setEditWebsiteDomain(e.target.value)}
                  style={{ width: '100%', padding: '0.52rem 0.6rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.35rem' }}>
                <button type="button" onClick={() => setEditTarget(null)} style={{ padding: '0.45rem 0.9rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                  Cancel
                </button>
                <button type="submit" style={{ padding: '0.45rem 1rem', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-time Created Credentials Modal */}
      {createdCreds && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10001,
            padding: '1rem'
          }}
          onClick={() => setCreatedCreds(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '440px',
              padding: '1.35rem',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.22)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem', fontWeight: 700, color: '#059669' }}>
              Client Hotel Provisioned!
            </h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.83rem', color: '#475569' }}>
              Share these credentials with <strong>{createdCreds.hotelName}</strong>. Their PMS starts completely blank.
            </p>
            <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
              <div><strong>Property ID:</strong> <code>{createdCreds.propertyId}</code></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span><strong>Login ID:</strong> <code>{createdCreds.loginId}</code></span>
                <button type="button" onClick={() => handleCopy('id', createdCreds.loginId)} style={{ border: 'none', background: 'transparent', color: '#2563eb', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', fontWeight: 600 }}>
                  {copiedKey === 'id' ? <Check size={13} /> : <Copy size={13} />} Copy
                </button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span><strong>Password:</strong> <code>{createdCreds.password}</code></span>
                <button type="button" onClick={() => handleCopy('pw', createdCreds.password)} style={{ border: 'none', background: 'transparent', color: '#2563eb', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', fontWeight: 600 }}>
                  {copiedKey === 'pw' ? <Check size={13} /> : <Copy size={13} />} Copy
                </button>
              </div>
              <div><strong>Plan:</strong> {createdCreds.plan} (Expires: {createdCreds.expiresAt})</div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
              <button
                type="button"
                onClick={() => setCreatedCreds(null)}
                style={{ padding: '0.5rem 1.1rem', borderRadius: '8px', border: 'none', backgroundColor: '#2563eb', color: '#ffffff', fontWeight: 600, cursor: 'pointer' }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Book Now Link & Embed Widget Modal */}
      {bookingLinkTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10001,
            padding: '1rem'
          }}
          onClick={() => setBookingLinkTarget(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.22)',
              width: '100%',
              maxWidth: '520px',
              overflow: 'hidden'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                padding: '1rem 1.35rem',
                borderBottom: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    backgroundColor: '#dcfce7',
                    color: '#15803d',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  <Globe size={18} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#0f172a' }}>
                    Website Booking Link &amp; Embed
                  </h2>
                  <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: '#64748b' }}>
                    {bookingLinkTarget.name} <span style={{ fontFamily: 'monospace' }}>({bookingLinkTarget.id})</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBookingLinkTarget(null)}
                aria-label="Close modal"
                style={{
                  border: '1px solid #e2e8f0',
                  background: '#ffffff',
                  color: '#64748b',
                  borderRadius: '8px',
                  width: '30px',
                  height: '30px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer'
                }}
              >
                <X size={15} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              {bookingLinkTarget.websiteDomain && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.6rem 0.85rem',
                    backgroundColor: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    borderRadius: '10px',
                    fontSize: '0.78rem'
                  }}
                >
                  <span style={{ color: '#065f46', fontWeight: 600 }}>Connected Website Domain</span>
                  <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#064e3b' }}>
                    {bookingLinkTarget.websiteDomain}
                  </span>
                </div>
              )}

              {/* Editable Base URL */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    marginBottom: '0.4rem',
                    flexWrap: 'wrap'
                  }}
                >
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
                    Booking Base URL <span style={{ fontWeight: 500, color: '#64748b' }}>(Editable)</span>
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    {bookingLinkTarget.websiteDomain && (
                      <button
                        type="button"
                        onClick={() => handleBookingBaseUrlChange(`https://${bookingLinkTarget.websiteDomain}`)}
                        style={{
                          padding: '0.2rem 0.5rem',
                          fontSize: '0.71rem',
                          fontWeight: 600,
                          borderRadius: '6px',
                          border: '1px solid #a7f3d0',
                          backgroundColor: '#ecfdf5',
                          color: '#065f46',
                          cursor: 'pointer'
                        }}
                      >
                        Use {bookingLinkTarget.websiteDomain}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleBookingBaseUrlChange(window.location.origin)}
                      style={{
                        padding: '0.2rem 0.5rem',
                        fontSize: '0.71rem',
                        fontWeight: 600,
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#f8fafc',
                        color: '#475569',
                        cursor: 'pointer'
                      }}
                    >
                      Use current ({window.location.origin})
                    </button>
                  </div>
                </div>
                <input
                  type="url"
                  value={bookingBaseUrl}
                  onChange={(e) => handleBookingBaseUrlChange(e.target.value)}
                  placeholder="https://your-pms-domain.com"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.55rem 0.75rem',
                    backgroundColor: '#ffffff',
                    border: '1px solid #94a3b8',
                    borderRadius: '8px',
                    fontSize: '0.8rem',
                    fontFamily: 'monospace',
                    color: '#0f172a',
                    outline: 'none'
                  }}
                />
                <p style={{ margin: '0.35rem 0 0', fontSize: '0.72rem', color: '#64748b', lineHeight: 1.4 }}>
                  Replace <code>{window.location.origin}</code> with your live PMS domain before copying for a hotel website.
                </p>
              </div>

              {/* Direct Book Now Link */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '0.4rem'
                  }}
                >
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
                    Direct &ldquo;Book Now&rdquo; Link
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <a
                      href={`${resolvedBookingBaseUrl}/book/${bookingLinkTarget.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: '#2563eb',
                        textDecoration: 'none'
                      }}
                    >
                      Open <ExternalLink size={12} />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopy('bookUrl', `${resolvedBookingBaseUrl}/book/${bookingLinkTarget.id}`)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '0.28rem 0.6rem',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        backgroundColor: copiedKey === 'bookUrl' ? '#ecfdf5' : '#f8fafc',
                        color: copiedKey === 'bookUrl' ? '#059669' : '#334155',
                        cursor: 'pointer'
                      }}
                    >
                      {copiedKey === 'bookUrl' ? <Check size={12} /> : <Copy size={12} />}
                      {copiedKey === 'bookUrl' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  readOnly
                  value={`${resolvedBookingBaseUrl}/book/${bookingLinkTarget.id}`}
                  onClick={(e) => e.target.select()}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.55rem 0.75rem',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '0.78rem',
                    fontFamily: 'monospace',
                    color: '#1e293b',
                    outline: 'none'
                  }}
                />
                <p style={{ margin: '0.35rem 0 0', fontSize: '0.72rem', color: '#64748b', lineHeight: 1.4 }}>
                  Link the hotel website&apos;s &ldquo;Book Now&rdquo; button directly to this URL. Bookings go strictly to{' '}
                  <code style={{ color: '#0f172a', fontWeight: 600 }}>{bookingLinkTarget.id}</code>.
                </p>
              </div>

              {/* Website Embed Code */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '0.4rem'
                  }}
                >
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
                    Website Embed Code (&lt;iframe&gt;)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'bookIframe',
                        `<iframe src="${resolvedBookingBaseUrl}/book/${bookingLinkTarget.id}" width="100%" height="780" style="border:0;border-radius:12px;" loading="lazy"></iframe>`
                      )
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '0.28rem 0.6rem',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      backgroundColor: copiedKey === 'bookIframe' ? '#ecfdf5' : '#f8fafc',
                      color: copiedKey === 'bookIframe' ? '#059669' : '#334155',
                      cursor: 'pointer'
                    }}
                  >
                    {copiedKey === 'bookIframe' ? <Check size={12} /> : <Copy size={12} />}
                    {copiedKey === 'bookIframe' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={3}
                  value={`<iframe src="${resolvedBookingBaseUrl}/book/${bookingLinkTarget.id}" width="100%" height="780" style="border:0;border-radius:12px;" loading="lazy"></iframe>`}
                  onClick={(e) => e.target.select()}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.55rem 0.75rem',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '0.76rem',
                    fontFamily: 'monospace',
                    color: '#1e293b',
                    resize: 'none',
                    outline: 'none',
                    lineHeight: 1.45
                  }}
                />
              </div>

              {/* Footer */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.25rem' }}>
                <button
                  type="button"
                  onClick={() => setBookingLinkTarget(null)}
                  style={{
                    padding: '0.5rem 1.15rem',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: '#0f172a',
                    color: '#ffffff',
                    cursor: 'pointer'
                  }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Hotel Confirmation Modal */}
      {deleteTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10001,
            padding: '1rem'
          }}
          onClick={() => !isDeleting && setDeleteTarget(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              border: '1px solid #fecaca',
              width: '100%',
              maxWidth: '420px',
              padding: '1.35rem',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.22)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.6rem' }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  backgroundColor: '#fee2e2',
                  color: '#dc2626',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <Trash2 size={18} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                  Delete Hotel?
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: '#64748b' }}>
                  {deleteTarget.name} (<span style={{ fontFamily: 'monospace' }}>{deleteTarget.id}</span>)
                </p>
              </div>
            </div>
            <p style={{ margin: '0 0 1.15rem', fontSize: '0.83rem', color: '#475569', lineHeight: 1.5 }}>
              This will permanently remove <strong>{deleteTarget.name}</strong>, its login credentials, domain mapping, and all hotel PMS data. This action cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                style={{
                  padding: '0.5rem 0.95rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: isDeleting ? 'not-allowed' : 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDeleteHotel}
                style={{
                  padding: '0.5rem 1.05rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: isDeleting ? 'not-allowed' : 'pointer',
                  opacity: isDeleting ? 0.7 : 1
                }}
              >
                {isDeleting ? 'Deleting...' : 'Delete Hotel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10001,
            padding: '1rem'
          }}
          onClick={() => setResetTarget(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '400px',
              padding: '1.35rem',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.22)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 0.35rem', fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <KeyRound size={17} color="#2563eb" /> Reset Owner Password
            </h3>
            <p style={{ margin: '0 0 0.85rem', fontSize: '0.82rem', color: '#64748b' }}>
              {resetTarget.name} ({resetTarget.ownerLoginId})
            </p>
            <form onSubmit={handleResetPasswordSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <input
                type="text"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 6 chars)"
                style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" onClick={() => setResetTarget(null)} style={{ padding: '0.45rem 0.9rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                  Cancel
                </button>
                <button type="submit" style={{ padding: '0.45rem 1rem', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                  Save Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
