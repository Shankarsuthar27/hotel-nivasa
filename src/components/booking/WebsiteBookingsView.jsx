import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Globe,
  Copy,
  Check,
  Search,
  Calendar,
  BedDouble,
  IndianRupee,
  FileText,
  Edit3,
  CreditCard,
  Phone,
  Mail,
  CheckCircle2,
  KeyRound,
  TrendingUp,
  X,
  ArrowRight,
  AlertCircle
} from 'lucide-react';
import { pmsStore } from '../../services/pmsStore';

function isWebsiteReservation(res) {
  if (!res) return false;
  const src = String(res.source || '').trim().toLowerCase();
  const ch = String(res.channel || '').trim().toLowerCase();
  const ref = String(res.bookingReference || '').trim().toUpperCase();
  return src === 'website' || ch === 'website' || ref.startsWith('#WEB_');
}

function normalizeStatus(status) {
  const s = String(status || 'confirmed').toLowerCase().replace('-', '_').replace(' ', '_');
  if (s === 'checked_in' || s === 'in_house') return 'in_house';
  if (s === 'pending' || s === 'confirmed') return 'confirmed';
  return s;
}

function getStatusBadgeStyle(status) {
  const s = normalizeStatus(status);
  if (s === 'in_house') {
    return { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', dot: '#10b981', label: 'In-House' };
  }
  if (s === 'checked_out') {
    return { bg: '#f8fafc', color: '#475569', border: '#cbd5e1', dot: '#64748b', label: 'Checked Out' };
  }
  if (s === 'cancelled') {
    return { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca', dot: '#ef4444', label: 'Cancelled' };
  }
  if (s === 'no_show') {
    return { bg: '#fff7ed', color: '#c2410c', border: '#fed7aa', dot: '#f97316', label: 'No-Show' };
  }
  return { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', dot: '#3b82f6', label: 'Confirmed' };
}

function getGuestAvatar(name = 'G') {
  const cleaned = String(name)
    .replace(/^(mr|mrs|ms|dr|prof)\.?\s+/i, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : (cleaned.slice(0, 2) || 'G').toUpperCase();

  const palettes = [
    { bg: '#eff6ff', color: '#1d4ed8', border: '#dbeafe' },
    { bg: '#ecfdf5', color: '#047857', border: '#d1fae5' },
    { bg: '#f5f3ff', color: '#6d28d9', border: '#ede9fe' },
    { bg: '#fff7ed', color: '#c2410c', border: '#ffedd5' },
    { bg: '#fdf2f8', color: '#be185d', border: '#fce7f3' }
  ];
  let hash = 0;
  for (let i = 0; i < cleaned.length; i += 1) {
    hash = cleaned.charCodeAt(i) + ((hash << 5) - hash);
  }
  const palette = palettes[Math.abs(hash) % palettes.length];
  return { initials, ...palette };
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.06 }
  }
};

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] }
  }
};

export default function WebsiteBookingsView({
  property,
  reservations = [],
  websiteBookings: websiteBookingDocs = [],
  onSelectReservation,
  onOpenVoucher,
  onEditReservation,
  showToast
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [copiedKey, setCopiedKey] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const activePropertyId = property?.id || pmsStore.propertyId || 'prop_astha_01';
  const propertyName = property?.name || 'Hotel';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const bookingUrl = `${origin}/book/${activePropertyId}`;

  const websiteBookings = useMemo(() => {
    const mergedMap = new Map();
    const addIfScoped = (r) => {
      if (!r) return;
      if (r.propertyId && r.propertyId !== activePropertyId) return;
      const key = String(r.id || r._firestoreDocId || r.bookingReference || '').trim();
      if (!key) return;
      const existing = mergedMap.get(key);
      mergedMap.set(key, existing ? { ...existing, ...r } : r);
    };

    (reservations || []).forEach((r) => {
      if (isWebsiteReservation(r)) addIfScoped(r);
    });
    (websiteBookingDocs || []).forEach((r) => {
      addIfScoped(r);
    });

    return Array.from(mergedMap.values()).sort((a, b) =>
      String(b.createdAt || b.checkInDate || '').localeCompare(String(a.createdAt || a.checkInDate || ''))
    );
  }, [reservations, websiteBookingDocs, activePropertyId]);

  const stats = useMemo(() => {
    const total = websiteBookings.length;
    const confirmed = websiteBookings.filter((r) => normalizeStatus(r.status) === 'confirmed').length;
    const inHouse = websiteBookings.filter((r) => normalizeStatus(r.status) === 'in_house').length;
    const checkedOut = websiteBookings.filter((r) => normalizeStatus(r.status) === 'checked_out').length;
    const cancelled = websiteBookings.filter((r) => normalizeStatus(r.status) === 'cancelled').length;
    const activeNonCancelled = websiteBookings.filter((r) => normalizeStatus(r.status) !== 'cancelled');
    const revenue = activeNonCancelled.reduce(
      (sum, r) => sum + (Number(r.totalAmount ?? r.advanceAmount) || 0),
      0
    );
    const avgValue = activeNonCancelled.length > 0 ? Math.round(revenue / activeNonCancelled.length) : 0;
    const unassigned = websiteBookings.filter((r) => {
      const s = normalizeStatus(r.status);
      const roomNum = r.roomNumber || r.allocatedRooms?.[0]?.roomNumber;
      return (s === 'confirmed' || s === 'in_house') && !roomNum;
    }).length;

    return { total, confirmed, inHouse, checkedOut, cancelled, revenue, avgValue, unassigned };
  }, [websiteBookings]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return websiteBookings.filter((r) => {
      const normStatus = normalizeStatus(r.status);
      if (statusFilter !== 'ALL' && normStatus !== statusFilter) return false;
      if (!q) return true;
      const guestName = String(r.primaryGuest?.name || r.guestName || '').toLowerCase();
      const guestPhone = String(r.primaryGuest?.phone || r.guestPhone || '').toLowerCase();
      const guestEmail = String(r.primaryGuest?.email || r.guestEmail || '').toLowerCase();
      const ref = String(r.bookingReference || r.id || '').toLowerCase();
      const rt = String(r.roomTypeName || '').toLowerCase();
      return (
        guestName.includes(q) ||
        guestPhone.includes(q) ||
        guestEmail.includes(q) ||
        ref.includes(q) ||
        rt.includes(q)
      );
    });
  }, [websiteBookings, searchQuery, statusFilter]);

  const handleCopy = (key, value, label) => {
    try {
      navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (showToast) showToast(`${label} copied for ${propertyName}!`, 'success');
      setTimeout(() => setCopiedKey(''), 1800);
    } catch (_) {}
  };

  const kpiCards = [
    {
      label: 'Total Website Bookings',
      value: stats.total,
      sub: '0% OTA commission',
      color: '#0f172a',
      iconBg: '#f1f5f9',
      iconColor: '#334155',
      accent: '#0f172a',
      icon: Globe
    },
    {
      label: 'Confirmed Arrivals',
      value: stats.confirmed,
      sub: stats.unassigned > 0 ? `${stats.unassigned} awaiting room` : 'All rooms assigned',
      subColor: stats.unassigned > 0 ? '#d97706' : '#059669',
      color: '#0f172a',
      iconBg: '#f8fafc',
      iconColor: '#475569',
      accent: '#0f172a',
      icon: CheckCircle2
    },
    {
      label: 'Currently In-House',
      value: stats.inHouse,
      sub: 'Active direct stays',
      color: '#0f172a',
      iconBg: '#f8fafc',
      iconColor: '#475569',
      accent: '#0f172a',
      icon: KeyRound
    },
    {
      label: 'Website Revenue',
      value: `₹${stats.revenue.toLocaleString('en-IN')}`,
      sub: stats.avgValue > 0 ? `Avg. ₹${stats.avgValue.toLocaleString('en-IN')} / booking` : 'Direct revenue',
      color: '#0f172a',
      iconBg: '#f8fafc',
      iconColor: '#475569',
      accent: '#0f172a',
      icon: TrendingUp
    }
  ];

  const statusTabs = [
    { id: 'ALL', label: 'All', count: stats.total },
    { id: 'confirmed', label: 'Confirmed', count: stats.confirmed },
    { id: 'in_house', label: 'In-House', count: stats.inHouse },
    { id: 'checked_out', label: 'Checked Out', count: stats.checkedOut },
    { id: 'cancelled', label: 'Cancelled', count: stats.cancelled }
  ];

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      style={{
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
        padding: '0.75rem 0.9rem',
        boxSizing: 'border-box'
      }}
    >
      {/* KPI Cards */}
      <div
        style={{
          width: '100%',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '0.95rem'
        }}
      >
        {kpiCards.map((card) => {
          const IconComponent = card.icon;
          return (
            <motion.div
              key={card.label}
              variants={itemVariants}
              whileHover={{
                y: -3,
                boxShadow: '0 10px 25px -8px rgba(15, 23, 42, 0.09), 0 2px 6px rgba(15, 23, 42, 0.04)'
              }}
              transition={{ type: 'spring', stiffness: 360, damping: 24 }}
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '14px',
                padding: '1.1rem 1.2rem',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.03)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.65rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b' }}>
                  {card.label}
                </span>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    color: card.iconColor,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  <IconComponent size={17} />
                </div>
              </div>

              <div>
                <div
                  style={{
                    fontSize: '1.65rem',
                    fontWeight: 800,
                    letterSpacing: '-0.03em',
                    lineHeight: 1.15,
                    fontVariantNumeric: 'tabular-nums',
                    color: card.color
                  }}
                >
                  {card.value}
                </div>
                <div
                  style={{
                    fontSize: '0.73rem',
                    fontWeight: 600,
                    color: card.subColor || '#94a3b8',
                    marginTop: '4px'
                  }}
                >
                  {card.sub}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Search & Animated Status Filter Bar */}
      <motion.div
        variants={itemVariants}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.85rem'
        }}
      >
        <div
          style={{
            position: 'relative',
            flex: '1 1 280px',
            maxWidth: '410px'
          }}
        >
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: searchFocused ? '#2563eb' : '#94a3b8',
              transition: 'color 0.2s ease'
            }}
          />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search guest name, phone, #WEB ref, room type..."
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '0.58rem 2.2rem 0.58rem 2.3rem',
              borderRadius: '10px',
              border: searchFocused ? '1px solid #3b82f6' : '1px solid #cbd5e1',
              boxShadow: searchFocused ? '0 0 0 3px rgba(59, 130, 246, 0.12)' : '0 1px 2px rgba(15, 23, 42, 0.03)',
              backgroundColor: '#ffffff',
              fontSize: '0.84rem',
              color: '#0f172a',
              outline: 'none',
              transition: 'border-color 0.2s ease, box-shadow 0.2s ease'
            }}
          />
          <AnimatePresence>
            {searchQuery && (
              <motion.button
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: '22px',
                  height: '22px',
                  borderRadius: '999px',
                  border: 'none',
                  backgroundColor: '#f1f5f9',
                  color: '#64748b',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer'
                }}
              >
                <X size={12} />
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Segmented Filter Tabs with layoutId spring indicator */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '4px',
            backgroundColor: '#f1f5f9',
            border: '1px solid #e2e8f0',
            borderRadius: '11px',
            flexWrap: 'wrap'
          }}
        >
          {statusTabs.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                style={{
                  position: 'relative',
                  padding: '0.42rem 0.78rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: active ? '#0f172a' : '#64748b',
                  fontSize: '0.78rem',
                  fontWeight: active ? 700 : 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'color 0.18s ease'
                }}
              >
                {active && (
                  <motion.span
                    layoutId="websiteStatusActivePill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: '8px',
                      backgroundColor: '#ffffff',
                      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.08), 0 0 0 1px rgba(15, 23, 42, 0.04)',
                      zIndex: 0
                    }}
                  />
                )}
                <span style={{ position: 'relative', zIndex: 1 }}>{tab.label}</span>
                <span
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    fontSize: '0.69rem',
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: '999px',
                    backgroundColor: active ? '#eff6ff' : '#e2e8f0',
                    color: active ? '#2563eb' : '#64748b'
                  }}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </motion.div>

      {/* Bookings Table Card */}
      <motion.div
        variants={itemVariants}
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          overflow: 'hidden',
          boxShadow: '0 4px 20px -4px rgba(15, 23, 42, 0.04), 0 1px 3px rgba(15, 23, 42, 0.03)'
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr
                style={{
                  backgroundColor: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  textAlign: 'left',
                  color: '#475569'
                }}
              >
                <th style={{ padding: '0.85rem 1.1rem', fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Booking Ref
                </th>
                <th style={{ padding: '0.85rem 1rem', fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Guest
                </th>
                <th style={{ padding: '0.85rem 1rem', fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Stay Dates
                </th>
                <th style={{ padding: '0.85rem 1rem', fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Room / Category
                </th>
                <th style={{ padding: '0.85rem 1rem', fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Amount
                </th>
                <th style={{ padding: '0.85rem 1rem', fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Status
                </th>
                <th style={{ padding: '0.85rem 1.1rem', fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right' }}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence mode="wait">
                {filteredBookings.length === 0 ? (
                  <motion.tr
                    key="empty-state"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                  >
                    <td colSpan={7} style={{ padding: '3.25rem 1.25rem', textAlign: 'center', color: '#64748b' }}>
                      <div
                        style={{
                          width: '52px',
                          height: '52px',
                          borderRadius: '14px',
                          backgroundColor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          margin: '0 auto 0.85rem',
                          color: '#94a3b8'
                        }}
                      >
                        <Globe size={24} />
                      </div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#1e293b', marginBottom: '0.3rem' }}>
                        {searchQuery || statusFilter !== 'ALL'
                          ? 'No matching website bookings'
                          : `No website bookings yet for ${propertyName}`}
                      </div>
                      <div style={{ fontSize: '0.8rem', maxWidth: '460px', margin: '0 auto', lineHeight: 1.5 }}>
                        {searchQuery || statusFilter !== 'ALL' ? (
                          'Try clearing your search term or switching to another status tab.'
                        ) : (
                          <>
                            Share or embed your Book Now link (<code>{bookingUrl}</code>) to receive direct reservations here.
                          </>
                        )}
                      </div>
                      <div style={{ marginTop: '1rem' }}>
                        {searchQuery || statusFilter !== 'ALL' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setStatusFilter('ALL');
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '0.45rem 0.9rem',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              backgroundColor: '#ffffff',
                              color: '#334155',
                              fontSize: '0.78rem',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            Reset Filters
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCopy('empty-link', bookingUrl, 'Booking link')}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '0.48rem 0.95rem',
                              borderRadius: '8px',
                              border: '1px solid #bfdbfe',
                              backgroundColor: '#eff6ff',
                              color: '#1d4ed8',
                              fontSize: '0.78rem',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            {copiedKey === 'empty-link' ? <Check size={14} /> : <Copy size={14} />}
                            <span>{copiedKey === 'empty-link' ? 'Booking Link Copied' : 'Copy Booking Link'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </motion.tr>
                ) : (
                  filteredBookings.map((res, idx) => {
                    const badge = getStatusBadgeStyle(res.status);
                    const guestName = res.primaryGuest?.name || res.guestName || 'Guest';
                    const guestPhone = res.primaryGuest?.phone || res.guestPhone || '';
                    const guestEmail = res.primaryGuest?.email || res.guestEmail || '';
                    const roomNum = res.roomNumber || res.allocatedRooms?.[0]?.roomNumber || '';
                    const roomType = res.roomTypeName || res.allocatedRooms?.[0]?.roomTypeName || 'Room';
                    const nights = res.nights || 1;
                    const avatar = getGuestAvatar(guestName);
                    const rowKey = res.id || res._firestoreDocId || res.bookingReference || idx;

                    return (
                      <motion.tr
                        key={rowKey}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.24, delay: Math.min(idx * 0.035, 0.25) }}
                        whileHover={{ backgroundColor: '#f8fafc' }}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          backgroundColor: '#ffffff'
                        }}
                      >
                        {/* Booking Ref */}
                        <td style={{ padding: '0.95rem 1.1rem', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              fontWeight: 700,
                              color: '#0f172a',
                              fontFamily: 'monospace',
                              fontSize: '0.82rem',
                              backgroundColor: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              padding: '2px 8px',
                              borderRadius: '6px'
                            }}
                          >
                            {res.bookingReference || `#${res.id}`}
                          </span>
                          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '4px', fontWeight: 500 }}>
                            Website Direct
                          </div>
                        </td>

                        {/* Guest with Avatar */}
                        <td style={{ padding: '0.95rem 1rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                            <div
                              style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '10px',
                                backgroundColor: avatar.bg,
                                color: avatar.color,
                                border: `1px solid ${avatar.border}`,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 700,
                                fontSize: '0.76rem',
                                flexShrink: 0
                              }}
                            >
                              {avatar.initials}
                            </div>
                            <div>
                              <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.86rem' }}>
                                {guestName}
                              </div>
                              <div
                                style={{
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  gap: '0.65rem',
                                  marginTop: '3px',
                                  fontSize: '0.73rem',
                                  color: '#64748b'
                                }}
                              >
                                {guestPhone && (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                    <Phone size={11} /> {guestPhone}
                                  </span>
                                )}
                                {guestEmail && (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                    <Mail size={11} /> {guestEmail}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Stay Dates */}
                        <td style={{ padding: '0.95rem 1rem', whiteSpace: 'nowrap' }}>
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              fontWeight: 600,
                              color: '#1e293b',
                              fontSize: '0.82rem'
                            }}
                          >
                            <Calendar size={13} color="#64748b" />
                            <span>{res.checkInDate}</span>
                            <ArrowRight size={12} color="#94a3b8" />
                            <span>{res.checkOutDate}</span>
                          </div>
                          <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '4px' }}>
                            {nights} {nights === 1 ? 'Night' : 'Nights'} • {res.adults || 1}A
                            {res.children ? `, ${res.children}C` : ''}
                          </div>
                        </td>

                        {/* Room / Category */}
                        <td style={{ padding: '0.95rem 1rem' }}>
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              fontWeight: 700,
                              color: '#0f172a',
                              fontSize: '0.82rem'
                            }}
                          >
                            <BedDouble size={13} color="#64748b" />
                            <span>{roomType}</span>
                          </div>
                          <div style={{ marginTop: '4px' }}>
                            {roomNum ? (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  fontSize: '0.71rem',
                                  fontWeight: 700,
                                  color: '#047857',
                                  backgroundColor: '#ecfdf5',
                                  border: '1px solid #a7f3d0',
                                  padding: '1px 7px',
                                  borderRadius: '999px'
                                }}
                              >
                                Room {roomNum}
                              </span>
                            ) : (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  fontSize: '0.71rem',
                                  fontWeight: 700,
                                  color: '#b45309',
                                  backgroundColor: '#fffbeb',
                                  border: '1px solid #fde68a',
                                  padding: '1px 7px',
                                  borderRadius: '999px'
                                }}
                              >
                                <AlertCircle size={10} />
                                Unassigned
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Amount */}
                        <td style={{ padding: '0.95rem 1rem', whiteSpace: 'nowrap' }}>
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '2px',
                              fontWeight: 800,
                              fontSize: '0.9rem',
                              color: '#0f172a'
                            }}
                          >
                            <IndianRupee size={13} />
                            <span>
                              {Number(res.totalAmount ?? res.advanceAmount ?? 0).toLocaleString('en-IN')}
                            </span>
                          </div>
                        </td>

                        {/* Status Badge */}
                        <td style={{ padding: '0.95rem 1rem', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '4px 10px',
                              borderRadius: '999px',
                              fontSize: '0.73rem',
                              fontWeight: 700,
                              backgroundColor: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`
                            }}
                          >
                            <span
                              style={{
                                width: '6px',
                                height: '6px',
                                borderRadius: '50%',
                                backgroundColor: badge.dot
                              }}
                            />
                            {badge.label}
                          </span>
                        </td>

                        {/* Actions */}
                        <td style={{ padding: '0.95rem 1.1rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '6px' }}>
                            {onSelectReservation && (
                              <motion.button
                                whileHover={{ y: -1, backgroundColor: '#f8fafc', borderColor: '#94a3b8' }}
                                whileTap={{ scale: 0.96 }}
                                type="button"
                                onClick={() => onSelectReservation(res)}
                                title="Open Folio"
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: '8px',
                                  border: '1px solid #cbd5e1',
                                  backgroundColor: '#ffffff',
                                  color: '#334155',
                                  fontSize: '0.75rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px'
                                }}
                              >
                                <CreditCard size={12} />
                                <span>Folio</span>
                              </motion.button>
                            )}

                            {onOpenVoucher && (
                              <motion.button
                                whileHover={{ y: -1, backgroundColor: '#f8fafc', borderColor: '#94a3b8' }}
                                whileTap={{ scale: 0.96 }}
                                type="button"
                                onClick={() => onOpenVoucher(res)}
                                title="View Booking Voucher"
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: '8px',
                                  border: '1px solid #cbd5e1',
                                  backgroundColor: '#ffffff',
                                  color: '#334155',
                                  fontSize: '0.75rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px'
                                }}
                              >
                                <FileText size={12} />
                                <span>Voucher</span>
                              </motion.button>
                            )}

                            {onEditReservation && (
                              <motion.button
                                whileHover={{ y: -1, backgroundColor: '#f8fafc', borderColor: '#94a3b8' }}
                                whileTap={{ scale: 0.96 }}
                                type="button"
                                onClick={() => onEditReservation(res)}
                                title="Edit / Assign Room"
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: '8px',
                                  border: '1px solid #cbd5e1',
                                  backgroundColor: '#ffffff',
                                  color: '#334155',
                                  fontSize: '0.75rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px'
                                }}
                              >
                                <Edit3 size={12} />
                                <span>Edit</span>
                              </motion.button>
                            )}
                          </div>
                        </td>
                      </motion.tr>
                    );
                  })
                )}
              </AnimatePresence>
            </tbody>
          </table>
        </div>

        {/* Footer Summary Bar */}
        {filteredBookings.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.7rem 1.1rem',
              backgroundColor: '#f8fafc',
              borderTop: '1px solid #e2e8f0',
              fontSize: '0.75rem',
              color: '#64748b',
              flexWrap: 'wrap',
              gap: '0.5rem'
            }}
          >
            <span>
              Showing <strong style={{ color: '#0f172a' }}>{filteredBookings.length}</strong> of{' '}
              <strong style={{ color: '#0f172a' }}>{websiteBookings.length}</strong> direct website bookings
            </span>
            <span>Property scoped: <code>{activePropertyId}</code></span>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}