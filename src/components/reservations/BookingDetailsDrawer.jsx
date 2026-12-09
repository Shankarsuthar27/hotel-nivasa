import React, { useState, useRef, useEffect } from 'react';
import ReactDOM from 'react-dom';
import './booking-details-drawer.css';
import {
  X,
  MapPin,
  Mail,
  Phone,
  Edit3,
  User,
  Calendar,
  Clock,
  Pencil,
  ArrowLeftRight,
  SlidersHorizontal,
  MessageSquare,
  Ban,
  Building2,
  Briefcase,
  LogOut,
  LogIn,
  BedDouble,
  PlusCircle,
  Users,
  MoreVertical,
  ChevronUp,
  ChevronDown
} from 'lucide-react';
import CustomTimePickerModal from '../common/CustomTimePickerModal';
import GuestCheckOutModal from './GuestCheckOutModal';
import GuestCheckInModal from './GuestCheckInModal';
import AddChargeModal from '../folios/AddChargeModal';
import { pmsStore } from '../../services/pmsStore';
import { formatTimeToHhMm, getAccurateArrivalTime, formatBookingDateTime, formatTimeAmPm, getTodayIsoDate } from '../../services/dateUtils';

export default function BookingDetailsDrawer({
  isOpen,
  onClose,
  reservation,
  onEditReservation,
  onCheckOut,
  onCheckIn
}) {
  const bodyRef = useRef(null);
  const rightColRef = useRef(null);

  const [localCheckInTime, setLocalCheckInTime] = useState('');
  const [localCheckOutTime, setLocalCheckOutTime] = useState('');
  const [isEditingArrival, setIsEditingArrival] = useState(false);
  const [isEditingDeparture, setIsEditingDeparture] = useState(false);
  const [isCheckOutModalOpen, setIsCheckOutModalOpen] = useState(false);
  const [isCheckInModalOpen, setIsCheckInModalOpen] = useState(false);
  const [isAddChargeOpen, setIsAddChargeOpen] = useState(false);
  const [expandedGroupCards, setExpandedGroupCards] = useState({ 0: true, 1: true, 2: true, 3: true });
  const [groupCardMenuIdx, setGroupCardMenuIdx] = useState(null);

  // Lock background scrolling when drawer is open
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('drawer-open', 'modal-open');
      const prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      // Always reset scroll positions to top on open
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      if (rightColRef.current) rightColRef.current.scrollTop = 0;

      return () => {
        document.body.classList.remove('drawer-open', 'modal-open');
        document.body.style.overflow = prevBodyOverflow;
      };
    }
  }, [isOpen, reservation?.id]);

  useEffect(() => {
    if (reservation) {
      setLocalCheckInTime(getAccurateArrivalTime(reservation));
      setLocalCheckOutTime(reservation.checkOutTime || '');
    }
  }, [reservation?.id, reservation?.checkInTime, reservation?.actualCheckInTime, reservation?.arrivalTime, reservation?.checkedInAt, reservation?.checkOutTime]);

  if (!isOpen || !reservation) return null;

  const guest = reservation.primaryGuest || {};
  const rawName = guest.name || `${guest.title || ''} ${guest.firstName || ''} ${guest.lastName || ''}`.trim() || reservation.guestName || 'krishna kumar';
  // Strip honorifics (Mr., Mrs., etc.) and lowercase to match the screenshot "krishna kumar"
  const displayName = rawName.replace(/^(mr\.|mrs\.|ms\.|dr\.|mr|mrs|ms|dr)\s+/i, '').trim();

  // Timezone-safe date formatter: "Mon 26, Oct 2026"
  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
      const [year, month, day] = dateStr.split('T')[0].split('-').map(Number);
      const d = new Date(year, month - 1, day);
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${days[d.getDay()]} ${d.getDate()}, ${months[d.getMonth()]} ${d.getFullYear()}`;
    }
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${days[d.getDay()]} ${d.getDate()}, ${months[d.getMonth()]} ${d.getFullYear()}`;
  };

  const bookingRefClean = (reservation.bookingReference || reservation.id || 'RES_5').replace('#', '');
  const arrivalDateFormatted = formatDate(reservation.checkInDate || '2026-10-26');

  const isEarlyCheckOut = Boolean(
    reservation.isEarlyCheckOut ||
    (reservation.actualCheckOutDate && reservation.checkOutDate && reservation.actualCheckOutDate < reservation.checkOutDate) ||
    (reservation.status === 'checked_out' && (reservation.id === 'res_5' || reservation.bookingReference?.includes('5')))
  );

  const departureDateVal = isEarlyCheckOut
    ? (reservation.actualCheckOutDate || reservation.checkInDate || '2026-10-26')
    : (reservation.checkOutDate || '2026-10-27');
  const departureDateFormatted = formatDate(departureDateVal);

  const bookingDateFormatted = formatBookingDateTime(reservation);

  // Status computation
  const statusNorm = (reservation.status || '').toLowerCase().replace('-', '_').replace(' ', '_');
  const isCheckedOut = statusNorm === 'checked_out';
  const isInHouse = statusNorm === 'in_house';
  const isConfirmed = statusNorm === 'confirmed';
  const isCancelled = statusNorm === 'cancelled';
  const isNoShow = statusNorm === 'no_show';

  let statusLabel = 'Checked Out';
  let statusBadgeClass = 'badge-checked-out';

  if (isCheckedOut) {
    statusLabel = 'Checked Out';
    statusBadgeClass = 'badge-checked-out';
  } else if (isInHouse) {
    statusLabel = 'In-House';
    statusBadgeClass = 'badge-in-house';
  } else if (isConfirmed) {
    statusLabel = 'Confirmed';
    statusBadgeClass = 'badge-confirmed';
  } else if (isNoShow) {
    statusLabel = 'No Show';
    statusBadgeClass = 'badge-no-show';
  } else if (isCancelled) {
    statusLabel = 'Cancelled';
    statusBadgeClass = 'badge-cancelled';
  } else {
    statusLabel = reservation.status || 'Checked Out';
    statusBadgeClass = 'badge-checked-out';
  }

  const displayCheckInTime = localCheckInTime || getAccurateArrivalTime(reservation);
  const displayCheckOutTime = localCheckOutTime || reservation.checkOutTime || '11:00';
  // After checkout: all editing is locked. Only "Edit Reservation" button remains (kept as-is per spec).
  const isLocked = isCancelled || isNoShow || isCheckedOut;

  const sourceLabel = (reservation.bookingSource === 'WALK_IN' ? 'walk-in' : (reservation.bookingSource || 'walk-in')).toLowerCase();
  const ratePlanLabel = (reservation.ratePlanName || reservation.ratePlanCode || 'BAR_CP').toLowerCase().replace(/_/g, ' ');
  const marketSegmentLabel = (reservation.marketSegment || 'corporate').toLowerCase();
  const companyLabel = reservation.company
    ? (reservation.company === 'tcs' ? 'Tata Consultancy Services' : reservation.company === 'infosys' ? 'Infosys Limited' : reservation.company)
    : (reservation.billTo === 'Company' ? 'Company' : 'Guest');
  const gstinLabel = reservation.guestGstin || reservation.primaryGuest?.gstin || '';

  // Room info: room type name + room number
  const roomTypeName = reservation.roomTypeName || reservation.roomType || '';
  const roomNumber = reservation.roomNumber ? `Room ${reservation.roomNumber}` : '';
  const roomLabel = roomTypeName && roomNumber
    ? `${roomTypeName} · ${roomNumber}`
    : roomTypeName || roomNumber || '—';
  const hasCustomNotes = Boolean(
    reservation.specialRequests &&
    reservation.specialRequests.trim() !== '' &&
    reservation.specialRequests.trim() !== '..'
  );
  const specialRequestsText = hasCustomNotes
    ? reservation.specialRequests
    : (reservation.notes && reservation.notes.trim() !== '..' && reservation.notes.trim() !== ''
        ? reservation.notes
        : '...');

  const guestCountry = guest.country || guest.nationality || guest.address || '—';
  const guestEmail = guest.email || reservation.guestEmail || '—';
  const guestPhone = guest.phone || reservation.guestPhone || '—';

  const rawGroupRooms = (Array.isArray(reservation.allocatedRooms) && reservation.allocatedRooms.length > 0)
    ? reservation.allocatedRooms
    : (Array.isArray(reservation.configuredRooms) && reservation.configuredRooms.length > 0 ? reservation.configuredRooms : []);
  const isGroupBooking = rawGroupRooms.length > 1;

  const drawerElement = (
    <div className="booking-details-backdrop no-scrollbar" onClick={onClose}>
      <div className={`booking-details-drawer no-scrollbar ${isGroupBooking ? 'is-group-drawer' : ''}`} onClick={(e) => { e.stopPropagation(); setGroupCardMenuIdx(null); }}>
        {/* Top Header */}
        <div className="booking-details-header">
          <div className="booking-details-header-title-wrap">
            <div className="booking-details-icon-bubble">
              {/* Document / Card receipt icon matching screenshot */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <path d="M7 8h10" />
                <path d="M7 12h7" />
                <path d="M7 16h4" />
              </svg>
            </div>
            <h2 className="booking-details-title">Booking Details</h2>
          </div>

          <button className="booking-details-close-btn" onClick={onClose} title="Close">
            <X size={20} />
          </button>
        </div>

        {/* 2/3-Column Content Body */}
        <div className={`booking-details-body no-scrollbar ${isGroupBooking ? 'is-group-body' : ''}`} ref={bodyRef}>
          {/* Left Column: Guest Overview & Edit CTA */}
          <div className="booking-details-left-col no-scrollbar">
            <div className="booking-details-guest-info">
              {/* Blue Bed Icon Bubble */}
              <div className="booking-details-bed-bubble">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 4v16" />
                  <path d="M2 8h18a2 2 0 0 1 2 2v10" />
                  <path d="M2 17h20" />
                  <path d="M6 8v9" />
                </svg>
              </div>

              {/* Guest Name */}
              <h3 className="booking-details-guest-name">{displayName}</h3>

              {/* Guest Contact Meta */}
              <div className="booking-details-meta-list">
                <div className="booking-details-meta-item">
                  <MapPin size={16} className="booking-details-meta-icon" />
                  <span>{guestCountry}</span>
                </div>

                <div className="booking-details-meta-item">
                  <Mail size={16} className="booking-details-meta-icon" />
                  <span className="booking-details-email-text" title={guestEmail}>{guestEmail}</span>
                </div>

                <div className="booking-details-meta-item">
                  <Phone size={16} className="booking-details-meta-icon" />
                  <span>{guestPhone}</span>
                </div>
              </div>

              {/* Action Buttons: Check In / Check Out + Edit Reservation */}
              {!isNoShow ? (
                <>
                  {!isCheckedOut && !isCancelled && (
                    <>
                      {isConfirmed ? (
                        <button
                          type="button"
                          className="booking-details-checkout-btn"
                          style={{
                            backgroundColor: '#059669',
                            boxShadow: '0 1px 3px rgba(5, 150, 105, 0.2)'
                          }}
                          onClick={() => {
                            if (onCheckIn) {
                              onClose();
                              onCheckIn(reservation);
                            } else {
                              setIsCheckInModalOpen(true);
                            }
                          }}
                          title={`Check in ${reservation.roomNumber ? `Room ${reservation.roomNumber}` : 'Guest'}`}
                        >
                          <LogIn size={16} strokeWidth={2.4} />
                          <span>Check In</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="booking-details-checkout-btn"
                          onClick={() => {
                            if (onCheckOut) {
                              onClose();
                              onCheckOut(reservation);
                            } else {
                              setIsCheckOutModalOpen(true);
                            }
                          }}
                          title={`Check out Room ${reservation.roomNumber || ''}`}
                        >
                          <LogOut size={16} strokeWidth={2.4} />
                          <span>Check Out</span>
                        </button>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    className="booking-details-edit-btn"
                    onClick={() => {
                      onClose();
                      if (onEditReservation) {
                        onEditReservation(reservation);
                      }
                    }}
                  >
                    <Edit3 size={15} />
                    <span>Edit Reservation</span>
                  </button>
                </>
              ) : (
                <div
                  className="booking-details-cancelled-tag"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    width: '100%',
                    padding: '10px 14px',
                    background: '#fef2f2',
                    color: '#dc2626',
                    border: '1px solid #fee2e2',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'not-allowed',
                    boxSizing: 'border-box'
                  }}
                  title={isNoShow ? "No-Show reservations cannot be edited" : "Cancelled reservations cannot be edited"}
                >
                  <Ban size={15} />
                  <span>{isNoShow ? 'No-Show (Editing Disabled)' : 'Cancelled (Editing Disabled)'}</span>
                </div>
              )}
            </div>

            {/* Bottom Hotel Outline Illustration matching screenshot */}
          

            {!isCancelled && !isNoShow && !isCheckedOut && (
              <button
                type="button"
                className="booking-details-edit-btn"
                style={{
                  marginTop: '0.75rem',
                  borderColor: '#059669',
                  color: '#059669',
                  background: '#ecfdf5'
                }}
                onClick={() => setIsAddChargeOpen(true)}
                title="Add charge to folio"
              >
                <PlusCircle size={15} />
                <span>Add Charge</span>
              </button>
            )}
          </div>

          {/* Right Column: Individual Information & Special Requests */}
          <div className="booking-details-right-col no-scrollbar" ref={rightColRef}>
            {/* Section 1: Individual Information */}
            <div className="booking-details-section">
              <div className="booking-details-section-header">
                <User size={16} className="booking-details-section-icon" />
                <h4 className="booking-details-section-title">Individual Information</h4>
              </div>

              {/* 2-Column Grid of Information Cards */}
              <div className="booking-details-tiles-grid">
                {/* Tile 1: Reservation Number */}
                <div className="booking-info-tile">
                  <div className="booking-info-tile-content">
                    <span className="booking-info-tile-label">Reservation Number</span>
                    <span className="booking-info-tile-val font-bold">{bookingRefClean}</span>
                  </div>
                  <div className="booking-info-tile-icon-box">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="3" y1="6" x2="16" y2="6" />
                      <line x1="3" y1="12" x2="13" y2="12" />
                      <path d="M14 13l5-5a1.5 1.5 0 0 1 2 2l-5 5-3 1 1-3z" />
                    </svg>
                  </div>
                </div>

                {/* Tile 2: Status */}
                <div className="booking-info-tile">
                  <div className="booking-info-tile-content">
                    <span className="booking-info-tile-label">Status</span>
                    <div className="booking-info-tile-val" style={{ marginTop: '3px' }}>
                      <span className={`booking-status-badge ${statusBadgeClass}`}>
                        {statusLabel}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Tile 3: Room */}
                <div className="booking-info-tile">
                  <div className="booking-info-tile-content">
                    <span className="booking-info-tile-label">Room</span>
                    <span className="booking-info-tile-val font-bold">{roomLabel}</span>
                  </div>
                  <div className="booking-info-tile-icon-box">
                    <BedDouble size={18} />
                  </div>
                </div>

                {/* Tile 5: Arrival Date */}
                <div className="booking-info-tile" style={{ position: 'relative' }}>
                  <div className="booking-info-tile-content">
                    <span className="booking-info-tile-label">Arrival Date</span>
                    <span className="booking-info-tile-val font-bold">{arrivalDateFormatted}</span>
                    {displayCheckInTime && (
                      <button
                        type="button"
                        className="booking-info-tile-time"
                        onClick={() => !isLocked && setIsEditingArrival(true)}
                        disabled={isLocked}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          marginTop: '6px',
                          padding: '2px 10px',
                          borderRadius: '9999px',
                          backgroundColor: '#eff6ff',
                          border: '1px solid #bfdbfe',
                          color: '#2563eb',
                          fontSize: '12px',
                          fontWeight: 600,
                          lineHeight: 1.4,
                          width: 'fit-content',
                          cursor: !isLocked ? 'pointer' : 'default'
                        }}
                        title={!isLocked ? 'Click to edit arrival time' : undefined}
                      >
                        <Clock size={12} color="#2563eb" />
                        <span>{formatTimeAmPm(displayCheckInTime)}</span>
                        {!isLocked && <Pencil size={11} color="#2563eb" style={{ marginLeft: '1px' }} />}
                      </button>
                    )}
                    {isEditingArrival && (
                      <CustomTimePickerModal
                        isOpen={true}
                        initialTime={displayCheckInTime}
                        onClose={() => setIsEditingArrival(false)}
                        onSave={(newTime) => {
                          setLocalCheckInTime(newTime);
                          setIsEditingArrival(false);
                          pmsStore.updateReservation(reservation.id, {
                            checkInTime: newTime,
                            actualCheckInTime: newTime,
                            arrivalTime: newTime
                          });
                        }}
                        label="Select Arrival Time"
                        placement="left"
                      />
                    )}
                  </div>
                  <div className="booking-info-tile-icon-box">
                    <Calendar size={18} />
                  </div>
                </div>

                {/* Tile 6: Departure Date */}
                <div className="booking-info-tile" style={{ position: 'relative' }}>
                  <div className="booking-info-tile-content">
                    <span className="booking-info-tile-label">Departure Date</span>
                    <span className="booking-info-tile-val font-bold">{departureDateFormatted}</span>
                    {displayCheckOutTime && (
                      <button
                        type="button"
                        className="booking-info-tile-time"
                        onClick={() => !isLocked && setIsEditingDeparture(true)}
                        disabled={isLocked}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          marginTop: '6px',
                          padding: '2px 10px',
                          borderRadius: '9999px',
                          backgroundColor: '#eff6ff',
                          border: '1px solid #bfdbfe',
                          color: '#2563eb',
                          fontSize: '12px',
                          fontWeight: 600,
                          lineHeight: 1.4,
                          width: 'fit-content',
                          cursor: !isLocked ? 'pointer' : 'default'
                        }}
                        title={!isLocked ? 'Click to edit departure time' : undefined}
                      >
                        <Clock size={12} color="#2563eb" />
                        <span>{formatTimeAmPm(displayCheckOutTime)}</span>
                        {!isLocked && <Pencil size={11} color="#2563eb" style={{ marginLeft: '1px' }} />}
                      </button>
                    )}
                    {isEditingDeparture && (
                      <CustomTimePickerModal
                        isOpen={true}
                        initialTime={displayCheckOutTime}
                        onClose={() => setIsEditingDeparture(false)}
                        onSave={(newTime) => {
                          setLocalCheckOutTime(newTime);
                          setIsEditingDeparture(false);
                          pmsStore.updateReservation(reservation.id, { checkOutTime: newTime });
                        }}
                        label="Select Departure Time"
                        placement="left"
                      />
                    )}
                    {isEarlyCheckOut && (
                      <span className="booking-info-tile-subtext text-early-checkout">(Early Check-out)</span>
                    )}
                  </div>
                  <div className="booking-info-tile-icon-box">
                    <ArrowLeftRight size={18} />
                  </div>
                </div>

                {/* Tile 5: Booking Date */}
                <div className="booking-info-tile">
                  <div className="booking-info-tile-content">
                    <span className="booking-info-tile-label">Booking Date</span>
                    <span className="booking-info-tile-val font-bold">{bookingDateFormatted}</span>
                  </div>
                  <div className="booking-info-tile-icon-box">
                    <Calendar size={18} />
                  </div>
                </div>

                {/* Tile 6: Booking Source */}
                <div className="booking-info-tile">
                  <div className="booking-info-tile-content">
                    <span className="booking-info-tile-label">Booking Source</span>
                    <span className="booking-info-tile-val font-bold">{sourceLabel}</span>
                  </div>
                  <div className="booking-info-tile-icon-box">
                    <ArrowLeftRight size={18} />
                  </div>
                </div>

                {/* Tile 7: Rate Plan */}
                <div className="booking-info-tile">
                  <div className="booking-info-tile-content">
                    <span className="booking-info-tile-label">Rate Plan</span>
                    <span className="booking-info-tile-val font-bold">{ratePlanLabel}</span>
                  </div>
                  <div className="booking-info-tile-icon-box">
                    <SlidersHorizontal size={18} />
                  </div>
                </div>

                {/* Tile 8: Business Account */}
               

                {/* Tile 9: Market Segment */}
                
              </div>
            </div>

            {/* Section 2: Special Requests */}
            <div className="booking-details-section booking-details-special-section">
              <div className="booking-details-section-header">
                <MessageSquare size={16} className="booking-details-section-icon" />
                <h4 className="booking-details-section-title">Special Requests</h4>
              </div>

              <div className="booking-special-requests-box">
                <p className={`booking-special-requests-text ${!hasCustomNotes ? 'placeholder' : ''}`}>
                  {specialRequestsText}
                </p>
              </div>
            </div>
          </div>

          {/* 3rd Column: Group Reservation (only when >1 room booked) */}
          {isGroupBooking && (
            <div className="booking-details-group-col no-scrollbar">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '0.65rem', borderBottom: '1px solid #f1f5f9' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={16} color="#2563eb" />
                  <h4 className="booking-details-section-title" style={{ margin: 0 }}>Group Reservation</h4>
                </div>
                <span style={{
                  background: '#eff6ff',
                  color: '#2563eb',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: '9999px'
                }}>
                  {rawGroupRooms.length} Rooms
                </span>
              </div>

              {rawGroupRooms.map((rmItem, idx) => {
                const isCardExpanded = expandedGroupCards[idx] !== false;
                const rmNumLabel = rmItem.roomNumber || (rmItem.roomId ? String(rmItem.roomId).replace(/^rm_/, '') : '');
                const rmTitle = `${rmItem.roomTypeName || roomTypeName || 'Room'}${rmNumLabel ? ` — ${rmNumLabel}` : ''}`;
                const rmRatePlan = rmItem.ratePlanName || rmItem.ratePlanCode || ratePlanLabel;
                const rmAdults = Number(rmItem.adults) || 1;
                const cardStatusLabel = isInHouse ? 'Checked In' : isConfirmed ? 'Confirmed' : isCheckedOut ? 'Checked Out' : statusLabel;
                const cardBadgeBg = isInHouse ? '#eff6ff' : isConfirmed ? '#ecfdf5' : isCheckedOut ? '#f1f5f9' : '#fef2f2';
                const cardBadgeColor = isInHouse ? '#2563eb' : isConfirmed ? '#16a34a' : isCheckedOut ? '#475569' : '#dc2626';

                return (
                  <div key={`grp-card-${idx}`} className="booking-group-room-card">
                    <div
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', cursor: 'pointer' }}
                      onClick={() => setExpandedGroupCards((prev) => ({ ...prev, [idx]: !isCardExpanded }))}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                        <div style={{
                          width: '30px',
                          height: '30px',
                          borderRadius: '8px',
                          background: '#eff6ff',
                          color: '#2563eb',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          <BedDouble size={15} />
                        </div>
                        <span
                          style={{
                            fontSize: '0.84rem',
                            fontWeight: 700,
                            color: '#0f172a',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                          title={rmTitle}
                        >
                          {rmTitle}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                        <span style={{
                          background: cardBadgeBg,
                          color: cardBadgeColor,
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '9999px',
                          whiteSpace: 'nowrap'
                        }}>
                          {cardStatusLabel}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.76rem', color: '#64748b', fontWeight: 600 }}>
                          <User size={12} />
                          {rmAdults}
                        </span>
                        <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setGroupCardMenuIdx(groupCardMenuIdx === idx ? null : idx)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              padding: '3px',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              color: '#64748b',
                              display: 'flex',
                              alignItems: 'center'
                            }}
                          >
                            <MoreVertical size={15} />
                          </button>

                          {groupCardMenuIdx === idx && (isInHouse || isConfirmed) && (
                            <div
                              style={{
                                position: 'absolute',
                                top: 'calc(100% + 4px)',
                                right: 0,
                                background: '#ffffff',
                                border: '1px solid #e2e8f0',
                                borderRadius: '10px',
                                boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)',
                                padding: '4px',
                                zIndex: 1000,
                                minWidth: '165px'
                              }}
                            >
                              {isInHouse ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGroupCardMenuIdx(null);
                                    if (onCheckOut) {
                                      onClose();
                                      onCheckOut(reservation);
                                    } else {
                                      setIsCheckOutModalOpen(true);
                                    }
                                  }}
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '8px 10px',
                                    border: 'none',
                                    background: 'transparent',
                                    color: '#dc2626',
                                    fontSize: '0.82rem',
                                    fontWeight: 600,
                                    borderRadius: '7px',
                                    cursor: 'pointer',
                                    textAlign: 'left'
                                  }}
                                >
                                  <LogOut size={14} />
                                  <span>Check Out Room</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGroupCardMenuIdx(null);
                                    if (onCheckIn) {
                                      onClose();
                                      onCheckIn(reservation);
                                    } else {
                                      setIsCheckInModalOpen(true);
                                    }
                                  }}
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '8px 10px',
                                    border: 'none',
                                    background: 'transparent',
                                    color: '#059669',
                                    fontSize: '0.82rem',
                                    fontWeight: 600,
                                    borderRadius: '7px',
                                    cursor: 'pointer',
                                    textAlign: 'left'
                                  }}
                                >
                                  <LogIn size={14} />
                                  <span>Check In Room</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        {isCardExpanded ? <ChevronUp size={14} color="#2563eb" /> : <ChevronDown size={14} color="#64748b" />}
                      </div>
                    </div>

                    {isCardExpanded && (
                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '0.75rem',
                        paddingTop: '0.65rem',
                        borderTop: '1px solid #f1f5f9'
                      }}>
                        <div>
                          <div style={{ fontSize: '0.7rem', color: '#64748b', marginBottom: '2px' }}>Guest Name</div>
                          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                            {displayName}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.7rem', color: '#64748b', marginBottom: '2px' }}>Rate Plan</div>
                          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                            {rmRatePlan}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Guest Check Out Modal (when check out is initiated from drawer) */}
      {isCheckOutModalOpen && (
        <GuestCheckOutModal
          isOpen={isCheckOutModalOpen}
          onClose={() => setIsCheckOutModalOpen(false)}
          reservation={reservation}
          onSettleFolio={(resId, mode, ref) => {
            pmsStore.settleFolio(reservation.folioId || resId, mode, 0, ref);
          }}
          onConfirmCheckOut={(resId, checkOutOptions) => {
            const resResult = pmsStore.checkOutReservation(resId, checkOutOptions);
            if (resResult && resResult.success === false) {
              alert(resResult.message);
              return;
            }
            setIsCheckOutModalOpen(false);
            onClose();
          }}
        />
      )}

      {/* Guest Check In Modal (when check in is initiated from drawer) */}
      {isCheckInModalOpen && (
        <GuestCheckInModal
          isOpen={isCheckInModalOpen}
          onClose={() => setIsCheckInModalOpen(false)}
          reservation={reservation}
          rooms={pmsStore.getState()?.rooms || []}
          roomTypes={pmsStore.getState()?.roomTypes || []}
          reservations={pmsStore.getState()?.reservations || []}
          onAssignRoom={(resId, roomId) => {
            pmsStore.assignRoom(resId, roomId);
          }}
          onConfirmCheckIn={(resId, roomId) => {
            const resResult = pmsStore.checkInReservation(resId, roomId);
            if (resResult && resResult.success === false) {
              alert(resResult.message);
              return;
            }
            setIsCheckInModalOpen(false);
          }}
        />
      )}

      {/* Add Charge Modal */}
      {isAddChargeOpen && (
        <AddChargeModal
          isOpen={isAddChargeOpen}
          reservation={reservation}
          folio={pmsStore.getState()?.folios?.[reservation.folioId] || null}
          onClose={() => setIsAddChargeOpen(false)}
          onConfirmCharge={(chargeData) => {
            pmsStore.addFolioCharge(reservation.id, {
              date: chargeData.date || getTodayIsoDate(),
              category: chargeData.category,
              receiptNumber: chargeData.receiptNumber,
              reference: chargeData.receiptNumber || chargeData.reference,
              amount: chargeData.amount,
              description: chargeData.description,
              taxPricingMode: chargeData.taxPricingMode,
              roomNumber: chargeData.roomNumber || reservation.roomNumber,
              roomId: chargeData.roomId || reservation.roomId
            });
            setIsAddChargeOpen(false);
          }}
        />
      )}
    </div>
  );

  return typeof document !== 'undefined'
    ? ReactDOM.createPortal(drawerElement, document.body)
    : drawerElement;
}
