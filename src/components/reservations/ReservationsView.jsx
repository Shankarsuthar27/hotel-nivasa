import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Home,
  Plus,
  Filter,
  Search,
  Calendar,
  CalendarCheck,
  Tag,
  Star,
  FileSpreadsheet,
  Users,
  User,
  List,
  LayoutGrid,
  MoreVertical,
  Edit3,
  BedDouble,
  X,
  Ban,
  Printer,
  ChevronRight,
  LogIn,
  LogOut,
  Smile,
  ChevronDown
} from 'lucide-react';
import { exportReservationsToExcel } from '../../services/exportService';
import { pmsStore } from '../../services/pmsStore';
import ReservationCard from './ReservationCard';
import EditReservationView from './EditReservationView';
import GuestCheckInModal from './GuestCheckInModal';
import GuestCheckOutModal from './GuestCheckOutModal';
import BookingDetailsDrawer from './BookingDetailsDrawer';
import GroupReservationListDrawer from './GroupReservationListDrawer';
import CancelReservationModal from './CancelReservationModal';
import SlidingTabBar from '../common/SlidingTabBar';
import Can from '../common/Can';
import { hasPermission } from '../../utils/permissions';
import ReservationsToolbar from './ReservationsToolbar';
import ReservationsListView from './ReservationsListView';
import AmendStayDrawer from './AmendStayDrawer';

// Custom Icons for exact pixel match
const VenusIcon = ({ size = 15, color = "#db2777" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="8" r="5" />
    <line x1="12" y1="13" x2="12" y2="21" />
    <line x1="9" y1="17" x2="15" y2="17" />
  </svg>
);

const BedIcon = ({ size = 18, color = "#2563eb" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 4v16" />
    <path d="M2 8h18a2 2 0 0 1 2 2v10" />
    <path d="M2 17h20" />
    <path d="M6 8v9" />
  </svg>
);

export default function ReservationsView({
  reservations = [],
  property,
  currentUser,
  rooms = [],
  roomTypes = [],
  initialTab = 'all',
  initialStatusFilter = 'all',
  onAssignRoom,
  onCheckIn,
  onUndoCheckIn,
  onCheckOut,
  onSelectReservation,
  onEditReservation,
  onNewReservation,
  onOpenRoomMove,
  onOpenVoucher,
  onOpenInvoice,
  onCancelReservation,
  onDeleteReservation,
  onNoShowReservation,
  onUpdateReservation,
  onPostPendingCharges,
  onAddFolioCharge,
  onAddFolioPayment,
  onVoidPayment,
  onAddFolioTransaction,
  onSettleFolio
}) {
  // Navigation & View Mode
  const [activeTab, setActiveTab] = useState(initialTab || 'all'); // 'all' | 'arrivals' | 'in_house' | 'departures'
  const [viewMode, setViewMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem('reservations_view_mode');
      return saved === 'grid' || saved === 'list' ? saved : 'list';
    } catch {
      return 'list';
    }
  }); // 'list' | 'grid'

  useEffect(() => {
    try {
      window.localStorage.setItem('reservations_view_mode', viewMode);
    } catch {
      // Ignore storage errors
    }
  }, [viewMode]);

  useEffect(() => {
    if (initialTab && initialTab !== activeTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);
  const [bookingType, setBookingType] = useState('ALL'); // 'ALL' | 'GROUP'
  const [editingReservation, setEditingReservation] = useState(null);

  // Workflow Modals: Step 2 Check-in & Step 4 Check-out
  const [checkInModalRes, setCheckInModalRes] = useState(null);
  const [checkOutModalRes, setCheckOutModalRes] = useState(null);

  // OTAL Spec Booking Details Side Drawer (closed by default on navigation)
  const [drawerReservation, setDrawerReservation] = useState(null);
  const [groupListReservation, setGroupListReservation] = useState(null);
  const [cancellingRes, setCancellingRes] = useState(null);
  const [deletingRes, setDeletingRes] = useState(null);
  const [undoCheckInRes, setUndoCheckInRes] = useState(null);
  const [amendStayReservation, setAmendStayReservation] = useState(null);

  // Filters (persist selected status filter across view switches & reloads)
  const [statusFilter, setStatusFilter] = useState(() => {
    if (initialStatusFilter && initialStatusFilter !== 'all') {
      return initialStatusFilter;
    }
    try {
      return localStorage.getItem('pms_reservations_status_filter') || 'all';
    } catch {
      return 'all';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('pms_reservations_status_filter', statusFilter);
    } catch {
      // Ignore storage errors
    }
  }, [statusFilter]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [filterVip, setFilterVip] = useState(false);
  const [filterSingleLady, setFilterSingleLady] = useState(false);

  const handleResetFilters = () => {
    setStatusFilter('all');
    setSourceFilter('all');
    setFilterVip(false);
    setFilterSingleLady(false);
    setSearchQuery('');
    setFromDate('');
    setToDate('');
    setBookingType('ALL');
  };

  // Dropdown menu state
  const [openMenuId, setOpenMenuId] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!openMenuId) return;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

  const businessDate = property?.businessDate || '2026-10-26';

  const getNormalizedStatus = (r) =>
    String(r?.status || '').toLowerCase().replace(/[\s-]+/g, '_');

  const getDepartureDate = (r) => {
    const raw = r?.actualCheckOutDate || r?.checkOutDate || '';
    return String(raw).split('T')[0];
  };

  const hasDateRange = Boolean(fromDate || toDate);

  // Pagination state (50 reservations per page so recent & past bookings are visible together)
  const PAGE_SIZE = 50;
  const [currentPage, setCurrentPage] = useState(1);

  // Calculate dynamic tab counts
  const counts = useMemo(() => {
    const departuresList = reservations.filter((r) => {
      const norm = getNormalizedStatus(r);
      const depDate = getDepartureDate(r);
      if (hasDateRange) {
        if (norm !== 'checked_out' && norm !== 'in_house') return false;
        if (fromDate && (!depDate || depDate < fromDate)) return false;
        if (toDate && (!depDate || depDate > toDate)) return false;
        return true;
      }
      return norm === 'checked_out';
    });

    return {
      all: reservations.length,
      arrivals: reservations.filter((r) => getNormalizedStatus(r) === 'confirmed').length,
      in_house: reservations.filter((r) => getNormalizedStatus(r) === 'in_house').length,
      departures: departuresList.length
    };
  }, [reservations, fromDate, toDate, hasDateRange]);

  const statusTabs = useMemo(
    () => [
      { id: 'all', label: 'Reservations', count: counts.all },
      { id: 'arrivals', label: 'Arrivals', count: counts.arrivals },
      { id: 'in_house', label: 'In-house', count: counts.in_house },
      { id: 'departures', label: 'Departures', count: counts.departures }
    ],
    [counts.all, counts.arrivals, counts.in_house, counts.departures]
  );

  // Filter reservations
  const filteredReservations = useMemo(() => {
    return reservations.filter((r) => {
      const normStatus = getNormalizedStatus(r);
      const depDate = getDepartureDate(r);
      const arrDate = String(r?.checkInDate || '').split('T')[0];

      // Tab filter
      if (activeTab === 'arrivals' && normStatus !== 'confirmed') return false;
      if (activeTab === 'in_house' && normStatus !== 'in_house') return false;
      if (activeTab === 'departures') {
        // Default (no date range): show recent check-outs
        // With date range selected: show departures matching that departure/check-out date range
        if (hasDateRange) {
          if (normStatus !== 'checked_out' && normStatus !== 'in_house') return false;
        } else {
          if (normStatus !== 'checked_out') return false;
        }
      }

      // Status dropdown filter
      if (statusFilter === 'all_active') {
        // Do not let the default "All Active" filter hide checked-out reservations on the Departures tab
        if (activeTab !== 'departures' && normStatus !== 'confirmed' && normStatus !== 'in_house') {
          return false;
        }
      } else if (statusFilter === 'unmapped') {
        if (r.roomId && r.roomNumber && r.roomNumber !== 'Unassigned') return false;
      } else if (statusFilter !== 'all') {
        if (normStatus !== statusFilter) return false;
      }

      // Date range filter
      if (activeTab === 'departures') {
        if (fromDate && (!depDate || depDate < fromDate)) return false;
        if (toDate && (!depDate || depDate > toDate)) return false;
      } else if (activeTab === 'arrivals') {
        if (fromDate && (!arrDate || arrDate < fromDate)) return false;
        if (toDate && (!arrDate || arrDate > toDate)) return false;
      } else {
        if (fromDate && (!arrDate || arrDate < fromDate)) return false;
        if (toDate && (!depDate || depDate > toDate)) return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const nameMatch =
          r.primaryGuest?.name?.toLowerCase().includes(q) ||
          r.guestName?.toLowerCase().includes(q);
        const refMatch = r.bookingReference?.toLowerCase().includes(q);
        const phoneMatch = r.primaryGuest?.phone?.toLowerCase().includes(q);
        const emailMatch = r.primaryGuest?.email?.toLowerCase().includes(q);
        const roomMatch = r.roomNumber?.toString().includes(q);
        if (!nameMatch && !refMatch && !phoneMatch && !emailMatch && !roomMatch) return false;
      }

      // Booking source filter
      if (sourceFilter !== 'all' && r.bookingSource !== sourceFilter) return false;

      // Flags
      if (filterVip && !r.isVIP) return false;
      if (filterSingleLady && !r.isSingleLady) return false;

      // Booking Type Filter (ALL vs GROUP)
      if (bookingType === 'GROUP') {
        const groupRoomsCount = Array.isArray(r.allocatedRooms) && r.allocatedRooms.length > 0
          ? r.allocatedRooms.length
          : (Array.isArray(r.configuredRooms) ? r.configuredRooms.length : 0);
        const totalRms = Math.max(groupRoomsCount, Number(r.roomsCount) || 1);
        const isGroupBooking = Boolean(r.isGroup) || totalRms > 1;
        if (!isGroupBooking) return false;
      }

      return true;
    }).sort((a, b) => {
      // On Departures tab: sort by most recent check-out / departure date first
      if (activeTab === 'departures') {
        const depKeyA = a.checkedOutAt || a.actualCheckOutDate || a.checkOutDate || a.updatedAt || a.createdAt || '';
        const depKeyB = b.checkedOutAt || b.actualCheckOutDate || b.checkOutDate || b.updatedAt || b.createdAt || '';
        const cmp = String(depKeyB).localeCompare(String(depKeyA));
        if (cmp !== 0) return cmp;
      }

      const dateCmp = String(b.createdAt || b.checkInDate || '').localeCompare(String(a.createdAt || a.checkInDate || ''));
      if (dateCmp !== 0) return dateCmp;
      const numA = parseInt(String(a.bookingReference || a.id || '').match(/\d+/)?.[0] || '0', 10);
      const numB = parseInt(String(b.bookingReference || b.id || '').match(/\d+/)?.[0] || '0', 10);
      return numB - numA;
    });
  }, [
    reservations,
    activeTab,
    statusFilter,
    fromDate,
    toDate,
    hasDateRange,
    searchQuery,
    sourceFilter,
    filterVip,
    filterSingleLady,
    bookingType,
    businessDate
  ]);

  // Reset to page 1 when filters/tab change
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, statusFilter, fromDate, toDate, sourceFilter, filterVip, filterSingleLady, bookingType]);

  const totalResults = filteredReservations.length;
  const totalPages = Math.max(1, Math.ceil(totalResults / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedReservations = useMemo(
    () => filteredReservations.slice(startIdx, startIdx + PAGE_SIZE),
    [filteredReservations, startIdx]
  );
  const showingFrom = totalResults === 0 ? 0 : startIdx + 1;
  const showingTo = Math.min(startIdx + PAGE_SIZE, totalResults);

  const handlePageChange = (nextPage) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setCurrentPage(clamped);
    if (typeof window !== 'undefined') {
      const viewport = document.querySelector('.reservations-viewport') || document.querySelector('.content-viewport');
      if (viewport) viewport.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = [1];
    if (safePage > 3) pages.push('...');
    for (let p = Math.max(2, safePage - 1); p <= Math.min(totalPages - 1, safePage + 1); p++) {
      pages.push(p);
    }
    if (safePage < totalPages - 2) pages.push('...');
    pages.push(totalPages);
    return pages;
  }, [totalPages, safePage]);

  // Export to Excel report
  const handleExport = () => {
    exportReservationsToExcel(filteredReservations, property?.name || 'HOTEL NIVASA');
  };

  const handleEditReservation = (r) => {
    if (!r) return;
    const statusNorm = (r.status || '').toLowerCase().replace('-', '_').replace(' ', '_');
    if (statusNorm === 'no_show') {
      alert('No-Show reservations cannot be edited.');
      return;
    }
    if (onEditReservation) {
      onEditReservation(r);
    } else {
      setEditingReservation(r);
    }
  };

  // If editing a reservation, render full Edit Reservation view matching OTAL spec
  if (editingReservation) {
    const currentRes = reservations.find((r) => r.id === editingReservation.id) || editingReservation;
    const currentStatusNorm = (currentRes?.status || '').toLowerCase().replace('-', '_').replace(' ', '_');
    if (currentStatusNorm === 'no_show') {
      setEditingReservation(null);
      return null;
    }
    return (
      <div className="edit-res-fullscreen-overlay">
        <EditReservationView
          reservation={currentRes}
          property={property}
          rooms={rooms}
          roomTypes={roomTypes}
          onBack={() => setEditingReservation(null)}
          onSave={(updated) => {
            if (onUpdateReservation) onUpdateReservation(updated);
            setEditingReservation(updated);
          }}
          onAssignRoom={onAssignRoom}
          onCheckIn={(resId) => {
            if (onCheckIn) onCheckIn(resId);
            setEditingReservation((prev) => (prev ? { ...prev, status: 'in_house' } : null));
          }}
          onCheckOut={(resId) => {
            if (onCheckOut) onCheckOut(resId);
            setEditingReservation((prev) => (prev ? { ...prev, status: 'checked_out' } : null));
          }}
          onPostPendingCharges={onPostPendingCharges}
          onAddFolioCharge={onAddFolioCharge}
          onAddFolioPayment={onAddFolioPayment}
          onVoidPayment={onVoidPayment}
          onAddFolioTransaction={onAddFolioTransaction}
          onSettleFolio={onSettleFolio}
        />
      </div>
    );
  }

  return (
    <div className="res-page-container">
      {/* 1. Header Bar: Breadcrumb + Open Cash Drawer + Create Reservation Button */}
      <div className="res-header-row">
        <div className="dashboard-breadcrumbs">
          <Home size={14} className="breadcrumb-icon" />
          <span className="breadcrumb-parent">PMS</span>
          <span className="breadcrumb-sep">&gt;</span>
          <span className="breadcrumb-current">Reservations</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Can user={currentUser || pmsStore.getState().currentUser} permission="reservations.create">
            <button
              id="addNavButton"
              type="button"
              className="btn-create-reservation small-title-4"
              onClick={onNewReservation}
            >
              <span
                className="material-symbols-outlined select-none"
                style={{ fontSize: '20px', lineHeight: 1 }}
              >
                add
              </span>
              Create Reservation
            </button>
          </Can>
        </div>
      </div>

      {/* 2. Status Tabs Bar with Smooth Sliding Active Underline Indicator */}
      <SlidingTabBar
        tabs={statusTabs}
        activeTab={activeTab}
        onChange={(tabId) => setActiveTab(tabId)}
        className="mb-1"
        ariaLabel="Reservation status views"
      />

      {/* 3. Horizontal Filter Bar & Actions (Exact OTAL PMS Specification) */}
      <ReservationsToolbar
        statusFilter={statusFilter}
        onStatusFilterChange={(val) => {
          setStatusFilter(val);
          if (val === 'cancelled' || val === 'no_show' || val === 'all' || val === 'unmapped') {
            setActiveTab('all');
          }
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        fromDate={fromDate}
        onFromDateChange={setFromDate}
        toDate={toDate}
        onToDateChange={setToDate}
        sourceFilter={sourceFilter}
        onSourceChange={setSourceFilter}
        filterVip={filterVip}
        onToggleVip={() => setFilterVip((prev) => !prev)}
        filterSingleLady={filterSingleLady}
        onToggleSingleLady={() => setFilterSingleLady((prev) => !prev)}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        bookingType={bookingType}
        onBookingTypeChange={setBookingType}
        onResetFilters={handleResetFilters}
        onExportReport={handleExport}
      />


      {/* 5. Main Reservation Cards / Grid View or List View (with Empty State) */}
      {paginatedReservations.length === 0 ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: '5rem 1.5rem',
            minHeight: '340px'
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: '#f1f5f9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '1rem'
            }}
          >
            <CalendarCheck size={22} color="#1e293b" strokeWidth={1.9} />
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', marginBottom: '0.35rem' }}>
            {activeTab === 'arrivals'
              ? 'No arrivals found'
              : activeTab === 'in_house'
              ? 'No in-house guests found'
              : activeTab === 'departures'
              ? 'No departures found'
              : 'No reservations found'}
          </div>
          <div style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '1.25rem' }}>
            {activeTab === 'arrivals'
              ? 'There are no expected arrivals for today.'
              : activeTab === 'in_house'
              ? 'There are currently no in-house guests.'
              : activeTab === 'departures'
              ? 'There are no departures scheduled for today.'
              : 'There are no reservations matching your current filters.'}
          </div>
          {onNewReservation && (
            <button
              type="button"
              className="btn-create-reservation small-title-4"
              onClick={onNewReservation}
            >
              <span
                className="material-symbols-outlined select-none"
                style={{ fontSize: '20px', lineHeight: 1 }}
              >
                add
              </span>
              Create Reservation
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div key={`${activeTab}-${safePage}`} className="res-cards-grid">
          {paginatedReservations.map((res) => (
            <ReservationCard
              key={res.id}
              reservation={res}
              onCardClick={(r) => setDrawerReservation(r)}
              onSelect={onSelectReservation}
              onEdit={handleEditReservation}
              isMenuOpen={openMenuId === res.id}
              onToggleMenu={(e) => {
                e.stopPropagation();
                setOpenMenuId(openMenuId === res.id ? null : res.id);
              }}
              menuRef={openMenuId === res.id ? menuRef : null}
              onCheckIn={(r) => {
                const target = typeof r === 'object' ? r : (reservations.find((x) => x.id === r) || res);
                setCheckInModalRes(target);
              }}
              onCheckOut={(r) => {
                const target = typeof r === 'object' ? r : (reservations.find((x) => x.id === r) || res);
                setCheckOutModalRes(target);
              }}
              onUndoCheckIn={(r) => {
                const target = typeof r === 'object' ? r : (reservations.find((x) => x.id === r) || res);
                setUndoCheckInRes(target);
              }}
              onRoomMove={onOpenRoomMove}
              onCancel={(r) => {
                const target = typeof r === 'object' ? r : (reservations.find((x) => x.id === r) || { id: r });
                setCancellingRes(target);
              }}
              onDelete={(r) => {
                const target = typeof r === 'object' ? r : (reservations.find((x) => x.id === r) || { id: r });
                setDeletingRes(target);
              }}
              canDelete={hasPermission(currentUser || pmsStore.getState().currentUser, 'reservations.actions.delete')}
              onNoShow={onNoShowReservation}
              onVoucher={onOpenVoucher}
              onInvoice={onOpenInvoice}
              onGroupList={(r) => setGroupListReservation(r)}
              onAmendStay={(r) => setAmendStayReservation(r)}
            />
          ))}
        </div>
      ) : (
        /* List / Table View matching exact design specification */
        <ReservationsListView
          reservations={paginatedReservations}
          totalResults={totalResults}
          showingFrom={showingFrom}
          showingTo={showingTo}
          currentPage={safePage}
          totalPages={totalPages}
          pageNumbers={pageNumbers}
          onPageChange={handlePageChange}
          onSelectReservation={onSelectReservation}
          onEditReservation={handleEditReservation}
          onCheckIn={(r) => {
            const target = typeof r === 'object' ? r : (reservations.find((x) => x.id === r) || r);
            setCheckInModalRes(target);
          }}
          onCheckOut={(r) => {
            const target = typeof r === 'object' ? r : (reservations.find((x) => x.id === r) || r);
            setCheckOutModalRes(target);
          }}
          onUndoCheckIn={(r) => {
            const target = typeof r === 'object' ? r : (reservations.find((x) => x.id === r) || r);
            setUndoCheckInRes(target);
          }}
          onRoomMove={onOpenRoomMove}
          onCancelReservation={(r) => {
            const target = typeof r === 'object' ? r : (reservations.find((x) => x.id === r) || { id: r });
            setCancellingRes(target);
          }}
          onDeleteReservation={(r) => {
            const target = typeof r === 'object' ? r : (reservations.find((x) => x.id === r) || { id: r });
            setDeletingRes(target);
          }}
          canDelete={hasPermission(currentUser || pmsStore.getState().currentUser, 'reservations.actions.delete')}
          onNoShowReservation={onNoShowReservation}
          onOpenVoucher={onOpenVoucher}
          onOpenInvoice={onOpenInvoice}
          onOpenDetailsDrawer={(r) => setDrawerReservation(r)}
          onGroupList={(r) => setGroupListReservation(r)}
          onAmendStay={(r) => setAmendStayReservation(r)}
          onToggleViewMode={() => setViewMode(viewMode === 'list' ? 'grid' : 'list')}
        />
      )}

      {/* 6. Pagination Footer (For Grid View only; List View includes its own seamless footer) */}
      {viewMode === 'grid' && totalResults > 0 && (
        <div className="res-pagination-footer">
          <div className="pagination-results-text">
            Showing <strong>{showingFrom}–{showingTo}</strong> of <strong>{totalResults}</strong> results
          </div>

          <div className="pagination-controls">
            <button
              type="button"
              className="pagination-nav-btn"
              disabled={safePage <= 1}
              onClick={() => handlePageChange(safePage - 1)}
              title="Previous page"
            >
              &lt;
            </button>
            {pageNumbers.map((p, idx) =>
              p === '...' ? (
                <span key={`dots-${idx}`} style={{ padding: '0 6px', color: '#94a3b8', fontSize: '13px' }}>
                  ...
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  className={`pagination-page-btn ${safePage === p ? 'active' : ''}`}
                  onClick={() => handlePageChange(p)}
                >
                  {p}
                </button>
              )
            )}
            <button
              type="button"
              className="pagination-nav-btn"
              disabled={safePage >= totalPages}
              onClick={() => handlePageChange(safePage + 1)}
              title="Next page"
            >
              &gt;
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Guest Check-In Details Modal (OTAL PMS Spec) */}
      {checkInModalRes && (
        <GuestCheckInModal
          isOpen={!!checkInModalRes}
          onClose={() => setCheckInModalRes(null)}
          reservation={reservations.find((r) => r.id === checkInModalRes.id) || checkInModalRes}
          rooms={rooms}
          roomTypes={roomTypes}
          reservations={reservations}
          onAssignRoom={(resId, roomId) => {
            if (onAssignRoom) onAssignRoom(resId, roomId);
          }}
          onConfirmCheckIn={(resId, roomId) => {
            if (onCheckIn) onCheckIn(resId, roomId);
            setCheckInModalRes(null);
            setActiveTab('in_house'); // Automatically transitions from Arrivals to In-House!
          }}
        />
      )}

      {/* Step 4: Guest Check-Out Details Modal (OTAL PMS Spec) */}
      {checkOutModalRes && (
        <GuestCheckOutModal
          isOpen={!!checkOutModalRes}
          onClose={() => setCheckOutModalRes(null)}
          reservation={reservations.find((r) => r.id === checkOutModalRes.id) || checkOutModalRes}
          onSettleFolio={(resId, mode, ref) => {
            if (onSettleFolio) onSettleFolio(resId, mode, ref);
          }}
          onConfirmCheckOut={(resId, checkOutOptions) => {
            if (onCheckOut) onCheckOut(resId, checkOutOptions);
            setCheckOutModalRes(null);
            setActiveTab('departures'); // Automatically transitions to Departures archive!
          }}
        />
      )}

      {/* Step 5: Booking Details Side Drawer (OTAL PMS Spec) */}
      <BookingDetailsDrawer
        isOpen={!!drawerReservation}
        onClose={() => setDrawerReservation(null)}
        reservation={
          drawerReservation
            ? (reservations.find((r) => r.id === drawerReservation.id) || drawerReservation)
            : null
        }
        onCheckOut={(res) => {
          setDrawerReservation(null);
          setCheckOutModalRes(res);
        }}
        onEditReservation={(res) => {
          setDrawerReservation(null);
          handleEditReservation(res);
        }}
      />

      {/* Step 6: Group Reservation List Side Drawer (OTAL PMS Spec) */}
      <GroupReservationListDrawer
        isOpen={!!groupListReservation}
        onClose={() => setGroupListReservation(null)}
        reservation={
          groupListReservation
            ? (reservations.find((r) => r.id === groupListReservation.id) || groupListReservation)
            : null
        }
        reservations={reservations}
        rooms={rooms}
        roomTypes={roomTypes}
      />

      {/* Step 7: Cancel Reservation Confirmation Modal (Exact OTAL PMS Match) */}
      <CancelReservationModal
        isOpen={!!cancellingRes}
        onClose={() => setCancellingRes(null)}
        reservation={cancellingRes}
        onConfirm={() => {
          if (cancellingRes && onCancelReservation) {
            onCancelReservation(cancellingRes.id);
          }
          setCancellingRes(null);
        }}
      />

      {/* Step 8: Amend Stay Slide-Over Drawer (Exact OTAL PMS Match) */}
      <AmendStayDrawer
        isOpen={!!amendStayReservation}
        onClose={() => setAmendStayReservation(null)}
        reservation={
          amendStayReservation
            ? (reservations.find((r) => r.id === amendStayReservation.id) || amendStayReservation)
            : null
        }
        rooms={rooms}
        roomTypes={roomTypes}
        onSave={async (resId, payload) => {
          await pmsStore.amendStay(resId, payload);
          setAmendStayReservation(null);
        }}
      />

      {/* Delete Reservation Confirmation Modal */}
      {deletingRes && (
        <div className="modal-overlay" onClick={() => setDeletingRes(null)}>
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '420px', padding: '1.5rem', borderRadius: '14px' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
                Delete Reservation?
              </h3>
              <button
                type="button"
                onClick={() => setDeletingRes(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b', padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>
            <p style={{ fontSize: '0.875rem', color: '#475569', lineHeight: 1.5, margin: '0 0 1.25rem' }}>
              Are you sure you want to permanently delete reservation{' '}
              <strong style={{ color: '#0f172a' }}>
                {deletingRes.bookingReference || (deletingRes.id ? `#${deletingRes.id.toUpperCase()}` : '')}
              </strong>
              {deletingRes.primaryGuest?.name || deletingRes.guestName
                ? ` (${deletingRes.primaryGuest?.name || deletingRes.guestName})`
                : ''}
              ? This action cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeletingRes(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger"
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
                onClick={() => {
                  if (deletingRes && onDeleteReservation) {
                    onDeleteReservation(deletingRes.id || deletingRes);
                  }
                  setDeletingRes(null);
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Undo Check-in Confirmation Modal */}
      {undoCheckInRes && (
        <div
          className="modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem'
          }}
          onClick={() => setUndoCheckInRes(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '420px',
              padding: '1.5rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
                Undo Check-in?
              </h3>
              <button
                type="button"
                onClick={() => setUndoCheckInRes(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b', padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>
            <p style={{ fontSize: '0.875rem', color: '#475569', lineHeight: 1.5, margin: '0 0 1.25rem' }}>
              Revert reservation{' '}
              <strong style={{ color: '#0f172a' }}>
                {undoCheckInRes.bookingReference || (undoCheckInRes.id ? `#${undoCheckInRes.id.toUpperCase()}` : '')}
              </strong>
              {undoCheckInRes.primaryGuest?.name || undoCheckInRes.guestName
                ? ` (${undoCheckInRes.primaryGuest?.name || undoCheckInRes.guestName})`
                : ''}{' '}
              from <strong style={{ color: '#0f172a' }}>In-House</strong> back to{' '}
              <strong style={{ color: '#2563eb' }}>Confirmed</strong>?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setUndoCheckInRes(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                style={{
                  backgroundColor: '#d97706',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
                onClick={() => {
                  if (undoCheckInRes && onUndoCheckIn) {
                    onUndoCheckIn(undoCheckInRes.id || undoCheckInRes);
                  }
                  setUndoCheckInRes(null);
                }}
              >
                Undo Check-in
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
