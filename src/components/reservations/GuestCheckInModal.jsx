import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom';
import {
  X,
  CheckCircle2,
  BedDouble,
  User,
  Calendar,
  Clock,
  DollarSign,
  AlertCircle,
  AlertTriangle,
  Tag,
  Star,
  Loader2
} from 'lucide-react';
import { pmsStore } from '../../services/pmsStore';
import { normalizeDateStr, getCurrentTimeString, getAccurateArrivalTime, formatTimeAmPm, formatDmyDate } from '../../services/dateUtils';

export default function GuestCheckInModal({
  isOpen,
  onClose,
  reservation,
  rooms = [],
  roomTypes = [],
  reservations: reservationsProp,
  onAssignRoom,
  onConfirmCheckIn
}) {
  const [selectedRoomId, setSelectedRoomId] = useState(
    reservation?.roomId || ''
  );
  const [assignedRoomNumber, setAssignedRoomNumber] = useState(
    reservation?.roomNumber || ''
  );
  const [assignSuccessMsg, setAssignSuccessMsg] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Multi-room group check-in state
  const rawGroupRooms = (Array.isArray(reservation?.allocatedRooms) && reservation.allocatedRooms.length > 0)
    ? reservation.allocatedRooms
    : (Array.isArray(reservation?.configuredRooms) && reservation.configuredRooms.length > 0 ? reservation.configuredRooms : []);
  const isGroupBooking = rawGroupRooms.length > 1;
  const [groupRows, setGroupRows] = useState([]);

  // Sync when reservation changes
  useEffect(() => {
    if (reservation) {
      setSelectedRoomId(reservation.roomId || '');
      setAssignedRoomNumber(reservation.roomNumber || '');
      setAssignSuccessMsg('');
      const srcRooms = (Array.isArray(reservation.allocatedRooms) && reservation.allocatedRooms.length > 0)
        ? reservation.allocatedRooms
        : (Array.isArray(reservation.configuredRooms) && reservation.configuredRooms.length > 0 ? reservation.configuredRooms : []);
      setGroupRows(
        srcRooms.map((rm, idx) => ({
          idx,
          roomId: rm?.roomId || '',
          roomNumber: rm?.roomNumber || (rm?.roomId ? String(rm.roomId).replace(/^rm_/, '') : ''),
          roomTypeId: rm?.roomTypeId || reservation.roomTypeId || '',
          roomTypeName: rm?.roomTypeName || reservation.roomTypeName || 'Room',
          ratePlanCode: rm?.ratePlanCode || reservation.ratePlanCode || '',
          ratePlanName: rm?.ratePlanName || rm?.ratePlanCode || '',
          adults: Number(rm?.adults) || 1,
          children: Number(rm?.children) || 0,
          rate: Number(rm?.rate) || Number(reservation.baseRatePerNight) || 0,
          isTaxInclusive: typeof rm?.isTaxInclusive === 'boolean' ? rm.isTaxInclusive : Boolean(reservation.isTaxInclusive)
        }))
      );
    }
  }, [reservation]);

  const allReservations = reservationsProp || (pmsStore.getState().reservations || []);

  // Helper to check if a specific room is full / occupied
  const getRoomOccupancy = (rm) => {
    if (!rm) return { isFull: false, occupantName: '', reason: '' };

    // 1. Is there an in-house reservation in this room?
    const otherInHouse = allReservations.find((r) => {
      if (!r || r.status !== 'in_house') return false;
      if (r.id === reservation.id || r.bookingReference === reservation.bookingReference) return false;
      return (r.roomId && (r.roomId === rm.id || r.roomId === rm.roomNumber)) ||
             (r.roomNumber && (r.roomNumber === rm.roomNumber || r.roomNumber === rm.id));
    });

    if (otherInHouse) {
      const name = otherInHouse.primaryGuest?.name || otherInHouse.guestName || 'In-House Guest';
      return {
        isFull: true,
        occupantName: name,
        reason: `Occupied by ${name} (${otherInHouse.bookingReference || otherInHouse.id})`
      };
    }

    // 2. Is room marked operational: 'occupied' by a different reservation?
    if (rm.operational === 'occupied' && rm.currentReservationId && rm.currentReservationId !== reservation.id) {
      return {
        isFull: true,
        occupantName: rm.currentGuestName || 'Another Guest',
        reason: `Occupied (${rm.currentGuestName || 'Guest in house'})`
      };
    }

    // 3. Overlapping active reservation for this reservation's dates
    const curIn = normalizeDateStr(reservation.checkInDate);
    const curOut = normalizeDateStr(reservation.checkOutDate);

    const overlapping = allReservations.find((r) => {
      if (!r || r.status === 'cancelled' || r.status === 'no_show' || r.status === 'checked_out') return false;
      if (r.id === reservation.id || r.bookingReference === reservation.bookingReference) return false;
      const matches = (r.roomId && (r.roomId === rm.id || r.roomId === rm.roomNumber)) ||
                      (r.roomNumber && (r.roomNumber === rm.roomNumber || r.roomNumber === rm.id));
      if (!matches) return false;
      const rIn = normalizeDateStr(r.checkInDate);
      const rOut = normalizeDateStr(r.checkOutDate);
      if (curIn && curOut && rIn && rOut) {
        return (curIn < rOut && curOut > rIn) || r.status === 'in_house';
      }
      return r.status === 'in_house';
    });

    if (overlapping) {
      const name = overlapping.primaryGuest?.name || overlapping.guestName || 'Booked Guest';
      return {
        isFull: true,
        occupantName: name,
        reason: `Booked by ${name} (${overlapping.bookingReference || overlapping.id})`
      };
    }

    return { isFull: false, occupantName: '', reason: '' };
  };

  // Show only rooms belonging to the booked room type selected in Room Configuration
  const targetTypeId = reservation.roomTypeId || '';
  const targetTypeName = String(
    reservation.roomTypeName ||
    reservation.roomType ||
    roomTypes.find((rt) => rt.id === targetTypeId)?.name ||
    ''
  ).trim().toLowerCase();

  const matchesBookedType = (rm) => {
    if (targetTypeId) {
      if (rm.roomTypeId === targetTypeId) return true;
      if (targetTypeId === 'rt_standard' && (rm.roomTypeId === 'rt_normal' || rm.roomTypeId === 'rt_standard')) return true;
      if (targetTypeId === 'rt_normal' && (rm.roomTypeId === 'rt_normal' || rm.roomTypeId === 'rt_standard')) return true;
      return false;
    }
    if (targetTypeName) {
      const rmTypeName = String(
        rm.roomTypeName ||
        roomTypes.find((rt) => rt.id === rm.roomTypeId)?.name ||
        ''
      ).trim().toLowerCase();
      return rmTypeName === targetTypeName;
    }
    return true;
  };

  const categoryRooms = rooms.filter(matchesBookedType);
  const displayRooms = (targetTypeId || targetTypeName) ? categoryRooms : rooms;

  const availableCategoryRooms = categoryRooms.filter(rm => !getRoomOccupancy(rm).isFull);
  const isCategoryFull = categoryRooms.length > 0 && availableCategoryRooms.length === 0;

  // Selected room object and occupancy
  const selectedRoomObj = rooms.find((r) => r.id === selectedRoomId || r.roomNumber === selectedRoomId);
  const selectedRoomOccupancy = selectedRoomObj ? getRoomOccupancy(selectedRoomObj) : { isFull: false, occupantName: '', reason: '' };

  // Assigned room object and occupancy
  const assignedRoomObj = rooms.find((r) => r.roomNumber === assignedRoomNumber || r.id === assignedRoomNumber);
  const assignedRoomOcc = assignedRoomObj ? getRoomOccupancy(assignedRoomObj) : { isFull: false, occupantName: '', reason: '' };

  const guestName = reservation.primaryGuest?.name || 'Guest';
  const phone = reservation.primaryGuest?.phone || reservation.phone || '-';
  const email = reservation.primaryGuest?.email || reservation.email || '-';
  const checkInDate = formatDmyDate(reservation.checkInDate || '2026-10-26');
  const checkOutDate = formatDmyDate(reservation.checkOutDate || '2026-10-27');
  const nights = reservation.nights || 1;
  const adults = reservation.adults || 1;
  const children = reservation.children !== undefined ? reservation.children : 0;
  const totalAmount = Number(reservation.totalAmount || 0).toFixed(2);
  const paidAmount = Number(reservation.paidAmount || 0).toFixed(2);
  const balanceDue = Number(reservation.balanceDue !== undefined ? reservation.balanceDue : (totalAmount - paidAmount)).toFixed(2);

  const bookedCategoryName = reservation.roomTypeName ||
    roomTypes.find((rt) => rt.id === reservation.roomTypeId)?.name ||
    'Delux Room';

  // Handle clicking "Assign"
  const handleAssignClick = () => {
    if (!selectedRoomId) {
      alert('Please select a room to assign.');
      return;
    }
    const rm = rooms.find((r) => r.id === selectedRoomId || r.roomNumber === selectedRoomId);
    if (rm) {
      const occ = getRoomOccupancy(rm);
      if (occ.isFull) {
        alert(`Cannot assign: Room ${rm.roomNumber} is FULL (${occ.reason}). Please select an available room.`);
        return;
      }
      setIsAssigning(true);
      if (onAssignRoom) {
        onAssignRoom(reservation.id || reservation.bookingReference, rm.id);
      }
      setAssignedRoomNumber(rm.roomNumber);
      setAssignSuccessMsg(`Success: Room ${rm.roomNumber} assigned successfully`);
      setTimeout(() => setIsAssigning(false), 300);
    }
  };

  // Handle clicking primary "Check-in" button
  const handleCheckInSubmit = () => {
    if (isSubmitting) return; // Prevent double-clicks

    let roomIdToUse = selectedRoomId || reservation.roomId;
    let targetRm = rooms.find((r) => r.id === roomIdToUse || r.roomNumber === roomIdToUse);

    if (!targetRm) {
      alert('Please select an available room for check-in.');
      return;
    }

    const occ = getRoomOccupancy(targetRm);
    if (occ.isFull) {
      alert(`Cannot check in: Room ${targetRm.roomNumber} is FULL (${occ.reason}). Please select an available room.`);
      return;
    }

    setIsSubmitting(true);
    if (onConfirmCheckIn) {
      onConfirmCheckIn(reservation.id || reservation.bookingReference, targetRm.id);
    }
    setTimeout(() => {
      setIsSubmitting(false);
      onClose();
    }, 150);
  };

  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('modal-open');
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.classList.remove('modal-open');
        document.body.style.overflow = prev;
      };
    }
  }, [isOpen]);

  if (!isOpen || !reservation) return null;

  const formatDayBadge = (dateStr) => {
    const iso = normalizeDateStr(dateStr);
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const m = iso ? iso.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
    if (!m) return { day: '—', mon: '' };
    return {
      day: String(parseInt(m[3], 10)),
      mon: months[parseInt(m[2], 10) - 1] || ''
    };
  };

  const handleGroupRoomChange = (rowIdx, nextRoomIdOrNum) => {
    const rmObj = rooms.find((r) => r.id === nextRoomIdOrNum || r.roomNumber === nextRoomIdOrNum);
    if (rmObj) {
      const occ = getRoomOccupancy(rmObj);
      if (occ.isFull) {
        alert(`Cannot assign: Room ${rmObj.roomNumber} is FULL (${occ.reason}).`);
        return;
      }
    }
    const updated = groupRows.map((row, idx) => {
      if (idx !== rowIdx) return row;
      return {
        ...row,
        roomId: rmObj ? rmObj.id : '',
        roomNumber: rmObj ? rmObj.roomNumber : ''
      };
    });
    setGroupRows(updated);
    const firstAssigned = updated.find((r) => r.roomId || r.roomNumber) || updated[0] || {};
    pmsStore.updateReservation(reservation.id, {
      allocatedRooms: updated,
      roomId: firstAssigned.roomId || '',
      roomNumber: firstAssigned.roomNumber || ''
    });
  };

  const handleGroupCheckInAll = () => {
    if (isSubmitting) return;
    const unassigned = groupRows.filter((r) => !r.roomId && !r.roomNumber);
    if (unassigned.length > 0) {
      alert(`Please assign rooms for all ${groupRows.length} rows before checking in.`);
      return;
    }
    for (const row of groupRows) {
      const rmObj = rooms.find((r) => r.id === row.roomId || r.roomNumber === row.roomNumber);
      if (rmObj) {
        const occ = getRoomOccupancy(rmObj);
        if (occ.isFull) {
          alert(`Cannot check in: Room ${rmObj.roomNumber} is FULL (${occ.reason}).`);
          return;
        }
      }
    }
    setIsSubmitting(true);
    pmsStore.updateReservation(reservation.id, {
      allocatedRooms: groupRows,
      roomId: groupRows[0]?.roomId || '',
      roomNumber: groupRows[0]?.roomNumber || ''
    });
    if (onConfirmCheckIn) {
      onConfirmCheckIn(reservation.id || reservation.bookingReference, groupRows[0]?.roomId || reservation.roomId);
    }
    setTimeout(() => {
      setIsSubmitting(false);
      onClose();
    }, 150);
  };

  const inBadge = formatDayBadge(reservation.checkInDate);
  const outBadge = formatDayBadge(reservation.checkOutDate);
  const assignedGroupCount = groupRows.filter((r) => r.roomId || r.roomNumber).length;
  const totalGroupAdults = groupRows.reduce((s, r) => s + (Number(r.adults) || 1), 0) || adults;

  const groupModalElement = isGroupBooking ? (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: '780px',
          width: '95%',
          maxHeight: '90vh',
          borderRadius: '16px',
          padding: '0',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          background: '#ffffff',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
        }}
      >
        {/* Clean White Header */}
        <div style={{
          padding: '1.15rem 1.5rem',
          borderBottom: '1px solid #f1f5f9',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <BedDouble size={19} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                Guest Check-In Details
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                Assign rooms and check in the reservation.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#64748b',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center'
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body: Left Date Card + Right Guest & Room Rows */}
        <div style={{
          padding: '1.25rem 1.5rem',
          display: 'grid',
          gridTemplateColumns: '160px 1fr',
          gap: '1.25rem',
          overflowY: 'auto'
        }}>
          {/* Left Check-in / Check-out Card */}
          <div style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.15rem',
            height: 'fit-content'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
              <div style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Calendar size={16} />
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Check-in</div>
                <div style={{ fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                  {inBadge.day} <span style={{ fontSize: '0.76rem', fontWeight: 600 }}>{inBadge.mon}</span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
              <div style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Calendar size={16} />
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Check-out</div>
                <div style={{ fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                  {outBadge.day} <span style={{ fontSize: '0.76rem', fontWeight: 600 }}>{outBadge.mon}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Guest Summary & Room Assignment Rows */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <User size={18} />
              </div>
              <div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>{guestName}</div>
                <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#2563eb', marginTop: '1px' }}>
                  {reservation.bookingReference || reservation.id}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={{
                    background: '#f1f5f9',
                    color: '#475569',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    padding: '3px 10px',
                    borderRadius: '9999px'
                  }}>
                    {nights} {nights === 1 ? 'Night' : 'Nights'}
                  </span>
                  <span style={{
                    background: '#f1f5f9',
                    color: '#475569',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    padding: '3px 10px',
                    borderRadius: '9999px'
                  }}>
                    {assignedGroupCount}/{groupRows.length} rooms assigned
                  </span>
                </div>
              </div>
            </div>

            {/* Scrollable Room Rows */}
            <div style={{
              border: '1px solid #f1f5f9',
              borderRadius: '12px',
              padding: '0.85rem 1rem',
              maxHeight: '260px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              background: '#ffffff'
            }}>
              {groupRows.map((row, idx) => {
                const otherChosenIds = new Set(
                  groupRows
                    .filter((_, rIdx) => rIdx !== idx)
                    .map((r) => r.roomId || r.roomNumber)
                    .filter(Boolean)
                );
                const matchingTypeRooms = rooms.filter((rm) => {
                  if (row.roomTypeId) {
                    if (rm.roomTypeId === row.roomTypeId) return true;
                    if (row.roomTypeId === 'rt_standard' && rm.roomTypeId === 'rt_normal') return true;
                    if (row.roomTypeId === 'rt_normal' && rm.roomTypeId === 'rt_standard') return true;
                    return false;
                  }
                  return true;
                });
                const isAssigned = Boolean(row.roomId || row.roomNumber);

                return (
                  <div
                    key={`grp-ci-row-${idx}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '28px 1fr 1fr 92px',
                      alignItems: 'end',
                      gap: '0.65rem'
                    }}
                  >
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b', paddingBottom: '9px' }}>
                      #{idx + 1}
                    </span>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                        Room Type
                      </label>
                      <div style={{
                        height: '36px',
                        padding: '0 10px',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                        color: '#64748b',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        overflow: 'hidden',
                        whiteSpace: 'nowrap',
                        textOverflow: 'ellipsis'
                      }}>
                        <BedDouble size={14} color="#94a3b8" style={{ flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.roomTypeName}</span>
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                        Room Assignment
                      </label>
                      <select
                        value={row.roomId || row.roomNumber || ''}
                        onChange={(e) => handleGroupRoomChange(idx, e.target.value)}
                        style={{
                          width: '100%',
                          height: '36px',
                          padding: '0 8px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#0f172a',
                          fontSize: '0.84rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        <option value="">Select room</option>
                        {matchingTypeRooms.map((rm) => {
                          const occ = getRoomOccupancy(rm);
                          const takenInGroup = otherChosenIds.has(rm.id) || otherChosenIds.has(rm.roomNumber);
                          return (
                            <option
                              key={rm.id}
                              value={rm.id}
                              disabled={occ.isFull || takenInGroup}
                            >
                              {rm.roomNumber}{occ.isFull ? ' (Full)' : takenInGroup ? ' (Selected)' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {isAssigned ? (
                      <button
                        type="button"
                        onClick={() => handleGroupRoomChange(idx, '')}
                        style={{
                          height: '36px',
                          borderRadius: '8px',
                          border: '1px solid #fecaca',
                          background: '#ffffff',
                          color: '#dc2626',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Unassign
                      </button>
                    ) : (
                      <span style={{
                        height: '36px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.75rem',
                        color: '#94a3b8',
                        fontWeight: 600
                      }}>
                        Unassigned
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: '0.95rem 1.5rem',
          borderTop: '1px solid #f1f5f9',
          background: '#f8fafc',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                background: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <User size={15} />
              </div>
              <div>
                <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Guests</div>
                <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0f172a' }}>
                  {totalGroupAdults} {totalGroupAdults === 1 ? 'Adult' : 'Adults'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                background: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <BedDouble size={15} />
              </div>
              <div>
                <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Rooms</div>
                <div style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0f172a' }}>
                  {groupRows.length}
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '0.55rem 1.15rem',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                fontSize: '0.86rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleGroupCheckInAll}
              disabled={isSubmitting || assignedGroupCount < groupRows.length}
              style={{
                padding: '0.55rem 1.25rem',
                borderRadius: '8px',
                border: 'none',
                background: assignedGroupCount < groupRows.length ? '#94a3b8' : '#2563eb',
                color: '#ffffff',
                fontSize: '0.86rem',
                fontWeight: 700,
                cursor: assignedGroupCount < groupRows.length ? 'not-allowed' : 'pointer'
              }}
            >
              {isSubmitting ? 'Checking In...' : 'Check In'}
            </button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  if (isGroupBooking) {
    return typeof document !== 'undefined'
      ? ReactDOM.createPortal(groupModalElement, document.body)
      : groupModalElement;
  }

  const modalElement = (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: '680px',
          width: '95%',
          maxHeight: '90vh',
          borderRadius: '16px',
          padding: '0',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
            color: '#ffffff',
            padding: '1.25rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: 'rgba(255, 255, 255, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <BedDouble size={22} color="#ffffff" />
            </div>
            <div>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, color: '#ffffff' }}>
                Guest Check-In Details
              </h3>
              <p style={{ fontSize: '0.8rem', color: '#e0e7ff', margin: 0, marginTop: '2px' }}>
                Booking Ref: <strong style={{ color: '#ffffff' }}>{reservation.bookingReference || '#RES_5'}</strong>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255, 255, 255, 0.15)',
              border: 'none',
              borderRadius: '8px',
              padding: '6px',
              cursor: 'pointer',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background 0.2s'
            }}
            title="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Success Banner if room assigned */}
          {assignSuccessMsg && (
            <div
              style={{
                background: '#f0fdf4',
                border: '1px solid #86efac',
                color: '#166534',
                padding: '0.75rem 1rem',
                borderRadius: '10px',
                fontSize: '0.88rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                fontWeight: 600
              }}
            >
              <CheckCircle2 size={18} color="#16a34a" />
              <span>{assignSuccessMsg}</span>
            </div>
          )}

          {/* 1. Guest Information Card */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '1rem 1.25rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <User size={16} color="#6366f1" />
                <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Guest Information
                </span>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                {reservation.isVIP && (
                  <span style={{ background: '#fef3c7', color: '#b45309', fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                    <Star size={11} /> VIP
                  </span>
                )}
                {reservation.isSingleLady && (
                  <span style={{ background: '#fdf4ff', color: '#c026d3', fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '12px' }}>
                    Single Lady
                  </span>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '0.75rem', fontSize: '0.86rem' }}>
              <div>
                <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Primary Guest</span>
                <strong style={{ color: '#0f172a', fontSize: '0.95rem' }}>{guestName}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Contact Phone</span>
                <span style={{ color: '#1e293b', fontWeight: 500 }}>{phone}</span>
              </div>
              <div>
                <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Email Address</span>
                <span style={{ color: '#1e293b', fontWeight: 500, wordBreak: 'break-all' }}>{email}</span>
              </div>
            </div>
          </div>

          {/* 2. Stay & Occupancy Card */}
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '1rem 1.25rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.65rem' }}>
              <Calendar size={16} color="#6366f1" />
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Dates & Occupancy
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem', fontSize: '0.85rem' }}>
              <div>
                <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Check-In</span>
                <strong style={{ color: '#0f172a' }}>{checkInDate}</strong>
                <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block' }}>
                  {formatTimeAmPm(getAccurateArrivalTime(reservation))}
                </span>
              </div>
              <div>
                <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Check-Out</span>
                <strong style={{ color: '#0f172a' }}>{checkOutDate}</strong>
                <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block' }}>
                  {formatTimeAmPm(reservation.checkOutTime || '11:00')}
                </span>
              </div>
              <div>
                <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Duration</span>
                <span style={{ background: '#dbeafe', color: '#1d4ed8', fontSize: '0.78rem', fontWeight: 700, padding: '2px 8px', borderRadius: '12px', display: 'inline-block' }}>
                  {nights} {nights === 1 ? 'Night' : 'Nights'}
                </span>
              </div>
              <div>
                <span style={{ color: '#64748b', fontSize: '0.75rem', display: 'block' }}>Occupancy</span>
                <strong style={{ color: '#0f172a' }}>
                  {adults} Adult{adults > 1 ? 's' : ''}, {children} Child{children !== 1 ? 'ren' : ''}
                </strong>
              </div>
            </div>

            <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px dashed #cbd5e1', display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
              <div>
                <span style={{ color: '#64748b' }}>Total Tariff: </span>
                <strong style={{ color: '#0f172a' }}>₹{totalAmount}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Advance Paid: </span>
                <strong style={{ color: '#16a34a' }}>₹{paidAmount}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Balance Due: </span>
                <strong style={{ color: Number(balanceDue) > 0 ? '#ef4444' : '#16a34a', fontWeight: 700 }}>
                  ₹{balanceDue}
                </strong>
              </div>
            </div>
          </div>

          {/* 3. Room Assignment Section (Core Feature) */}
          <div
            style={{
              background: '#ffffff',
              border: '2px solid #818cf8',
              borderRadius: '14px',
              padding: '1.25rem',
              boxShadow: '0 4px 12px rgba(99, 102, 241, 0.08)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.1rem' }}>🛏️</span>
                <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#1e293b' }}>
                  Room Assignment
                </h4>
              </div>
              <span
                style={{
                  background: assignedRoomOcc.isFull ? '#fee2e2' : (assignedRoomNumber ? '#ecfdf5' : '#fff1f2'),
                  color: assignedRoomOcc.isFull ? '#b91c1c' : (assignedRoomNumber ? '#047857' : '#be123c'),
                  padding: '3px 10px',
                  borderRadius: '20px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  border: assignedRoomOcc.isFull ? '1px solid #fca5a5' : (assignedRoomNumber ? '1px solid #a7f3d0' : '1px solid #fecdd3'),
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                {assignedRoomOcc.isFull
                  ? `Room ${assignedRoomNumber} — FULL (Occupied)`
                  : (assignedRoomNumber ? `Assigned: Room ${assignedRoomNumber}` : 'Room Unassigned')}
              </span>
            </div>

            <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0 0 0.85rem 0' }}>
              Booked Category: <strong style={{ color: '#4338ca' }}>{bookedCategoryName}</strong>. Select an inspected, clean room from the inventory to allocate to this guest.
            </p>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ flex: 1, position: 'relative' }}>
                <select
                  value={selectedRoomId}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    borderRadius: '8px',
                    border: selectedRoomOccupancy.isFull ? '1.5px solid #ef4444' : '1.5px solid #cbd5e1',
                    fontSize: '0.92rem',
                    fontWeight: 600,
                    color: selectedRoomOccupancy.isFull ? '#b91c1c' : '#1e293b',
                    background: selectedRoomOccupancy.isFull ? '#fff5f5' : '#ffffff',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <option value="">-- Select Room (Clean & Ready) --</option>
                  {displayRooms.map((rm) => {
                    const occ = getRoomOccupancy(rm);
                    const typeName = roomTypes.find(rt => rt.id === rm.roomTypeId)?.name ||
                      (rm.roomTypeId === 'rt_supirior' ? 'SUPIRIOR' :
                       rm.roomTypeId === 'rt_double_single' ? 'DOUBLE SIGNLE' :
                       rm.roomTypeId === 'rt_deluxe' ? 'Delux Room' :
                       String(rm.roomNumber).startsWith('2') ? 'SUPIRIOR' :
                       String(rm.roomNumber).startsWith('3') ? 'DOUBLE SIGNLE' :
                       'Delux Room');
                    const isCurrentAssigned = (rm.id === reservation.roomId || rm.roomNumber === reservation.roomNumber);
                    return (
                      <option
                        key={rm.id}
                        value={rm.id}
                        disabled={occ.isFull && !isCurrentAssigned}
                        style={{
                          color: occ.isFull ? '#dc2626' : '#1e293b',
                          background: occ.isFull ? '#fef2f2' : '#ffffff'
                        }}
                      >
                        Room {rm.roomNumber} ({typeName}) — {occ.isFull ? `FULL (${occ.occupantName ? `Occupied by ${occ.occupantName}` : 'Occupied'})` : `${(rm.status || 'clean').toUpperCase()} (Available)`}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Purple Assign Button */}
              <button
                type="button"
                onClick={handleAssignClick}
                disabled={!selectedRoomId || isAssigning || selectedRoomOccupancy.isFull}
                title={selectedRoomOccupancy.isFull ? 'Cannot assign room: room is full' : 'Assign room'}
                style={{
                  background: selectedRoomOccupancy.isFull ? '#94a3b8' : '#7c3aed',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.65rem 1.4rem',
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  cursor: (!selectedRoomId || selectedRoomOccupancy.isFull) ? 'not-allowed' : 'pointer',
                  opacity: (!selectedRoomId || selectedRoomOccupancy.isFull) ? 0.65 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  transition: 'all 0.15s ease',
                  boxShadow: selectedRoomOccupancy.isFull ? 'none' : '0 2px 4px rgba(124, 58, 237, 0.25)'
                }}
              >
                <span>Assign</span>
              </button>
            </div>

            {/* Room Full Warning Alert Box */}
            {selectedRoomOccupancy.isFull && (
              <div
                style={{
                  marginTop: '0.75rem',
                  background: '#fef2f2',
                  border: '1.5px solid #f87171',
                  borderRadius: '8px',
                  padding: '0.65rem 0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  color: '#991b1b',
                  fontSize: '0.85rem',
                  fontWeight: 600
                }}
              >
                <AlertTriangle size={18} color="#dc2626" style={{ flexShrink: 0 }} />
                <span>
                  Room {selectedRoomObj?.roomNumber || selectedRoomId} is <strong>FULL</strong> ({selectedRoomOccupancy.reason}). Check-in cannot be completed for this room. Please select an available room.
                </span>
              </div>
            )}

            {/* All Category Rooms Full Notice */}
            {isCategoryFull && !selectedRoomOccupancy.isFull && (
              <div
                style={{
                  marginTop: '0.75rem',
                  background: '#fffbeb',
                  border: '1px solid #fcd34d',
                  borderRadius: '8px',
                  padding: '0.6rem 0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  color: '#92400e',
                  fontSize: '0.82rem',
                  fontWeight: 600
                }}
              >
                <AlertCircle size={16} color="#d97706" style={{ flexShrink: 0 }} />
                <span>
                  All rooms in <strong>{bookedCategoryName}</strong> are currently FULL. Select an available room from another category to proceed with check-in.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: '1rem 1.5rem',
            background: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '0.75rem'
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '0.6rem 1.15rem',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#475569',
              fontSize: '0.88rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Cancel
          </button>

          {/* Primary Blue Check-in Button */}
          <button
            type="button"
            onClick={handleCheckInSubmit}
            disabled={isSubmitting || !selectedRoomId || selectedRoomOccupancy.isFull}
            title={selectedRoomOccupancy.isFull ? 'Cannot check in: room is full' : 'Complete check-in'}
            style={{
              background: selectedRoomOccupancy.isFull ? '#94a3b8' : (!selectedRoomId ? '#cbd5e1' : '#2563eb'),
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '0.6rem 1.6rem',
              fontSize: '0.92rem',
              fontWeight: 700,
              cursor: (isSubmitting || !selectedRoomId || selectedRoomOccupancy.isFull) ? 'not-allowed' : 'pointer',
              opacity: (isSubmitting || !selectedRoomId || selectedRoomOccupancy.isFull) ? 0.7 : 1,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              boxShadow: (selectedRoomOccupancy.isFull || !selectedRoomId) ? 'none' : '0 2px 6px rgba(37, 99, 235, 0.3)'
            }}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Checking In...</span>
              </>
            ) : selectedRoomOccupancy.isFull ? (
              <>
                <AlertTriangle size={16} />
                <span>Room is Full (Cannot Check-in)</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={16} />
                <span>Check-in</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? ReactDOM.createPortal(modalElement, document.body)
    : modalElement;
}
