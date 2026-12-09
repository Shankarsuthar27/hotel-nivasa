import React, { useState, useMemo } from 'react';
import { Home, Search, ArrowLeft, Star, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { initialGuests } from '../../data/initialPmsData.js';
import { pmsStore } from '../../services/pmsStore';
import './guests.css';

function normalizeValidEmail(val) {
  const s = String(val || '').trim().toLowerCase();
  if (!s || s === '-' || s === '—' || s === 'n/a' || s === 'na' || s === 'none' || s === 'null') return '';
  if (!s.includes('@') || !s.includes('.')) return '';
  return s;
}

function normalizeValidPhoneTail(val) {
  const digits = String(val || '').replace(/\D/g, '');
  if (digits.length < 7) return '';
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function normalizeGuestName(val) {
  return String(val || '')
    .toLowerCase()
    .replace(/\b(mr|mrs|ms|miss|dr|prof)\.?\s+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats date into exact OTAL format: "Day DD, Mon YYYY" (e.g. "Mon 02, Nov 2026")
 */
function formatStayDate(dateStr) {
  if (!dateStr || dateStr === '—') return '—';
  if (typeof dateStr === 'string' && dateStr.includes(',')) return dateStr;

  const clean = String(dateStr).split(' ')[0].split('T')[0];
  const parts = clean.split('-').map(Number);
  if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
    const [y, m, d] = parts;
    const dt = new Date(y, m - 1, d);
    if (!isNaN(dt.getTime())) {
      const dayName = DAYS[dt.getDay()];
      const dd = String(d).padStart(2, '0');
      const mon = MONTHS[m - 1];
      return `${dayName} ${dd}, ${mon} ${y}`;
    }
  }

  const dt = new Date(dateStr);
  if (!isNaN(dt.getTime())) {
    const dayName = DAYS[dt.getDay()];
    const dd = String(dt.getDate()).padStart(2, '0');
    const mon = MONTHS[dt.getMonth()];
    const y = dt.getFullYear();
    return `${dayName} ${dd}, ${mon} ${y}`;
  }

  return String(dateStr);
}

/**
 * Maps status code to label and pill CSS class
 */
function getStatusDisplay(status) {
  const s = String(status || '').toLowerCase().trim();
  if (s === 'in_house' || s === 'checked_in') {
    return { label: 'In-House', className: 'in-house' };
  }
  if (s === 'checked_out') {
    return { label: 'Checked Out', className: 'checked-out' };
  }
  if (s === 'cancelled' || s === 'canceled') {
    return { label: 'Cancelled', className: 'cancelled' };
  }
  if (s === 'no_show' || s === 'noshow') {
    return { label: 'No Show', className: 'no-show' };
  }
  if (s === 'confirmed') {
    return { label: 'Confirmed', className: 'confirmed' };
  }
  return { label: status || '—', className: 'confirmed' };
}

export default function GuestCrmView({
  reservations = [],
  onShowToast
}) {
  const [selectedGuest, setSelectedGuest] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'in_house' | 'checked_out' | 'confirmed' | 'vip'
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Build the complete guests list by combining initial registered guest profiles
  // and dynamically mapping their stay history from PMS reservations
  const allGuests = useMemo(() => {
    // Map each reservation to a standardized stay history object
    const mapReservationToStay = (r) => {
      const bookingIdClean = r.bookingReference
        ? r.bookingReference.replace('#', '')
        : (r.id ? r.id.toUpperCase() : 'RES_1');
      const bookingIdFormatted = '#' + bookingIdClean;

      const inDate = formatStayDate(r.checkInDate || '2026-11-12');
      const outDate = formatStayDate(r.checkOutDate || '2026-11-13');
      const stayDatesDisplay = `${inDate} → ${outDate}`;
      const nightsCount = Number(r.nights) || 1;
      const nightsDisplay = `${nightsCount} ${nightsCount === 1 ? 'Night' : 'Nights'}`;

      const { label: statusLabel, className: statusClass } = getStatusDisplay(r.status);
      const groupRooms = Array.isArray(r.allocatedRooms) && r.allocatedRooms.length > 0
        ? r.allocatedRooms
        : (Array.isArray(r.configuredRooms) ? r.configuredRooms : []);
      const groupRoomNums = groupRooms
        .map((gr) => String(gr?.roomNumber || (gr?.roomId ? String(gr.roomId).replace(/^rm_/, '') : '')).trim())
        .filter((n) => n && n.toLowerCase() !== 'unassigned');
      const roomNum = groupRoomNums.length > 1
        ? groupRoomNums.join(', ')
        : (r.roomNumber || (r.roomId && r.roomId !== 'unassigned' ? String(r.roomId).replace(/^rm_/, '') : ''));
      const roomTypeName = r.roomTypeName || r.roomType || groupRooms[0]?.roomTypeName || '';

      return {
        id: r.id,
        bookingId: bookingIdFormatted,
        bookingIdClean,
        roomNumber: roomNum,
        roomTypeName,
        checkInDate: r.checkInDate,
        checkOutDate: r.checkOutDate,
        stayDatesDisplay,
        nights: nightsCount,
        nightsDisplay,
        status: r.status,
        statusLabel,
        statusClass,
        rawRes: r
      };
    };

    const sortStays = (staysList) => {
      const getWeight = (status) => {
        const s = String(status || '').toLowerCase().replace(/[\s-]/g, '_');
        if (s === 'in_house' || s === 'checked_in') return 1;
        if (s === 'confirmed' || s === 'expected' || s === 'arriving') return 2;
        if (s === 'checked_out') return 3;
        return 4;
      };
      return [...staysList].sort((a, b) => {
        const wDiff = getWeight(a.status) - getWeight(b.status);
        if (wDiff !== 0) return wDiff;
        const dateA = String(a.checkInDate || '');
        const dateB = String(b.checkInDate || '');
        return dateB.localeCompare(dateA);
      });
    };

    // 1. Process base registered profiles matching initialGuests
    const baseGuests = pmsStore.isLegacyPrimaryProperty() ? (initialGuests || []) : [];
    const registered = baseGuests.map((base) => {
      let stays = [];

      // Find matching reservations specified in reservationIds
      if (Array.isArray(base.reservationIds) && base.reservationIds.length > 0) {
        base.reservationIds.forEach((targetId) => {
          const found = reservations.find(
            (r) => r.id === targetId || r.bookingReference === targetId || r.bookingReference === `#${targetId}`
          );
          if (found) {
            stays.push(mapReservationToStay(found));
          }
        });
      }

      // Also attach any other live reservation matching this guest's valid email, valid phone, or exact name (when no email/phone)
      reservations.forEach((r) => {
        if (stays.some((s) => s.id === r.id)) return;

        const rEmail = normalizeValidEmail(r.primaryGuest?.email || r.guestEmail);
        const rPhoneTail = normalizeValidPhoneTail(r.primaryGuest?.phone || r.primaryGuest?.mobile || r.guestPhone);
        const rName = normalizeGuestName(r.primaryGuest?.name || r.guestName);

        const bEmail = normalizeValidEmail(base.email);
        const bPhoneTail = normalizeValidPhoneTail(base.phone);
        const bName = normalizeGuestName(base.name);

        const matchEmail = Boolean(rEmail && bEmail && rEmail === bEmail);
        const matchPhone = Boolean(rPhoneTail && bPhoneTail && rPhoneTail === bPhoneTail);
        const matchName = Boolean(!rEmail && !rPhoneTail && rName && bName && rName === bName);

        if (matchEmail || matchPhone || matchName) {
          stays.push(mapReservationToStay(r));
        }
      });

      // Sort stays so in-house (checked-in) stays come first, then confirmed, then checked-out
      stays = sortStays(stays);

      // Active stay is the primary stay displayed in the table (stays[0])
      const activeStay = stays.length > 0 ? stays[0] : null;

      // Allow live updates to guest contact info from their latest reservation if modified
      const currentGuestData = activeStay?.rawRes?.primaryGuest;
      const displayName = currentGuestData?.name || base.name;
      const rawDispEmail = currentGuestData?.email || base.email;
      const displayEmail = normalizeValidEmail(rawDispEmail) ? rawDispEmail.trim() : '—';
      const displayPhone = currentGuestData?.phone || base.phone;

      return {
        ...base,
        name: displayName,
        email: displayEmail,
        phone: displayPhone,
        birthDateDisplay: formatStayDate(base.birthDate),
        addedOnDisplay: formatStayDate(base.addedOn),
        stays,
        activeStay
      };
    });

    // 2. Discover newly created guests from all other PMS reservations
    const handledResIds = new Set(
      registered.flatMap((g) => g.stays.map((s) => s.id))
    );

    const otherReservations = reservations.filter((r) => !handledResIds.has(r.id));
    const dynamicList = [];

    otherReservations.forEach((r) => {
      const g = r.primaryGuest || {};
      const gName = (g.name || `${g.title || ''} ${g.firstName || ''} ${g.lastName || ''}`.trim() || r.guestName || '').trim();
      if (!gName) return;

      const gEmail = normalizeValidEmail(g.email || r.guestEmail);
      const gPhoneTail = normalizeValidPhoneTail(g.phone || g.mobile || r.guestPhone);
      const gNameNorm = normalizeGuestName(gName);

      let existing = dynamicList.find((item) => {
        if (gEmail && item._email && item._email === gEmail) return true;
        if (gPhoneTail && item._phoneTail && item._phoneTail === gPhoneTail) return true;
        if (!gEmail && !gPhoneTail && item._nameNorm === gNameNorm) return true;
        return false;
      });

      if (!existing) {
        const addedRaw = r.bookingDate || r.createdAt || r.checkInDate || '';
        existing = {
          id: `gst_dyn_${r.id}`,
          _email: gEmail,
          _phoneTail: gPhoneTail,
          _nameNorm: gNameNorm,
          name: gName,
          email: gEmail || '—',
          phone: (g.phone || g.mobile || r.guestPhone || '').trim() || '—',
          gender: g.gender || '—',
          guestType: g.guestType || 'Adult',
          nationality: g.nationality || g.country || 'India',
          birthDate: g.birthDate || null,
          birthDateDisplay: formatStayDate(g.birthDate),
          addedOn: addedRaw,
          addedOnDisplay: formatStayDate(addedRaw),
          isVIP: Boolean(r.isVIP || g.isVIP),
          stays: []
        };
        dynamicList.push(existing);
      } else {
        if (existing.email === '—' && gEmail) existing.email = gEmail;
        if (existing.phone === '—' && (g.phone || g.mobile || r.guestPhone)) existing.phone = (g.phone || g.mobile || r.guestPhone).trim();
        if (r.isVIP || g.isVIP) existing.isVIP = true;
      }

      existing.stays.push(mapReservationToStay(r));
    });

    const activeGuests = registered.filter((g) => g.stays.length > 0);

    dynamicList.forEach((dyn) => {
      dyn.stays = sortStays(dyn.stays);
      dyn.activeStay = dyn.stays.length > 0 ? dyn.stays[0] : null;
      activeGuests.push(dyn);
    });

    const statusRank = (s) => {
      const n = String(s || '').toLowerCase().replace(/[\s-]/g, '_');
      if (n === 'in_house' || n === 'checked_in') return 1;
      if (n === 'confirmed') return 2;
      if (n === 'checked_out') return 3;
      return 4;
    };

    return activeGuests.sort((a, b) => {
      const rDiff = statusRank(a.activeStay?.status) - statusRank(b.activeStay?.status);
      if (rDiff !== 0) return rDiff;
      return String(b.activeStay?.checkInDate || '').localeCompare(String(a.activeStay?.checkInDate || ''));
    });
  }, [reservations]);

  // Counts by Status
  const counts = useMemo(() => {
    let all = allGuests.length;
    let inHouse = 0;
    let checkedOut = 0;
    let confirmed = 0;
    let vip = 0;

    allGuests.forEach((g) => {
      const activeSt = (g.activeStay?.status || '').toLowerCase().replace(/[\s-]/g, '_');
      const hasInHouse =
        activeSt === 'in_house' ||
        activeSt === 'checked_in' ||
        g.stays?.some((s) => s.status === 'in_house' || s.status === 'checked_in');
      const hasCheckedOut =
        activeSt === 'checked_out' ||
        g.stays?.some((s) => s.status === 'checked_out');
      const hasConfirmed =
        activeSt === 'confirmed' ||
        g.stays?.some((s) => s.status === 'confirmed');

      if (hasInHouse) inHouse++;
      if (hasCheckedOut) checkedOut++;
      if (hasConfirmed) confirmed++;
      if (g.isVIP) vip++;
    });

    return { all, inHouse, checkedOut, confirmed, vip };
  }, [allGuests]);

  // Search & Status filter
  const filteredGuests = useMemo(() => {
    let list = allGuests;

    if (statusFilter === 'in_house') {
      list = list.filter((g) => {
        const activeSt = (g.activeStay?.status || '').toLowerCase().replace(/[\s-]/g, '_');
        return (
          activeSt === 'in_house' ||
          activeSt === 'checked_in' ||
          g.stays?.some((s) => s.status === 'in_house' || s.status === 'checked_in')
        );
      });
    } else if (statusFilter === 'checked_out') {
      list = list.filter((g) => {
        const activeSt = (g.activeStay?.status || '').toLowerCase().replace(/[\s-]/g, '_');
        return (
          activeSt === 'checked_out' ||
          g.stays?.some((s) => s.status === 'checked_out')
        );
      });
    } else if (statusFilter === 'confirmed') {
      list = list.filter((g) => {
        const activeSt = (g.activeStay?.status || '').toLowerCase().replace(/[\s-]/g, '_');
        return activeSt === 'confirmed' || g.stays?.some((s) => s.status === 'confirmed');
      });
    } else if (statusFilter === 'vip') {
      list = list.filter((g) => g.isVIP);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (g) =>
          (g.name && g.name.toLowerCase().includes(q)) ||
          (g.email && g.email.toLowerCase().includes(q)) ||
          (g.phone && g.phone.toLowerCase().includes(q)) ||
          g.stays?.some(
            (s) =>
              (s.bookingId && s.bookingId.toLowerCase().includes(q)) ||
              (s.roomNumber && s.roomNumber.toLowerCase().includes(q)) ||
              (s.roomTypeName && s.roomTypeName.toLowerCase().includes(q))
          )
      );
    }

    return list;
  }, [allGuests, statusFilter, searchQuery]);

  // Keep selected guest synced with live reservations
  const liveSelectedGuest = useMemo(() => {
    if (!selectedGuest) return null;
    return allGuests.find((g) => g.id === selectedGuest.id) || selectedGuest;
  }, [selectedGuest, allGuests]);

  // Pagination calculation
  const totalResults = filteredGuests.length;
  const totalPages = Math.max(1, Math.ceil(totalResults / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalResults);
  const currentGuests = filteredGuests.slice(startIndex, endIndex);

  return (
    <div className="guests-page-container">
      {/* 1. Top Header Bar matching OTAL PMS */}
      <header className="guests-top-header">
        <div className="guests-breadcrumbs">
          <span className="crumb-home-icon">
            <Home size={14} />
          </span>
          <span className="crumb-link" onClick={() => setSelectedGuest(null)}>
            PMS
          </span>
          <span className="crumb-sep">&gt;</span>
          <span
            className={selectedGuest ? 'crumb-link' : 'crumb-current'}
            onClick={() => setSelectedGuest(null)}
          >
            Guests
          </span>
          {selectedGuest && (
            <>
              <span className="crumb-sep">&gt;</span>
              <span className="crumb-current">Guest Details</span>
            </>
          )}
        </div>
      </header>

      {/* 2. Main Content Body */}
      {!selectedGuest ? (
        /* =====================================================================
           VIEW A: Guests List Table (Matching media_1794028040709_f689d485.png)
           ===================================================================== */
        <div className="guests-list-content">
          {/* Top Filter Tabs & Search Row */}
          <div className="guests-filter-tabs-row">
            <div className="guests-filter-tabs">
              <button
                type="button"
                className={`guests-filter-tab ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('all');
                  setCurrentPage(1);
                }}
              >
                <span>All Guests</span>
                <span className="guests-filter-count">{counts.all}</span>
              </button>

              <button
                type="button"
                className={`guests-filter-tab ${statusFilter === 'in_house' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('in_house');
                  setCurrentPage(1);
                }}
              >
                <span className="status-dot in-house" />
                <span>Checked In ({counts.inHouse})</span>
              </button>

              <button
                type="button"
                className={`guests-filter-tab ${statusFilter === 'checked_out' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('checked_out');
                  setCurrentPage(1);
                }}
              >
                <span className="status-dot checked-out" />
                <span>Checked Out ({counts.checkedOut})</span>
              </button>

              <button
                type="button"
                className={`guests-filter-tab ${statusFilter === 'confirmed' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('confirmed');
                  setCurrentPage(1);
                }}
              >
                <span>Confirmed ({counts.confirmed})</span>
              </button>

              <button
                type="button"
                className={`guests-filter-tab ${statusFilter === 'vip' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('vip');
                  setCurrentPage(1);
                }}
              >
                <Star size={11} color="#d97706" />
                <span>VIP ({counts.vip})</span>
              </button>
            </div>

            <div className="guests-search-wrapper">
              <Search size={15} className="guests-search-icon" />
              <input
                type="text"
                className="guests-search-input"
                placeholder="Search name, phone, booking, room..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                  title="Clear search"
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 'none',
                    background: 'transparent',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    padding: '2px'
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Table Container */}
          <div className="guests-table-wrapper">
            <table className="guests-table">
              <thead>
                <tr>
                  <th style={{ width: '22%' }}>Guest Name</th>
                  <th style={{ width: '22%' }}>Email / Phone</th>
                  <th style={{ width: '14%' }}>Booking ID</th>
                  <th style={{ width: '24%' }}>Check-in &mdash; Check-out</th>
                  <th style={{ width: '7%' }}>Nights</th>
                  <th style={{ width: '11%' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {currentGuests.map((guest) => {
                  const stay = guest.activeStay;

                  return (
                    <tr
                      key={guest.id}
                      onClick={() => setSelectedGuest(guest)}
                      title="Click to view full guest details and stay history"
                    >
                      {/* Column 1: Guest Name (+ optional VIP badge) */}
                      <td>
                        <div className="guest-name-cell">
                          <span className="guest-name-text">{guest.name}</span>
                          {guest.isVIP && (
                            <span className="guest-vip-pill">
                              <Star size={11} color="#d97706" strokeWidth={1.8} />
                              <span>VIP</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Column 2: Email / Phone */}
                      <td>
                        <div className="guest-email-text">{guest.email || '—'}</div>
                        <div className="guest-phone-text">{guest.phone || '—'}</div>
                      </td>

                      {/* Column 3: Booking ID & Room */}
                      <td>
                        {stay ? (
                          <div>
                            <span className="guest-booking-id">{stay.bookingId}</span>
                            {stay.roomNumber && (
                              <span style={{ display: 'block', fontSize: '11px', color: '#64748b', fontWeight: 600 }}>
                                {stay.roomTypeName ? `${stay.roomTypeName} · ` : ''}Rm {stay.roomNumber}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="guest-dash">&mdash;</span>
                        )}
                      </td>

                      {/* Column 4: Check-in → Check-out */}
                      <td>
                        {stay ? (
                          <span className="guest-dates-text">{stay.stayDatesDisplay}</span>
                        ) : (
                          <span className="guest-dash">&mdash;</span>
                        )}
                      </td>

                      {/* Column 5: Nights */}
                      <td>
                        {stay ? (
                          <span className="guest-nights-text">{stay.nights}</span>
                        ) : (
                          <span className="guest-dash">&mdash;</span>
                        )}
                      </td>

                      {/* Column 6: Status */}
                      <td>
                        {stay ? (
                          <span className={`guest-status-badge ${stay.statusClass}`}>
                            {stay.statusLabel}
                          </span>
                        ) : (
                          <span className="guest-dash">&mdash;</span>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {currentGuests.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '36px 20px', color: '#94a3b8' }}>
                      {searchQuery.trim()
                        ? `No guests found matching "${searchQuery}"`
                        : 'No guests found for this filter.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="guests-pagination-row">
            <div className="guests-count-info">
              Showing <strong>{totalResults > 0 ? startIndex + 1 : 0}&ndash;{endIndex}</strong> of <strong>{totalResults}</strong> results
            </div>

            <div className="guests-pagination-controls">
              <button
                type="button"
                className="pagination-arrow-btn"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                aria-label="Previous Page"
              >
                <ChevronLeft size={14} />
              </button>

              <button type="button" className="pagination-page-btn">
                {safePage} / {totalPages}
              </button>

              <button
                type="button"
                className="pagination-arrow-btn"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                aria-label="Next Page"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* =====================================================================
           VIEW B: Guest Details Subview (Matching media_1794028053677_683ad890.png)
           ===================================================================== */
        <div className="guest-details-content">
          {/* Back Navigation Button */}
          <button
            type="button"
            className="guest-back-btn"
            onClick={() => setSelectedGuest(null)}
            title="Back to Guests Directory"
            aria-label="Back to Guests"
          >
            <ArrowLeft size={18} />
          </button>

          {/* CARD 1: Guest Information */}
          <div className="guest-info-card">
            <div className="guest-card-header">
              <h2 className="guest-card-title">Guest Information</h2>
              <p className="guest-card-subtitle">Detailed contact and profile details.</p>
            </div>

            <div className="guest-name-cell" style={{ margin: '20px 0 16px 0' }}>
              <span className="guest-primary-name" style={{ margin: 0 }}>
                {liveSelectedGuest.name}
              </span>
              {liveSelectedGuest.isVIP && (
                <span className="guest-vip-pill">
                  <Star size={11} color="#d97706" strokeWidth={1.8} />
                  <span>VIP</span>
                </span>
              )}
            </div>

            <div className="guest-details-list">
              <div className="guest-detail-row">
                <span className="guest-detail-label">Email Address</span>
                <span className="guest-detail-value">{liveSelectedGuest.email || '—'}</span>
              </div>

              <div className="guest-detail-row">
                <span className="guest-detail-label">Phone Number</span>
                <span className="guest-detail-value">{liveSelectedGuest.phone || '—'}</span>
              </div>

              <div className="guest-detail-row">
                <span className="guest-detail-label">Gender</span>
                <span className="guest-detail-value">{liveSelectedGuest.gender || '—'}</span>
              </div>

              <div className="guest-detail-row">
                <span className="guest-detail-label">Guest Type</span>
                <span className="guest-detail-value">{liveSelectedGuest.guestType || 'Adult'}</span>
              </div>

              <div className="guest-detail-row">
                <span className="guest-detail-label">Nationality</span>
                <span className="guest-detail-value">{liveSelectedGuest.nationality || '—'}</span>
              </div>

              <div className="guest-detail-row">
                <span className="guest-detail-label">Date of Birth</span>
                <span className="guest-detail-value">{liveSelectedGuest.birthDateDisplay || '—'}</span>
              </div>

              <div className="guest-detail-row">
                <span className="guest-detail-label">Added on</span>
                <span className="guest-detail-value">{liveSelectedGuest.addedOnDisplay || '—'}</span>
              </div>
            </div>
          </div>

          {/* CARD 2: Stay History */}
          <div className="guest-stay-card">
            <div className="guest-card-header">
              <h2 className="guest-card-title">Stay History</h2>
              <p className="guest-card-subtitle">All past and current reservation stays.</p>
            </div>

            {liveSelectedGuest.stays && liveSelectedGuest.stays.length > 0 ? (
              <table className="stay-history-table">
                <thead>
                  <tr>
                    <th style={{ width: '60%' }}>Stay Dates &amp; Duration</th>
                    <th style={{ width: '20%' }}>Booking ID</th>
                    <th style={{ width: '20%' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {liveSelectedGuest.stays.map((stay) => (
                    <tr key={stay.id}>
                      {/* Stay Dates & Duration */}
                      <td>
                        <div className="stay-dates-text">{stay.stayDatesDisplay}</div>
                        <div className="stay-duration-text">{stay.nightsDisplay}</div>
                      </td>

                      {/* Booking ID */}
                      <td>
                        <span className="stay-booking-id">{stay.bookingIdClean}</span>
                      </td>

                      {/* Status */}
                      <td>
                        <span className={`guest-status-badge ${stay.statusClass}`}>
                          {stay.statusLabel}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="stay-history-empty">
                All past and current reservation stays will appear here once bookings are created.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
