import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Wrench, PlusCircle, User, Clock, Moon, Calendar, X, AlertCircle, Ban, ChevronDown, CheckCircle2 } from 'lucide-react';
import RoomCard from './RoomCard';
import BlockRoomDrawer from './BlockRoomDrawer.jsx';
import MarkCleanDrawer from './MarkCleanDrawer.jsx';
import BookingDetailsDrawer from '../reservations/BookingDetailsDrawer';
import { pmsStore } from '../../services/pmsStore';
import { navigate } from '../../services/router';
import './room-card.css';

export default function HousekeepingView({
  rooms = [],
  roomTypes = [],
  reservations = [],
  onUpdateStatus,
  onNewReservation,
  onSelectReservation
}) {
  // Booking Details Drawer state (matching OTAL PMS Room View)
  const [selectedDrawerReservation, setSelectedDrawerReservation] = useState(null);

  // Dropdown states
  const [isRoomsOpen, setIsRoomsOpen] = useState(false);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isUnassignedOpen, setIsUnassignedOpen] = useState(false);

  // Filter selections
  const [selectedRoomType, setSelectedRoomType] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [groupBy, setGroupBy] = useState('floor'); // 'floor' | 'type'

  // Selected rooms for batch actions
  const [selectedRooms, setSelectedRooms] = useState(new Set());

  // Mark Clean Drawer State (opens when marking dirty room(s) clean to capture cleaner name & time)
  const [cleanDrawerRooms, setCleanDrawerRooms] = useState([]);

  // Mark Dirty Confirmation Modal State (opens when marking clean/available room(s) dirty)
  const [dirtyConfirmRooms, setDirtyConfirmRooms] = useState([]);

  // Maintenance / Block Room Drawer State (Matching OTAL PMS Specification)
  const [maintenanceRoom, setMaintenanceRoom] = useState(null);
  const [blockCheckIn, setBlockCheckIn] = useState('2026-11-02');
  const [blockCheckOut, setBlockCheckOut] = useState('2026-11-02');
  const [blockReason, setBlockReason] = useState('');
  const [isReasonOpen, setIsReasonOpen] = useState(false);
  const [blockRoomType, setBlockRoomType] = useState(null);
  const [blockSelectedRoom, setBlockSelectedRoom] = useState(null);
  const [isRoomTypeOpen, setIsRoomTypeOpen] = useState(false);
  const [isRoomSelectOpen, setIsRoomSelectOpen] = useState(false);
  const reasonDropdownRef = useRef(null);
  const roomTypeDropdownRef = useRef(null);
  const roomSelectDropdownRef = useRef(null);

  const handleOpenMaintenance = (r) => {
    const roomObj = (typeof r === 'object' && r !== null)
      ? r
      : rooms.find(rm => rm.id === r || rm.roomNumber === r)
        || rooms.find(rm => rm.roomNumber === '101')
        || rooms[0]
        || { id: 'rm_101', roomNumber: '101', roomTypeId: 'rt_deluxe' };

    setMaintenanceRoom(roomObj);
    setBlockSelectedRoom(roomObj);

    const rType = (roomObj?.roomTypeId && roomTypes.find(rt => rt.id === roomObj.roomTypeId))
      || roomTypes.find(rt => rt.name.toLowerCase().includes('delux'))
      || roomTypes[0]
      || { id: 'rt_deluxe', name: 'Delux Room' };

    setBlockRoomType(rType);
    setBlockReason(roomObj?.status === 'maintenance' && roomObj?.notes ? roomObj.notes : '');
    setBlockCheckIn('2026-11-02');
    setBlockCheckOut('2026-11-02');
    setIsReasonOpen(false);
    setIsRoomTypeOpen(false);
    setIsRoomSelectOpen(false);
  };

  // Close dropdowns on outside click
  const roomsDropdownRef = useRef(null);
  const statusDropdownRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (roomsDropdownRef.current && !roomsDropdownRef.current.contains(event.target)) {
        setIsRoomsOpen(false);
      }
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(event.target)) {
        setIsStatusOpen(false);
      }
      if (reasonDropdownRef.current && !reasonDropdownRef.current.contains(event.target)) {
        setIsReasonOpen(false);
      }
      if (roomTypeDropdownRef.current && !roomTypeDropdownRef.current.contains(event.target)) {
        setIsRoomTypeOpen(false);
      }
      if (roomSelectDropdownRef.current && !roomSelectDropdownRef.current.contains(event.target)) {
        setIsRoomSelectOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Helper: strictly determines whether a reservation actively occupies a physical room
  const isResOccupyingRoom = (res, room) => {
    if (!res || !room) return false;
    const normStatus = String(res.status || '').toLowerCase().replace(/[\s-]+/g, '_');
    if (normStatus !== 'in_house' && normStatus !== 'checked_in') return false;

    const rNum = String(room.roomNumber || '').trim();
    const rId = String(room.id || '').trim();
    const matchesRoom = (candRoomId, candRoomNumber) => {
      const cId = String(candRoomId || '').trim();
      const cNum = String(candRoomNumber || '').trim().replace(/^rm_/, '');
      return Boolean(
        (cId && (cId === rId || (rNum && (cId === `rm_${rNum}` || cId === rNum)))) ||
        (rNum && cNum && cNum === rNum)
      );
    };

    if (matchesRoom(res.roomId, res.roomNumber || res.roomNum)) {
      return true;
    }

    // Group reservations store all occupied rooms in allocatedRooms (or configuredRooms)
    const groupRooms = Array.isArray(res.allocatedRooms) && res.allocatedRooms.length > 0
      ? res.allocatedRooms
      : (Array.isArray(res.configuredRooms) ? res.configuredRooms : []);

    return groupRooms.some((ar) => {
      if (!ar) return false;
      const arStatus = String(ar.status || '').toLowerCase().replace(/[\s-]+/g, '_');
      if (arStatus === 'checked_out' || arStatus === 'cancelled' || arStatus === 'canceled' || arStatus === 'no_show' || arStatus === 'departed') {
        return false;
      }
      return matchesRoom(ar.roomId || ar.id, ar.roomNumber || ar.roomNum);
    });
  };

  // Compute counts for top status legend
  const counts = useMemo(() => {
    let avail = 0;
    let occ = 0;
    let maint = 0;
    let dirty = 0;

    rooms.forEach((r) => {
      const isOcc = reservations.some((res) => isResOccupyingRoom(res, r));

      if (isOcc) {
        occ++;
      } else if (r.status === 'maintenance') {
        maint++;
      } else if (r.status === 'dirty') {
        dirty++;
      } else {
        avail++;
      }
    });

    return {
      available: avail,
      occupied: occ,
      maintenance: maint,
      dirty: dirty
    };
  }, [rooms, reservations]);

  // Unassigned reservations (active bookings without a physical room allocated)
  const unassignedReservations = useMemo(() => {
    return reservations.filter((r) => {
      if (!r) return false;
      const st = String(r.status || '').toLowerCase().replace(/[\s-]+/g, '_');
      if (st === 'cancelled' || st === 'canceled' || st === 'checked_out' || st === 'no_show' || st === 'departed') {
        return false;
      }
      const hasRoomId = Boolean(r.roomId && String(r.roomId).trim() !== '' && String(r.roomId).toLowerCase() !== 'unassigned');
      const hasRoomNum = Boolean(r.roomNumber && String(r.roomNumber).trim() !== '' && String(r.roomNumber).toLowerCase() !== 'unassigned');
      const hasGroupRoom = Array.isArray(r.allocatedRooms) && r.allocatedRooms.some((ar) => {
        const gId = String(ar?.roomId || '').trim();
        const gNum = String(ar?.roomNumber || '').trim();
        return (gId !== '' && gId.toLowerCase() !== 'unassigned') || (gNum !== '' && gNum.toLowerCase() !== 'unassigned');
      });
      return !hasRoomId && !hasRoomNum && !hasGroupRoom;
    });
  }, [reservations]);

  // Filtered and deduplicated rooms list
  const filteredRooms = useMemo(() => {
    const seenRooms = new Map();

    rooms.forEach((r) => {
      if (!r) return;
      // Room type filter
      if (selectedRoomType !== 'ALL' && r.roomTypeId !== selectedRoomType) {
        return;
      }
      // Status filter
      if (selectedStatus !== 'ALL') {
        const isOcc = reservations.some((res) => isResOccupyingRoom(res, r));
        if (selectedStatus === 'occupied' && !isOcc) return;
        if (selectedStatus === 'clean' && (isOcc || (r.status !== 'clean' && r.status !== 'occupied' && !!r.status))) return;
        if (selectedStatus !== 'occupied' && selectedStatus !== 'clean' && (isOcc || r.status !== selectedStatus)) return;
      }

      // Canonical numeric room key: "205" for "rm_205", "205", "room_205", etc.
      const rawNum = String(r.roomNumber || r.id || '')
        .replace(/^(rm_|room_|room)/i, '')
        .trim();
      const digitMatch = rawNum.match(/\d+/);
      const canonicalKey = digitMatch ? digitMatch[0] : rawNum.toLowerCase();

      if (!canonicalKey) return;

      const existing = seenRooms.get(canonicalKey);
      if (!existing) {
        seenRooms.set(canonicalKey, r);
      } else {
        // In case of conflict (e.g. 205 Deluxe vs 205 SUPERIOR on Floor 2),
        // prefer canonical id starting with rm_ and floor 2's SUPERIOR room type
        const existingIsCanon = String(existing.id || '').startsWith('rm_');
        const rIsCanon = String(r.id || '').startsWith('rm_');
        const rIsSuperior = String(r.roomTypeName || r.roomType || '').toUpperCase().includes('SUPERIOR');
        if ((rIsCanon && !existingIsCanon) || (canonicalKey.startsWith('2') && rIsSuperior)) {
          seenRooms.set(canonicalKey, r);
        }
      }
    });

    return Array.from(seenRooms.values());
  }, [rooms, reservations, selectedRoomType, selectedStatus]);

  // Group rooms by Floor (default matching specification) or Room Type
  const groupedRooms = useMemo(() => {
    if (groupBy === 'floor') {
      const map = {};
      filteredRooms.forEach((r) => {
        const cleanNum = String(r.roomNumber || r.id || '').replace(/\D/g, '');
        const floorVal = String(r.floor || (cleanNum ? cleanNum.charAt(0) : '1')).trim();
        const floorKey = floorVal || '1';

        if (!map[floorKey]) {
          const num = parseInt(floorKey, 10);
          let title = `${floorKey.toUpperCase()} FLOOR`;
          if (!isNaN(num)) {
            const suffix = num === 1 ? 'ST' : num === 2 ? 'ND' : num === 3 ? 'RD' : 'TH';
            title = `${num}${suffix} FLOOR`;
          }
          map[floorKey] = {
            id: `floor_${floorKey}`,
            title,
            floorNum: isNaN(num) ? 99 : num,
            rooms: []
          };
        }
        map[floorKey].rooms.push(r);
      });

      // Ensure room numbers are sorted numerically (101, 102, 201, 202)
      Object.values(map).forEach((g) => {
        g.rooms.sort((a, b) =>
          (a.roomNumber || '').localeCompare(b.roomNumber || '', undefined, { numeric: true })
        );
      });

      // Return floors sorted in ascending order (1st floor, 2nd floor, 3rd floor...)
      return Object.values(map)
        .filter((g) => g.rooms.length > 0)
        .sort((a, b) => a.floorNum - b.floorNum);
    }

    // Default: Group rooms by room type
    const map = {};
    roomTypes.forEach((rt) => {
      map[rt.id] = { id: rt.id, type: rt, title: rt.name, rooms: [] };
    });
    filteredRooms.forEach((r) => {
      let targetId = r.roomTypeId;
      if (!map[targetId]) {
        // Try matching by name or code
        const matched = roomTypes.find(
          rt => rt.id === targetId ||
                rt.code === targetId ||
                rt.name?.toLowerCase() === String(r.roomTypeName || r.roomType || targetId || '').toLowerCase()
        );
        if (matched) {
          targetId = matched.id;
        } else {
          const cleanNum = String(r.roomNumber || '').replace(/\D/g, '');
          if (cleanNum.startsWith('2')) {
            targetId = roomTypes.find(rt => rt.id === 'rt_supirior' || rt.name?.toLowerCase().includes('supirior'))?.id || roomTypes[0]?.id;
          } else if (cleanNum.startsWith('3')) {
            targetId = roomTypes.find(rt => rt.id === 'rt_double_single' || rt.name?.toLowerCase().includes('double'))?.id || roomTypes[0]?.id;
          } else {
            targetId = roomTypes.find(rt => rt.id === 'rt_semi_deluxe' || rt.name?.toLowerCase().includes('semi') || rt.name?.toLowerCase().includes('delux'))?.id || roomTypes[0]?.id;
          }
        }
      }
      if (map[targetId]) {
        map[targetId].rooms.push(r);
      }
    });
    // Ensure room numbers are sorted numerically (101, 102, 201, 202)
    Object.values(map).forEach((g) => {
      g.rooms.sort((a, b) =>
        (a.roomNumber || '').localeCompare(b.roomNumber || '', undefined, { numeric: true })
      );
    });
    // Order: 1. SEMI DELUXE, 2. SUPIRIOR, 3. DELUXE, 4. DOUBLE SINGLE
    const orderMap = { 'SEMI DELUXE': 1, 'SUPIRIOR': 2, 'DELUXE': 3, 'DOUBLE SINGLE': 4 };
    return Object.values(map)
      .filter((g) => g.rooms.length > 0)
      .sort((a, b) => {
        const orderA = orderMap[a.type?.name] || 99;
        const orderB = orderMap[b.type?.name] || 99;
        if (orderA !== orderB) return orderA - orderB;
        return String(a.type?.name || '').localeCompare(String(b.type?.name || ''));
      });
  }, [groupBy, roomTypes, filteredRooms]);

  // Selected room type label for button
  const selectedRoomTypeLabel = useMemo(() => {
    if (selectedRoomType === 'ALL') return 'All Rooms';
    const found = roomTypes.find((rt) => rt.id === selectedRoomType);
    return found ? found.name : 'All Rooms';
  }, [selectedRoomType, roomTypes]);

  // Selected status label for button
  const selectedStatusLabel = useMemo(() => {
    switch (selectedStatus) {
      case 'clean': return 'Available';
      case 'occupied': return 'Occupied';
      case 'maintenance': return 'Maintenance';
      case 'dirty': return 'Dirty';
      default: return 'All Statuses';
    }
  }, [selectedStatus]);

  // Selection toggle
  const handleToggleSelect = (roomId) => {
    setSelectedRooms((prev) => {
      const next = new Set(prev);
      if (next.has(roomId)) {
        next.delete(roomId);
      } else {
        next.add(roomId);
      }
      return next;
    });
  };

  // Batch status update
  const handleBatchStatus = (newStatus) => {
    if (newStatus === 'clean') {
      const targetRooms = rooms.filter((r) => selectedRooms.has(r.id));
      if (targetRooms.length > 0) {
        setCleanDrawerRooms(targetRooms);
        return;
      }
    }
    if (newStatus === 'dirty') {
      const targetRooms = rooms.filter((r) => selectedRooms.has(r.id));
      if (targetRooms.length > 0) {
        setDirtyConfirmRooms(targetRooms);
        return;
      }
    }
    if (onUpdateStatus) {
      selectedRooms.forEach((roomId) => {
        onUpdateStatus(roomId, newStatus);
      });
    }
    setSelectedRooms(new Set());
  };

  return (
    <div className="room-view-container">
      {/* 1. Top Filter Bar */}
      <div className="room-view-top-bar">
        
        {/* Left Controls: Filter Icon + All Rooms Dropdown + All Statuses Dropdown */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          
          {/* Funnel / Filter button */}
          <button
            type="button"
            className="room-view-icon-btn"
            title="Filter View"
          >
            <span className="material-symbols-outlined select-none" style={{ fontSize: '18px' }}>
              filter_list
            </span>
          </button>

          {/* All Rooms Dropdown (Image 4) */}
          <div className="relative" ref={roomsDropdownRef} style={{ position: 'relative' }}>
            <button
              type="button"
              className="room-view-select-btn"
              onClick={() => setIsRoomsOpen(!isRoomsOpen)}
            >
              <span className="material-symbols-outlined select-none text-blue-600" style={{ fontSize: '18px' }}>
                category
              </span>
              <span>{selectedRoomTypeLabel}</span>
              <span className="material-symbols-outlined select-none text-slate-400" style={{ fontSize: '18px' }}>
                {isRoomsOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {/* All Rooms Popover Menu */}
            {isRoomsOpen && (
              <div className="room-view-dropdown-popover" style={{ width: '180px' }}>
                <div
                  className="room-view-dropdown-item"
                  onClick={() => { setSelectedRoomType('ALL'); setIsRoomsOpen(false); }}
                >
                  <span className="font-semibold text-sm text-slate-800">All Rooms</span>
                  {selectedRoomType === 'ALL' && (
                    <span className="material-symbols-outlined text-blue-600 ml-auto" style={{ fontSize: '18px' }}>
                      check
                    </span>
                  )}
                </div>
                {roomTypes.map((rt) => (
                  <div
                    key={rt.id}
                    className="room-view-dropdown-item"
                    onClick={() => { setSelectedRoomType(rt.id); setIsRoomsOpen(false); }}
                  >
                    <span className="font-medium text-sm text-slate-800">{rt.name}</span>
                    {selectedRoomType === rt.id && (
                      <span className="material-symbols-outlined text-blue-600 ml-auto" style={{ fontSize: '18px' }}>
                        check
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* All Statuses Dropdown (Image 1 & Image 3) */}
          <div className="relative" ref={statusDropdownRef} style={{ position: 'relative' }}>
            <button
              type="button"
              className="room-view-select-btn"
              onClick={() => setIsStatusOpen(!isStatusOpen)}
            >
              <span className="material-symbols-outlined select-none text-blue-600" style={{ fontSize: '18px' }}>
                grid_view
              </span>
              <span>{selectedStatusLabel}</span>
              <span className="material-symbols-outlined select-none text-slate-400" style={{ fontSize: '18px' }}>
                {isStatusOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {/* All Statuses Popover Menu */}
            {isStatusOpen && (
              <div className="room-view-dropdown-popover" style={{ width: '220px' }}>
                {/* 1. All Statuses */}
                <div
                  className="room-view-dropdown-rich-item"
                  onClick={() => { setSelectedStatus('ALL'); setIsStatusOpen(false); }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: '#1e293b' }}>All Statuses</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Show all rooms</div>
                  </div>
                  {selectedStatus === 'ALL' && (
                    <span className="material-symbols-outlined text-blue-600" style={{ fontSize: '18px' }}>
                      check
                    </span>
                  )}
                </div>

                {/* 2. Available */}
                <div
                  className="room-view-dropdown-rich-item"
                  onClick={() => { setSelectedStatus('clean'); setIsStatusOpen(false); }}
                >
                  <div style={{ width: '26px', height: '26px', borderRadius: '9999px', backgroundColor: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span className="material-symbols-outlined select-none" style={{ fontSize: '15px' }}>check_circle</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: '13px', color: '#1e293b' }}>Available</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Ready for check-in</div>
                  </div>
                  {selectedStatus === 'clean' && (
                    <span className="material-symbols-outlined text-blue-600" style={{ fontSize: '18px' }}>
                      check
                    </span>
                  )}
                </div>

                {/* 3. Occupied */}
                <div
                  className="room-view-dropdown-rich-item"
                  onClick={() => { setSelectedStatus('occupied'); setIsStatusOpen(false); }}
                >
                  <div style={{ width: '26px', height: '26px', borderRadius: '9999px', backgroundColor: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span className="material-symbols-outlined select-none" style={{ fontSize: '15px' }}>person</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: '13px', color: '#1e293b' }}>Occupied</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Currently occupied</div>
                  </div>
                  {selectedStatus === 'occupied' && (
                    <span className="material-symbols-outlined text-blue-600" style={{ fontSize: '18px' }}>
                      check
                    </span>
                  )}
                </div>

                {/* 4. Maintenance */}
                <div
                  className="room-view-dropdown-rich-item"
                  onClick={() => { setSelectedStatus('maintenance'); setIsStatusOpen(false); }}
                >
                  <div style={{ width: '26px', height: '26px', borderRadius: '9999px', backgroundColor: '#fff7ed', color: '#ea580c', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span className="material-symbols-outlined select-none" style={{ fontSize: '15px' }}>build</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: '13px', color: '#1e293b' }}>Maintenance</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Out of order</div>
                  </div>
                  {selectedStatus === 'maintenance' && (
                    <span className="material-symbols-outlined text-blue-600" style={{ fontSize: '18px' }}>
                      check
                    </span>
                  )}
                </div>

                {/* 5. Dirty */}
                <div
                  className="room-view-dropdown-rich-item"
                  onClick={() => { setSelectedStatus('dirty'); setIsStatusOpen(false); }}
                >
                  <div style={{ width: '26px', height: '26px', borderRadius: '9999px', backgroundColor: '#fff1f2', color: '#e11d48', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <span className="material-symbols-outlined select-none" style={{ fontSize: '15px' }}>cleaning_services</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: '13px', color: '#1e293b' }}>Dirty</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Needs cleaning</div>
                  </div>
                  {selectedStatus === 'dirty' && (
                    <span className="material-symbols-outlined text-blue-600" style={{ fontSize: '18px' }}>
                      check
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Group By Floors vs Room Types Toggle */}
          <div className="hk-group-toggle-wrap">
            <button
              type="button"
              className={`hk-group-toggle-btn ${groupBy === 'floor' ? 'active' : ''}`}
              onClick={() => setGroupBy('floor')}
              title="Group by Floors (1st Floor, 2nd Floor...)"
            >
              Floors
            </button>
            <button
              type="button"
              className={`hk-group-toggle-btn ${groupBy === 'type' ? 'active' : ''}`}
              onClick={() => setGroupBy('type')}
              title="Group by Room Types"
            >
              Room Types
            </button>
          </div>
        </div>

        {/* Right Controls: Status Legend */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          {/* Status Legend Pills */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '12px', fontWeight: 600, color: '#475569' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '9999px', backgroundColor: '#22c55e' }} />
              <span>Available ({counts.available})</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '9999px', backgroundColor: '#3b82f6' }} />
              <span>Occupied ({counts.occupied})</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '9999px', backgroundColor: '#f59e0b' }} />
              <span>Maintenance ({counts.maintenance})</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '9999px', backgroundColor: '#ef4444' }} />
              <span>Dirty ({counts.dirty})</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Floating Batch Action Bar (when rooms selected) */}
      {selectedRooms.size > 0 && (
        <div style={{
          backgroundColor: '#0f172a',
          color: '#ffffff',
          padding: '10px 20px',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '20px',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.2)'
        }}>
          <span style={{ fontSize: '13px', fontWeight: 600 }}>
            {selectedRooms.size} room{selectedRooms.size > 1 ? 's' : ''} selected
          </span>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                const selectedList = rooms
                  .filter((r) => selectedRooms.has(r.id))
                  .sort((a, b) =>
                    String(a.roomNumber || a.id).localeCompare(String(b.roomNumber || b.id), undefined, { numeric: true })
                  );
                const bookableRooms = selectedList.filter((r) => {
                  const isOcc = reservations.some((res) => isResOccupyingRoom(res, r));
                  const st = String(r.status || '').toLowerCase();
                  return !isOcc && st !== 'dirty' && st !== 'maintenance' && st !== 'out_of_order';
                });
                if (bookableRooms.length === 0) {
                  alert('Please select at least one Available (clean) room to create a reservation.');
                  return;
                }
                const targetIds = bookableRooms.map((r) => r.id);
                setSelectedRooms(new Set());
                if (onNewReservation) {
                  onNewReservation(targetIds.length === 1 ? targetIds[0] : targetIds);
                } else {
                  navigate('/reservations/create');
                }
              }}
              style={{
                backgroundColor: '#2563eb',
                color: '#ffffff',
                border: 'none',
                padding: '6px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <PlusCircle size={15} />
              <span>Create Reservation ({selectedRooms.size})</span>
            </button>
            <button
              type="button"
              onClick={() => handleBatchStatus('clean')}
              style={{ backgroundColor: '#059669', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
            >
              Mark Clean
            </button>
            <button
              type="button"
              onClick={() => handleBatchStatus('dirty')}
              style={{ backgroundColor: '#dc2626', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
            >
              Mark Dirty
            </button>
            <button
              type="button"
              onClick={() => {
                const targetId = Array.from(selectedRooms)[0];
                handleOpenMaintenance(targetId);
              }}
              style={{ backgroundColor: '#d97706', color: '#fff', border: 'none', padding: '6px 14px', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
            >
              Mark Maintenance
            </button>
            <button
              type="button"
              onClick={() => setSelectedRooms(new Set())}
              style={{ backgroundColor: 'transparent', color: '#94a3b8', border: '1px solid #334155', padding: '6px 12px', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* 3. Room Groups by Category or Floor */}
      {groupedRooms.length === 0 ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '4rem 1.5rem',
            textAlign: 'center',
            color: '#64748b',
            border: '1px dashed #cbd5e1',
            borderRadius: '14px',
            backgroundColor: '#f8fafc',
            marginTop: '0.5rem'
          }}
        >
          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', marginBottom: '0.35rem' }}>
            {rooms.length === 0 ? 'No rooms added yet' : 'No rooms match the current filter'}
          </div>
          <div style={{ fontSize: '0.86rem', maxWidth: '420px' }}>
            {rooms.length === 0
              ? 'Go to Properties → Rooms to add room types and physical rooms for this hotel.'
              : 'Try changing the Room Type or Status filter above to view your rooms.'}
          </div>
        </div>
      ) : (
      <div className="flex flex-col gap-8">
        {groupedRooms.map((group) => {
          const rt = group.type;
          const unassignedCount = rt
            ? unassignedReservations.filter((r) => r.roomTypeId === rt.id).length
            : 0;

          return (
            <section key={group.id} className="hk-category-section">
              {/* Group Header: e.g. 1ST FLOOR 6 Rooms or DELUXE 6 Rooms */}
              <div className="hk-category-header">
                <h3 className="hk-category-title">{group.title}</h3>
                <span className="hk-category-count-badge">
                  {group.rooms.length} {group.rooms.length === 1 ? 'Room' : 'Rooms'}
                </span>
                {unassignedCount > 0 && (
                  <div
                    onClick={() => setIsUnassignedOpen(true)}
                    className="hk-category-unassigned-badge"
                    title="View unassigned bookings"
                  >
                    <AlertCircle size={13} strokeWidth={2.2} style={{ flexShrink: 0 }} />
                    <span>{unassignedCount} Unassigned</span>
                  </div>
                )}
              </div>

              {/* Room Cards Grid */}
              <div className="hk-cards-grid">
                {group.rooms.map((room) => {
                  // Only actively checked-in / in-house reservations occupy a room.
                  // Checked-out, cancelled, no-show, or un-checked-in reservations never mark a room Occupied.
                  const activeRes = reservations.find((r) => isResOccupyingRoom(r, room)) || null;

                  return (
                    <RoomCard
                      key={room.id}
                      room={room}
                      roomTypes={roomTypes}
                      isSelected={selectedRooms.has(room.id)}
                      onToggleSelect={handleToggleSelect}
                      onUpdateStatus={onUpdateStatus}
                      onRequestMarkClean={(rm) => setCleanDrawerRooms([rm])}
                      onRequestMarkDirty={(rm) => setDirtyConfirmRooms([rm])}
                      onOpenMaintenance={(r) => handleOpenMaintenance(r)}
                      onOpenReservation={(r) => {
                        if (onNewReservation) {
                          onNewReservation(r?.id || r?.roomNumber);
                        } else {
                          navigate('/reservations/create');
                        }
                      }}
                      onNewReservation={(roomId) => {
                        if (onNewReservation) {
                          onNewReservation(roomId);
                        } else {
                          navigate('/reservations/create');
                        }
                      }}
                      onClick={() => {
                        if (activeRes) {
                          setSelectedDrawerReservation(activeRes);
                          if (onSelectReservation) {
                            onSelectReservation(activeRes);
                          }
                        }
                      }}
                      activeReservation={activeRes}
                    />
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      )}

      {/* 4. Unassigned Bookings Modal */}
      {isUnassignedOpen && (
        <div
          onClick={() => setIsUnassignedOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '16px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '520px',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.14)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    backgroundColor: unassignedReservations.length > 0 ? '#fffbeb' : '#f0fdf4',
                    border: `1px solid ${unassignedReservations.length > 0 ? '#fde68a' : '#bbf7d0'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  {unassignedReservations.length > 0 ? (
                    <AlertCircle size={18} color="#d97706" />
                  ) : (
                    <CheckCircle2 size={18} color="#16a34a" />
                  )}
                </div>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: '#0f172a' }}>
                  Unassigned Reservations ({unassignedReservations.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsUnassignedOpen(false)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: '6px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  color: '#64748b',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 18px 0', lineHeight: 1.5 }}>
              These reservations have confirmed dates and room types but have not been assigned a specific room number yet.
            </p>

            {unassignedReservations.length === 0 ? (
              <div
                style={{
                  padding: '24px 16px',
                  borderRadius: '10px',
                  border: '1px solid #dcfce7',
                  backgroundColor: '#f0fdf4',
                  textAlign: 'center',
                  marginBottom: '20px'
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '14px', color: '#166534', marginBottom: '4px' }}>
                  All rooms are assigned
                </div>
                <div style={{ fontSize: '12.5px', color: '#15803d' }}>
                  There are currently no unassigned reservations pending room allocation.
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px', maxHeight: '320px', overflowY: 'auto' }}>
                {unassignedReservations.map((res) => {
                  const candidateRoom =
                    rooms.find(
                      (rm) =>
                        rm.roomTypeId === res.roomTypeId &&
                        rm.status !== 'maintenance' &&
                        !reservations.some((other) => isResOccupyingRoom(other, rm))
                    ) ||
                    rooms.find(
                      (rm) =>
                        rm.status !== 'maintenance' &&
                        !reservations.some((other) => isResOccupyingRoom(other, rm))
                    );

                  const rtLabel =
                    res.roomTypeName ||
                    roomTypes.find((t) => t.id === res.roomTypeId)?.name ||
                    'Room';

                  return (
                    <div
                      key={res.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: '10px',
                        border: '1px solid #fed7aa',
                        backgroundColor: '#fffbeb',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px'
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '13.5px', color: '#1e293b' }}>
                          {res.primaryGuest?.name || res.guestName || 'Guest'}{' '}
                          <span style={{ color: '#64748b', fontWeight: 600 }}>
                            ({res.bookingReference || res.id})
                          </span>
                        </div>
                        <div style={{ fontSize: '12px', color: '#92400e', marginTop: '3px' }}>
                          {rtLabel} • {res.checkInDate} to {res.checkOutDate}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!candidateRoom}
                        onClick={() => {
                          if (!candidateRoom) return;
                          const assigned = pmsStore.assignRoom(res.id, candidateRoom.id);
                          if (assigned) {
                            if (unassignedReservations.length <= 1) {
                              setIsUnassignedOpen(false);
                            }
                            const toast = document.createElement('div');
                            toast.className = 'pms-toast-notification';
                            toast.innerHTML = `<span>✅ Room ${candidateRoom.roomNumber} assigned to ${res.primaryGuest?.name || 'reservation'}.</span>`;
                            document.body.appendChild(toast);
                            setTimeout(() => toast.remove(), 2800);
                          }
                        }}
                        style={{
                          padding: '7px 14px',
                          backgroundColor: candidateRoom ? '#2563eb' : '#cbd5e1',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '8px',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          cursor: candidateRoom ? 'pointer' : 'not-allowed',
                          whiteSpace: 'nowrap',
                          flexShrink: 0
                        }}
                      >
                        {candidateRoom ? `Assign Room ${candidateRoom.roomNumber}` : 'No Room Free'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setIsUnassignedOpen(false)}
                className="room-view-select-btn"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Block Room Slide-over Drawer (Exact Match to OTAL PMS Specification) */}
      <BlockRoomDrawer
        isOpen={!!maintenanceRoom}
        onClose={() => {
          setMaintenanceRoom(null);
          setIsReasonOpen(false);
          setIsRoomTypeOpen(false);
          setIsRoomSelectOpen(false);
        }}
        roomType={blockRoomType?.name || 'Delux Room'}
        roomNumber={blockSelectedRoom?.roomNumber || '101'}
        initialCheckIn={blockCheckIn || '2026-11-02'}
        initialCheckOut={blockCheckOut || '2026-11-02'}
        initialReason={blockReason || (blockSelectedRoom?.status === 'maintenance' && blockSelectedRoom?.notes ? blockSelectedRoom.notes : '')}
        availableRooms={rooms.map(rm => ({
          ...rm,
          roomTypeName: roomTypes.find(rt => rt.id === rm.roomTypeId)?.name || 'Delux Room'
        }))}
        availableRoomTypes={roomTypes}
        isBlocked={blockSelectedRoom?.status === 'maintenance'}
        onRelease={() => {
          if (onUpdateStatus && blockSelectedRoom) {
            onUpdateStatus(blockSelectedRoom.id, 'clean');
          }
          setMaintenanceRoom(null);
        }}
        onApply={(data) => {
          const targetRoom = (data?.roomNumber && rooms.find(rm => rm.roomNumber === data.roomNumber))
            || blockSelectedRoom
            || maintenanceRoom;
          if (targetRoom) {
            const finalReason = data.reason || 'Maintenance';
            pmsStore.addMaintenanceBlock({
              roomId: targetRoom.id,
              startDate: data.checkIn,
              endDate: data.checkOut,
              reason: finalReason
            });
            if (onUpdateStatus) {
              onUpdateStatus(targetRoom.id, 'maintenance', {
                notes: finalReason,
                startDate: data.checkIn,
                endDate: data.checkOut
              });
            }
          }
          setMaintenanceRoom(null);
        }}
        onClear={() => {
          setBlockReason('');
          setBlockCheckIn('2026-11-02');
          setBlockCheckOut('2026-11-02');
        }}
      />

      {/* 6. Booking Details Slide-over Drawer (Matching Reference Image 2) */}
      <BookingDetailsDrawer
        isOpen={!!selectedDrawerReservation}
        onClose={() => setSelectedDrawerReservation(null)}
        reservation={
          selectedDrawerReservation
            ? (reservations.find((r) => r.id === selectedDrawerReservation.id) || selectedDrawerReservation)
            : null
        }
        onEditReservation={(res) => {
          setSelectedDrawerReservation(null);
          const targetId = res?.id || (res?.bookingReference ? res.bookingReference.replace('#', '').toLowerCase() : 'res_1');
          navigate(`/reservations/${targetId}/edit`);
        }}
      />

      {/* 7. Mark Room Clean Slide-over Drawer (captures cleaner name & cleaning time) */}
      <MarkCleanDrawer
        isOpen={cleanDrawerRooms.length > 0}
        onClose={() => setCleanDrawerRooms([])}
        rooms={cleanDrawerRooms}
        roomTypes={roomTypes}
        onConfirmClean={({ rooms: targetRooms, cleanedBy, cleanedDate, cleanedTime, cleanedTimeFormatted, notes }) => {
          if (onUpdateStatus) {
            targetRooms.forEach((rm) => {
              onUpdateStatus(rm.id, 'clean', {
                cleanedBy,
                cleanedDate,
                cleanedTime,
                cleanedTimeFormatted,
                notes
              });
            });
          }
          setSelectedRooms(new Set());
          setCleanDrawerRooms([]);
        }}
      />

      {/* 8. Mark Room Dirty Confirmation Modal */}
      {dirtyConfirmRooms.length > 0 && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
            padding: '1rem'
          }}
          onClick={() => setDirtyConfirmRooms([])}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '420px',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.18)',
              border: '1px solid #e2e8f0',
              overflow: 'hidden'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '1.25rem 1.35rem 1rem', display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  backgroundColor: '#fef3c7',
                  color: '#d97706',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                <AlertCircle size={20} />
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700, color: '#0f172a' }}>
                  {dirtyConfirmRooms.length === 1
                    ? `Mark Room ${String(dirtyConfirmRooms[0].roomNumber || dirtyConfirmRooms[0].id).replace(/^rm_/, '')} as Dirty?`
                    : `Mark ${dirtyConfirmRooms.length} Rooms as Dirty?`}
                </h3>
                <p style={{ margin: '0.4rem 0 0', fontSize: '0.86rem', color: '#475569', lineHeight: 1.45 }}>
                  {dirtyConfirmRooms.length === 1
                    ? `Room ${String(dirtyConfirmRooms[0].roomNumber || dirtyConfirmRooms[0].id).replace(/^rm_/, '')} will be marked as Dirty and cannot be assigned for check-in until it is marked clean.`
                    : `Rooms ${dirtyConfirmRooms.map((r) => String(r.roomNumber || r.id).replace(/^rm_/, '')).join(', ')} will be marked as Dirty until cleaned.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDirtyConfirmRooms([])}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#64748b',
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'flex',
                  alignItems: 'center'
                }}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                padding: '0.85rem 1.35rem',
                backgroundColor: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.6rem'
              }}
            >
              <button
                type="button"
                onClick={() => setDirtyConfirmRooms([])}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onUpdateStatus) {
                    dirtyConfirmRooms.forEach((rm) => {
                      onUpdateStatus(rm.id, 'dirty');
                    });
                  }
                  setSelectedRooms(new Set());
                  setDirtyConfirmRooms([]);
                }}
                style={{
                  padding: '0.5rem 1.05rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#d97706',
                  color: '#ffffff',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Mark Dirty
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
