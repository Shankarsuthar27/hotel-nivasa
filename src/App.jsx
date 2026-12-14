import React, { useState, useEffect, useMemo } from 'react';
import Sidebar from './components/layout/Sidebar';
import TopNav from './components/layout/TopNav';
import TapeChartView from './components/calendar/TapeChartView';
import ReservationsView from './components/reservations/ReservationsView';
import HousekeepingView from './components/housekeeping/HousekeepingView';
import CleaningHistoryView from './components/housekeeping/CleaningHistoryView';
import RatesMatrixView from './components/rates/RatesMatrixView';
import NightAuditPage from './pages/NightAuditPage';
import ReportsView from './components/reports/ReportsView';
import ExpensesView from './components/expenses/ExpensesView';
import GuestCrmView from './components/guests/GuestCrmView';
import TeamPermissionsView from './components/permissions/TeamPermissionsView';
import MyTeamView from './components/team/MyTeamView';
import AcceptInviteView from './components/team/AcceptInviteView';
import PropertySettingsView from './components/settings/PropertySettingsView';
import SettingsView from './components/settings/SettingsView';
import ProfileView from './components/profile/ProfileView';
import PropertiesView from './components/properties/PropertiesView';

import CreateReservationModal from './components/reservations/CreateReservationModal';
import FolioModal from './components/folios/FolioModal';
import GroupRoomMoveModal from './components/reservations/GroupRoomMoveModal';
import BookingVoucherModal from './components/reservations/BookingVoucherModal';
import GstInvoiceModal from './components/folios/GstInvoiceModal';
import MaintenanceBlockModal from './components/calendar/MaintenanceBlockModal';
import DashboardView from './components/dashboard/DashboardView';
import EditReservationView from './components/reservations/EditReservationView';
import AddReservationView from './components/reservations/AddReservationView';
import LoginView from './components/auth/LoginView';
import SuperAdminView from './components/admin/SuperAdminView';
import PublicBookingView from './components/booking/PublicBookingView';
import WebsiteBookingsView from './components/booking/WebsiteBookingsView';
import ToastNotification from './components/common/ToastNotification';
import AccessDeniedView from './components/common/AccessDeniedView';
import GlobalTooltip from './components/common/GlobalTooltip';
import { FadeArc } from './components/ui/FadeArc';

import { pmsStore } from './services/pmsStore';
import { useRouter, navigate, ROUTES } from './services/router';
import { createReservationViaApi } from './services/reservationApi';
import { isFirebaseAuthEnabled } from './services/firebase';
import {
  logoutStaff,
  subscribeToStaffAuth,
  getCurrentStaff,
  getIsStaffLoginInProgress
} from './services/firebaseAuth';
import { canAccessRoute, getFirstAllowedTab, hasPermission } from './utils/permissions';
import { CheckCircle2, AlertCircle } from 'lucide-react';

export default function App() {
  const router = useRouter();
  const [state, setState] = useState(pmsStore.getState());
  const [searchQuery, setSearchQuery] = useState('');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [authInitializing, setAuthInitializing] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState(null);

  // Derive active view and editing state directly from URL router
  const isCreatingReservation = router.type === 'RESERVATIONS_CREATE';

  const editingReservation = useMemo(() => {
    if (router.type === 'RESERVATIONS_EDIT' && router.params.id) {
      const targetId = router.params.id.toLowerCase();
      return (
        state.reservations.find(
          (r) =>
            r.id?.toLowerCase() === targetId ||
            r.bookingReference?.toLowerCase() === targetId ||
            r.bookingReference?.toLowerCase() === `#${targetId}`
        ) || { id: router.params.id }
      );
    }
    return null;
  }, [router.type, router.params.id, state.reservations]);

  const activeTab = router.tab || 'dashboard';

  // Modals State
  const [isNewBookingOpen, setIsNewBookingOpen] = useState(false);
  const [slotPrefillData, setSlotPrefillData] = useState(null);

  // Compute prefill data from router query params (e.g. ?roomId=rm_101&date=2026-10-24) or state
  const effectivePrefillData = useMemo(() => {
    if (slotPrefillData) return slotPrefillData;
    if (router.queryParams?.roomId || router.queryParams?.roomNumber || router.queryParams?.date) {
      const room = state.rooms.find(
        (r) =>
          r.id === router.queryParams.roomId ||
          r.roomNumber === (router.queryParams.roomNumber || router.queryParams.roomId)
      );
      return {
        room: room || null,
        roomId: router.queryParams.roomId,
        date: router.queryParams.date || router.queryParams.checkIn
      };
    }
    return null;
  }, [slotPrefillData, router.queryParams, state.rooms]);

  const [selectedReservation, setSelectedReservation] = useState(null);
  const [isFolioOpen, setIsFolioOpen] = useState(false);

  const [selectedResForMove, setSelectedResForMove] = useState(null);
  const [isRoomMoveOpen, setIsRoomMoveOpen] = useState(false);

  const [selectedResForVoucher, setSelectedResForVoucher] = useState(null);
  const [isVoucherOpen, setIsVoucherOpen] = useState(false);

  const [selectedResForInvoice, setSelectedResForInvoice] = useState(null);
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);

  const [isMaintenanceOpen, setIsMaintenanceOpen] = useState(false);
  const [maintenanceInitialData, setMaintenanceInitialData] = useState(null);

  // Toast Notification
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = (msg, type = null) => {
    if (typeof msg === 'object' && msg !== null) {
      setToastMessage(msg);
    } else if (type) {
      setToastMessage({ message: msg, type });
    } else {
      setToastMessage(msg);
    }
  };

  // Replace native browser alert() popups with non-blocking in-app toast notifications
  useEffect(() => {
    const originalAlert = window.alert;
    window.alert = (msg) => {
      const text = String(msg ?? '').trim();
      if (!text) return;
      const lower = text.toLowerCase();
      const isError =
        lower.startsWith('cannot') ||
        lower.startsWith('could not') ||
        lower.startsWith('please') ||
        lower.includes('failed') ||
        lower.includes('error') ||
        lower.includes('exceeds') ||
        lower.includes('invalid') ||
        lower.includes('mandatory') ||
        lower.includes('must be');
      const isSuccess =
        !isError &&
        (lower.includes('success') ||
          lower.includes('saved') ||
          lower.includes('updated') ||
          lower.includes('exported') ||
          lower.includes('dispatched'));
      showToast(text, isError ? 'error' : isSuccess ? 'success' : null);
    };
    return () => {
      window.alert = originalAlert;
    };
  }, []);

  // Blur page background whenever operational modals are open
  useEffect(() => {
    const isAnyModalOpen =
      isRoomMoveOpen ||
      isVoucherOpen ||
      isInvoiceOpen ||
      isMaintenanceOpen;

    if (isAnyModalOpen) {
      document.body.classList.add('has-res-modal-open');
    } else {
      document.body.classList.remove('has-res-modal-open');
    }
  }, [isRoomMoveOpen, isVoucherOpen, isInvoiceOpen, isMaintenanceOpen]);

  useEffect(() => {
    const unsubscribe = pmsStore.subscribe((newState) => {
      setState(newState);
    });
    return unsubscribe;
  }, []);

  // Keep Firebase Auth cleanly synchronized & wait for initial session check before route guards run
  useEffect(() => {
    const unsubscribeAuth = subscribeToStaffAuth((fbUser) => {
      setFirebaseUser(fbUser || null);
      setAuthInitializing(false);
      if (fbUser && !pmsStore.isAuthenticated && !getIsStaffLoginInProgress()) {
        // Clear lingering Firebase Auth / anonymous session on page load, NEVER while a login is in progress
        logoutStaff();
      } else if (fbUser && pmsStore.isAuthenticated) {
        const isSa = Boolean(pmsStore.currentUser?.isSuperAdmin || pmsStore.currentUser?.role === 'Super Admin');
        if (isSa) {
          pmsStore.stopFirebaseSync();
        } else {
          pmsStore.fetchRoomsAndRoomTypesFromFirebase();
          pmsStore.initFirebaseSync();
        }
      }
    });
    return () => {
      if (typeof unsubscribeAuth === 'function') unsubscribeAuth();
    };
  }, []);

  // Staff Sign In / Sign Out Handlers
  const handleLoginSuccess = (staffProfile) => {
    const activeFbUser = getCurrentStaff();
    if (activeFbUser) {
      setFirebaseUser(activeFbUser);
    }
    try {
      localStorage.setItem('pms_auth_verified', 'true');
    } catch (_) {}
    if (staffProfile?.isSuperAdmin) {
      pmsStore.stopFirebaseSync();
      const saRes = pmsStore.loginUser(staffProfile);
      if (!saRes?.success) {
        showToast(saRes?.error || 'Super Admin access denied.', 'error');
        return;
      }
      showToast('Platform Super Admin Portal active.', 'success');
      navigate('/dashboard-super', { replace: true });
      return;
    }

    const targetPropId = staffProfile?.propertyId || 'prop_astha_01';
    pmsStore.setPropertyId(targetPropId, staffProfile?.tenantMeta || null);

    const loginRes = pmsStore.loginUser(staffProfile);
    if (!loginRes?.success) {
      showToast(loginRes?.error || 'Account access restricted.', 'error');
      return;
    }
    pmsStore.fetchRoomsAndRoomTypesFromFirebase();
    pmsStore.initFirebaseSync();
    const activeProfile = loginRes.user || staffProfile;
    showToast(`👋 Welcome back, ${activeProfile.name || 'Staff'}! Terminal active.`, 'success');

    const firstAllowed = getFirstAllowedTab(activeProfile);
    const defaultDest = firstAllowed === 'myteam' ? '/my-team' : `/${firstAllowed}`;
    let dest = defaultDest;
    try {
      const intended = sessionStorage.getItem('pms_intended_dest');
      if (intended && intended !== '/login' && intended !== '/') {
        const intendedTab = intended.replace(/^\//, '').split(/[/?]/)[0].replace('my-team', 'myteam');
        if (canAccessRoute(activeProfile, intendedTab)) {
          dest = intended;
        }
        sessionStorage.removeItem('pms_intended_dest');
      }
    } catch (e) {}
    navigate(dest);
  };

  const handleLogout = async () => {
    pmsStore.stopFirebaseSync();
    await logoutStaff();
    setFirebaseUser(null);
    pmsStore.logoutUser();
    try {
      localStorage.setItem('pms_is_authenticated', 'false');
      localStorage.removeItem('pms_current_user');
      localStorage.removeItem('pms_active_property_id');
      localStorage.removeItem('pms_is_super_admin');
      localStorage.removeItem('pms_auth_verified');
      localStorage.removeItem('pms_remember_email');
      sessionStorage.removeItem('pms_intended_dest');
    } catch (_) {}
    pmsStore.setPropertyId('prop_astha_01');
    showToast('Staff member signed out of terminal.');
    navigate('/login', { replace: true });
  };

  // Route Protection Guard: Require authentication for PMS routes & respect RBAC on redirect
  useEffect(() => {
    if (authInitializing) return;

    const isVerifiedSession =
      state.isAuthenticated === true &&
      Boolean(state.currentUser) &&
      (firebaseUser !== null || (!isFirebaseAuthEnabled && localStorage.getItem('pms_auth_verified') === 'true'));

    if (!isVerifiedSession) {
      if (activeTab !== 'login' && activeTab !== 'accept-invite' && activeTab !== 'public-booking') {
        try {
          const intended = window.location.pathname + window.location.search;
          if (intended && intended !== '/' && intended !== '/login') {
            sessionStorage.setItem('pms_intended_dest', intended);
          }
        } catch (e) {}
        navigate('/login', { replace: true });
      }
    } else {
      const isSuperAdminSession = Boolean(state.currentUser?.isSuperAdmin || state.currentUser?.role === 'Super Admin');
      if (isSuperAdminSession) {
        if (activeTab !== 'dashboard-super') {
          navigate('/dashboard-super', { replace: true });
        }
        return;
      }

      if (activeTab === 'login' || activeTab === 'dashboard-super') {
        const firstAllowed = getFirstAllowedTab(state.currentUser);
        let dest = firstAllowed === 'myteam' ? '/my-team' : `/${firstAllowed}`;
        try {
          const intended = sessionStorage.getItem('pms_intended_dest');
          if (intended && intended !== '/login' && intended !== '/' && intended !== '/dashboard-super') {
            const intendedTab = intended.replace(/^\//, '').split(/[/?]/)[0].replace('my-team', 'myteam');
            if (canAccessRoute(state.currentUser, intendedTab)) {
              dest = intended;
            }
            sessionStorage.removeItem('pms_intended_dest');
          }
        } catch (e) {}
        navigate(dest, { replace: true });
      }
    }
  }, [authInitializing, firebaseUser, state.isAuthenticated, state.currentUser, activeTab]);

  // Update browser document title based on endpoint URL
  useEffect(() => {
    if (isCreatingReservation) {
      document.title = 'Add Reservation | HOTEL NIVASA PMS';
    } else if (editingReservation) {
      document.title = `Edit Reservation ${editingReservation.bookingReference || ''} | HOTEL NIVASA PMS`;
    } else {
      const titles = {
        login: 'Staff Sign In | HOTEL NIVASA PMS',
        'dashboard-super': 'Super Admin | PMS SaaS',
        dashboard: 'Dashboard | HOTEL NIVASA PMS',
        reservations: 'Reservations Management | HOTEL NIVASA PMS',
        websitebookings: 'Website Bookings | HOTEL NIVASA PMS',
        calendar: 'Calendar Tape Chart | HOTEL NIVASA PMS',
        rates: 'Rates & Inventory | HOTEL NIVASA PMS',
        housekeeping: 'Housekeeping & Rooms | HOTEL NIVASA PMS',
        cleaninghistory: 'Cleaning History | HOTEL NIVASA PMS',
        nightaudit: 'Night Audit | HOTEL NIVASA PMS',
        expenses: 'Hotel Expenses | HOTEL NIVASA PMS',
        reports: 'Reports | HOTEL NIVASA PMS',
        guests: 'Guests CRM | HOTEL NIVASA PMS',
        myteam: 'My Team | HOTEL NIVASA PMS',
        permissions: 'Team Permissions | HOTEL NIVASA PMS',
        properties: 'Property Settings | HOTEL NIVASA PMS',
        settings: 'Settings | HOTEL NIVASA PMS'
      };
      document.title = titles[activeTab] || 'HOTEL NIVASA PMS';
    }
  }, [isCreatingReservation, editingReservation, activeTab]);

  // Background automated scheduler for Night Audit at configured time (e.g. 01:00 AM)
  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof pmsStore?.checkAndRunScheduledNightAudit === 'function') {
        pmsStore.checkAndRunScheduledNightAudit();
      }
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  // Disallow editing no-show reservations - redirect to /reservations with toast
  useEffect(() => {
    if (editingReservation) {
      const target = state.reservations.find((r) => r.id === editingReservation.id) || editingReservation;
      const statusNorm = (target?.status || '').toLowerCase().replace('-', '_').replace(' ', '_');
      if (statusNorm === 'no_show') {
        showToast('⚠️ No-Show reservations cannot be edited.');
        navigate('/reservations');
      }
    }
  }, [editingReservation, state.reservations]);

  // --- Handlers ---

  const handleCheckIn = (resId, roomId) => {
    pmsStore.checkInReservation(resId, roomId);
    const cleanId = typeof resId === 'object' ? (resId?.id || resId?.bookingReference) : resId;
    const res = state.reservations.find((r) => r.id === cleanId || r.bookingReference === cleanId);
    showToast(`✅ Guest ${res ? (res.primaryGuest?.name || res.guestName) : ''} checked in to Room ${res ? res.roomNumber : ''}`);
    if (selectedReservation && (selectedReservation.id === cleanId || selectedReservation.bookingReference === cleanId)) {
      setSelectedReservation({ ...selectedReservation, status: 'in_house' });
    }
  };

  const handleCheckOut = (resId, checkOutOptions = {}) => {
    const resResult = pmsStore.checkOutReservation(resId, checkOutOptions);
    const cleanId = typeof resId === 'object' ? (resId?.id || resId?.bookingReference) : resId;
    const res = state.reservations.find((r) => r.id === cleanId || r.bookingReference === cleanId);
    if (resResult && resResult.success === false) {
      showToast(`❌ ${resResult.message}`);
      return;
    }
    showToast(`👋 Guest ${res ? (res.primaryGuest?.name || res.guestName) : ''} checked out. Room ${res ? res.roomNumber : ''} auto-flagged DIRTY.`);
    if (selectedReservation && (selectedReservation.id === cleanId || selectedReservation.bookingReference === cleanId)) {
      const updatedRes = pmsStore.getReservation(cleanId);
      setSelectedReservation(updatedRes ? { ...updatedRes } : { ...selectedReservation, status: 'checked_out' });
    }
  };

  const handleCreateReservation = async (bookingData) => {
    // 1. Call REST API /reservations/create & persist to local store
    const newRes = await createReservationViaApi(bookingData);
    showToast(`🎉 Reservation ${newRes.bookingReference || '#RES_CONFIRMED'} confirmed for ${newRes.primaryGuest?.name || 'Guest'}!`);
    
    // 2. Open voucher modal
    setSelectedResForVoucher(newRes);
    setIsVoucherOpen(true);
    setSlotPrefillData(null);

    // 3. Smoothly update browser URL endpoint back to /reservations
    navigate('/reservations');
  };

  const handleUpdateRoomStatus = (roomId, newStatus, meta = {}) => {
    pmsStore.updateRoomStatus(roomId, newStatus, meta);
    const room = state.rooms.find((r) => r.id === roomId);
    const cleanerInfo = newStatus === 'clean' && meta?.cleanedBy
      ? ` (Cleaned by ${meta.cleanedBy}${meta.cleanedTimeFormatted ? ` at ${meta.cleanedTimeFormatted}` : ''})`
      : '';
    showToast(`🧹 Room ${room ? room.roomNumber : ''} hygiene status updated to ${newStatus.toUpperCase()}${cleanerInfo}`);
  };

  const handleAddFolioTransaction = (resId, tx) => {
    pmsStore.addFolioTransaction(resId, tx);
    showToast(`💳 Folio updated with ${tx.type}: ₹${Math.abs(tx.amount)}`);
    const updated = pmsStore.getState().reservations.find((r) => r.id === resId);
    if (updated) setSelectedReservation(updated);
  };

  const handleSettleFolio = (resId, mode, ref, date, amount) => {
    pmsStore.settleFolio(resId, mode, ref, date, amount);
    showToast(`✅ Folio balance settled in full via ${mode}`);
    const updated = pmsStore.getState().reservations.find((r) => r.id === resId);
    if (updated) setSelectedReservation(updated);
  };

  const handleMoveRoom = (resId, targetRoomId) => {
    const success = pmsStore.groupRoomMove(resId, targetRoomId);
    if (success) {
      const room = state.rooms.find((r) => r.id === targetRoomId);
      showToast(`🔄 Room moved to Room ${room?.roomNumber}`);
      const updated = pmsStore.getState().reservations.find((r) => r.id === resId);
      if (updated) setSelectedReservation(updated);
    }
  };

  const handleCancelReservation = (resId) => {
    pmsStore.cancelReservation(resId);
    showToast(`🚫 Reservation cancelled and updated in database.`);
  };

  const handleDeleteReservation = (resId) => {
    pmsStore.deleteReservation(resId);
    showToast(`🗑️ Reservation permanently deleted from database.`);
  };

  const handleNoShowReservation = (resId) => {
    pmsStore.markNoShow(resId);
    showToast(`⚠️ Reservation marked as No-Show.`);
  };

  const handleSlotClick = (room, dateStr) => {
    setSlotPrefillData({ room, date: dateStr });
    navigate(`/reservations/create?roomId=${room.id}&date=${dateStr}`);
  };

  const handleSlotMaintenanceClick = (block) => {
    setMaintenanceInitialData(block);
    setIsMaintenanceOpen(true);
  };

  const handleAddMaintenanceBlock = (blockData) => {
    pmsStore.addMaintenanceBlock(blockData);
    showToast(`🔧 Maintenance block scheduled for Room ${blockData.roomId}`);
  };

  const handleDeleteMaintenanceBlock = (blockId) => {
    pmsStore.removeMaintenanceBlock(blockId);
    showToast(`✅ Room released from maintenance block.`);
  };

  const handleExecuteNightAudit = () => {
    const record = pmsStore.executeNightAudit();
    showToast(`🌙 Night Audit completed! Business date advanced to ${pmsStore.getState().property.businessDate}`);
    return record;
  };

  const activePropertyIdForCounts = state.property?.id || pmsStore.propertyId;
  const websiteBookingKeys = new Set();
  state.reservations.forEach((r) => {
    if (
      r &&
      (String(r.source || '').toLowerCase() === 'website' ||
        String(r.channel || '').toLowerCase() === 'website' ||
        String(r.bookingReference || '').toUpperCase().startsWith('#WEB_')) &&
      (!r.propertyId || r.propertyId === activePropertyIdForCounts)
    ) {
      websiteBookingKeys.add(String(r.id || r.bookingReference));
    }
  });
  (state.websiteBookings || []).forEach((r) => {
    if (r && (!r.propertyId || r.propertyId === activePropertyIdForCounts)) {
      websiteBookingKeys.add(String(r.id || r._firestoreDocId || r.bookingReference));
    }
  });

  const dirtyRoomsCount = state.rooms.filter((r) => {
    if (!r || r.status !== 'dirty') return false;
    const rNum = String(r.roomNumber || '').trim();
    const rId = String(r.id || '').trim();
    const isOccupied = state.reservations.some((res) => {
      if (!res) return false;
      const normStatus = String(res.status || '').toLowerCase().replace(/[\s-]+/g, '_');
      if (normStatus !== 'in_house' && normStatus !== 'checked_in') return false;
      const matchesRoom = (candRoomId, candRoomNumber) => {
        const cId = String(candRoomId || '').trim();
        const cNum = String(candRoomNumber || '').trim().replace(/^rm_/, '');
        return Boolean(
          (cId && (cId === rId || (rNum && (cId === `rm_${rNum}` || cId === rNum)))) ||
          (rNum && cNum && cNum === rNum)
        );
      };
      if (matchesRoom(res.roomId, res.roomNumber || res.roomNum)) return true;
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
    });
    return !isOccupied;
  }).length;

  const counts = {
    reservations: state.reservations.length,
    websiteBookings: websiteBookingKeys.size,
    dirtyRooms: dirtyRoomsCount,
    pendingDepartures: state.reservations.filter((r) => r.status === 'in_house' && r.checkOutDate === state.property.businessDate).length
  };

  return (
    <div className="app-container">
      {/* Global Toast Notification - Portal rendered at root with frosted backdrop & guaranteed visibility */}
      {toastMessage && (
        <ToastNotification
          toast={toastMessage}
          onClose={() => setToastMessage(null)}
        />
      )}

      {/* Public Hotel Booking Page (/book/:propertyId) - No staff login required */}
      {activeTab === 'public-booking' ? (
        <PublicBookingView propertyId={router.params?.propertyId || ''} />
      ) : authInitializing ? (
        <div style={{ width: '100%', flex: 1, minHeight: '100vh', display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center', justifyContent: 'center', background: '#f8fafc' }}>
          <FadeArc size={44} color="#2563eb" />
          <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#475569' }}>Verifying session...</span>
        </div>
      ) : (!state.isAuthenticated || !state.currentUser || (firebaseUser === null && (isFirebaseAuthEnabled || localStorage.getItem('pms_auth_verified') !== 'true'))) && activeTab !== 'accept-invite' ? (
        <LoginView onLoginSuccess={handleLoginSuccess} teamMembers={state.teamMembers} />
      ) : activeTab === 'login' ? (
        <LoginView onLoginSuccess={handleLoginSuccess} teamMembers={state.teamMembers} />
      ) : (state.currentUser?.isSuperAdmin || state.currentUser?.role === 'Super Admin') ? (
        <SuperAdminView
          currentUser={state.currentUser}
          firebaseUser={firebaseUser}
          onLogout={handleLogout}
          showToast={showToast}
        />
      ) : editingReservation && ((state.reservations.find((r) => r.id === editingReservation.id) || editingReservation).status || '').toLowerCase().replace('-', '_').replace(' ', '_') !== 'no_show' ? (
        <div className="edit-res-fullscreen-overlay">
          <EditReservationView
            reservation={state.reservations.find((r) => r.id === editingReservation.id) || editingReservation}
            property={state.property}
            rooms={state.rooms}
            roomTypes={state.roomTypes}
            onBack={() => {
              if (window.history.length > 1) {
                window.history.back();
              } else {
                navigate('/reservations');
              }
            }}
            onNavigate={(tab) => navigate(tab === 'dashboard' ? '/dashboard' : '/' + tab)}
            onSave={(updated) => {
              pmsStore.updateReservation(updated.id, updated);
              showToast(`✅ Reservation ${updated.bookingReference} updated successfully.`);
            }}
            onAssignRoom={(resId, roomId) => {
              pmsStore.assignRoom(resId, roomId);
              showToast('Success: Room assigned successfully');
            }}
            onCheckIn={(resId, roomId) => {
              pmsStore.checkInReservation(resId, roomId);
              showToast('Success: Check-in successful');
            }}
            onCheckOut={(resId, checkOutOptions) => {
              const res = pmsStore.checkOutReservation(resId, checkOutOptions);
              if (res.success) {
                showToast(`Success: Check-out successful. Room auto-flagged DIRTY.`);
              } else {
                showToast(`❌ ${res.message}`);
              }
            }}
            onPostPendingCharges={(resId) => {
              pmsStore.postPendingCharges(resId);
              showToast('Success: Pending nightly tariff & taxes posted to folio.');
            }}
            onAddFolioCharge={(resId, chg) => {
              pmsStore.addFolioCharge(resId, chg);
              showToast(`Success: Posted ${chg.category} charge of ₹${chg.amount}`);
            }}
            onAddFolioPayment={(resId, pay) => {
              pmsStore.addFolioPayment(resId, pay);
              showToast(`Success: Posted ${pay.type || 'Payment'} of ₹${pay.amount} via ${pay.paymentMethod}`);
            }}
            onVoidPayment={(resId, txId, reason) => {
              pmsStore.voidPayment(resId, txId, reason);
              showToast(`Success: Payment voided. Balance restored to outstanding.`);
            }}
            onAddFolioTransaction={handleAddFolioTransaction}
            onSettleFolio={handleSettleFolio}
          />
        </div>
      ) : isCreatingReservation ? (
        !hasPermission(state.currentUser, 'reservations.create') ? (
          <AccessDeniedView
            fullScreen={true}
            sectionName="Create Reservation"
            userRole={state.currentUser?.role || 'Staff'}
            onGoHome={() => {
              const firstTab = getFirstAllowedTab(state.currentUser);
              navigate(firstTab === 'myteam' ? '/my-team' : `/${firstTab}`);
            }}
          />
        ) : (
        /* Full-Screen Add Reservation View matching OTAL PMS */
        <div className="add-res-fullscreen-overlay">
          <AddReservationView
            property={state.property}
            rooms={state.rooms}
            roomTypes={state.roomTypes}
            ratePlans={state.ratePlans}
            taxRules={state.taxRules || []}
            reservations={state.reservations}
            maintenanceBlocks={state.maintenanceBlocks}
            initialData={effectivePrefillData}
            onBack={() => {
              setSlotPrefillData(null);
              navigate('/reservations');
            }}
            onNavigate={(tab) => {
              setSlotPrefillData(null);
              navigate(tab === 'dashboard' ? '/dashboard' : '/' + tab);
            }}
            onSubmit={async (bookingData) => {
              const newRes = await createReservationViaApi(bookingData);
              const isDirectCheckIn = (bookingData.status || '').toLowerCase() === 'in_house';
              if (!isDirectCheckIn) {
                showToast(`🎉 Reservation ${newRes.bookingReference || '#RES_CONFIRMED'} confirmed for ${newRes.primaryGuest?.name || 'Guest'}!`);
              }
              setSlotPrefillData(null);
              return newRes;
            }}
          />
        </div>
        )
      ) : activeTab === 'accept-invite' ? (
        <AcceptInviteView
          token={router.queryParams?.token}
          pmsStore={pmsStore}
          onAcceptSuccess={(member) => {
            pmsStore.loginUser(member);
            showToast(`🎉 Welcome ${member.name}! Account activated.`);
            navigate('/dashboard');
          }}
          onNavigateHome={() => navigate('/dashboard')}
        />
      ) : (
        <>
          {/* Global Sidebar with Collapse Support */}
          <Sidebar
            activeTab={activeTab}
            activeSubtab={router.subtab}
            setActiveTab={(tab, subtab) => {
              if (tab === 'myteam') {
                navigate('/my-team');
                return;
              }
              if (tab === 'websitebookings') {
                navigate('/website-bookings');
                return;
              }
              if (tab === 'properties') {
                navigate(subtab ? `/properties/${subtab}` : '/properties/all');
                return;
              }
              navigate(tab === 'dashboard' ? '/dashboard' : '/' + tab);
            }}
            counts={counts}
            property={state.property}
            currentUser={state.currentUser}
            teamMembers={state.teamMembers}
            onSwitchUser={(uId) => pmsStore.switchUser(uId)}
            hasPermission={(path) => pmsStore.hasPermission(path)}
            onLogout={handleLogout}
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
          />

          {/* Main Content Area */}
          <div className="main-wrapper">
            {/* Top Navbar for secondary screens */}
            {activeTab !== 'dashboard' && activeTab !== 'reservations' && activeTab !== 'guests' && activeTab !== 'myteam' && activeTab !== 'permissions' && activeTab !== 'properties' && (
              <TopNav
                property={state.property}
                activeTab={activeTab}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                currentUser={state.currentUser}
                onLogout={handleLogout}
                onNewReservation={() => {
                  setSlotPrefillData(null);
                  navigate('/reservations/create');
                }}
                onRefresh={async () => {
                  await pmsStore.fetchStaticConfigs();
                  showToast('🔄 Synchronized state with PMS Cloud & Storage');
                }}
              />
            )}

        {/* Dynamic Viewport with Page Transitions */}
        <main className={`content-viewport ${activeTab === 'reservations' || activeTab === 'dashboard' || activeTab === 'rates' || activeTab === 'guests' || activeTab === 'myteam' || activeTab === 'permissions' || activeTab === 'properties' || activeTab === 'calendar' || activeTab === 'nightaudit' || activeTab === 'housekeeping' || activeTab === 'cleaninghistory' || activeTab === 'reports' || activeTab === 'websitebookings' || activeTab === 'expenses' ? 'no-pad-viewport' : ''} ${activeTab === 'calendar' ? 'calendar-viewport' : ''} ${activeTab === 'rates' ? 'rates-viewport' : ''} ${activeTab === 'reservations' ? 'reservations-viewport' : ''}`}>
          <div key={activeTab} className="pms-page-view">
            {!canAccessRoute(state.currentUser, activeTab) ? (
              <AccessDeniedView
                sectionName={activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}
                userRole={state.currentUser?.role || 'Staff'}
                onGoHome={() => {
                  const firstTab = getFirstAllowedTab(state.currentUser);
                  navigate(firstTab === 'myteam' ? '/my-team' : `/${firstTab}`);
                }}
              />
            ) : (
            <>
            {activeTab === 'dashboard' && (
            <DashboardView
              property={state.property}
              rooms={state.rooms}
              reservations={state.reservations}
              announcements={state.announcements || []}
              onNavigateTab={(tab, options) => {
                const targetTab = tab === 'myteam' ? 'my-team' : tab;
                if (options?.tab) {
                  navigate(`/${targetTab}?tab=${options.tab}`);
                } else if (options?.filter) {
                  if (tab === 'reservations' && ['arrivals', 'departures', 'in_house'].includes(options.filter)) {
                    navigate(`/${targetTab}?tab=${options.filter}`);
                  } else {
                    navigate(`/${targetTab}?filter=${options.filter}`);
                  }
                } else {
                  navigate('/' + targetTab);
                }
              }}
              onAddAnnouncement={(note) => {
                pmsStore.addAnnouncement(note);
                showToast('📢 New staff note posted.');
              }}
              onDeleteAnnouncement={(noteId) => {
                pmsStore.deleteAnnouncement(noteId);
                showToast('🗑️ Announcement removed.');
              }}
            />
          )}

          {activeTab === 'websitebookings' && (
            <WebsiteBookingsView
              property={state.property}
              reservations={state.reservations}
              websiteBookings={state.websiteBookings || []}
              onSelectReservation={(res) => {
                setSelectedReservation(res);
                setIsFolioOpen(true);
              }}
              onOpenVoucher={(res) => {
                setSelectedResForVoucher(res);
                setIsVoucherOpen(true);
              }}
              onEditReservation={(res) => {
                const statusNorm = (res?.status || '').toLowerCase().replace('-', '_').replace(' ', '_');
                if (statusNorm === 'no_show') {
                  showToast('⚠️ No-Show reservations cannot be edited.');
                  return;
                }
                navigate(`/reservations/${res.id}/edit`);
              }}
              showToast={showToast}
            />
          )}

          {activeTab === 'calendar' && (
            <TapeChartView
              property={state.property}
              roomTypes={state.roomTypes}
              rooms={state.rooms}
              reservations={state.reservations}
              maintenanceBlocks={state.maintenanceBlocks}
              onSelectReservation={(res) => {
                setSelectedReservation(res);
                setIsFolioOpen(true);
              }}
              onEditReservation={(res) => {
                const statusNorm = (res?.status || '').toLowerCase().replace('-', '_').replace(' ', '_');
                if (statusNorm === 'no_show') {
                  showToast('⚠️ No-Show reservations cannot be edited.');
                  return;
                }
                const targetId = res?.id || (res?.bookingReference ? res.bookingReference.replace('#', '').toLowerCase() : 'res_1');
                navigate(`/reservations/${targetId}/edit`);
              }}
              onSlotClick={handleSlotClick}
              onSlotMaintenanceClick={handleSlotMaintenanceClick}
            />
          )}

          {activeTab === 'reservations' && (
            <ReservationsView
              reservations={state.reservations}
              property={state.property}
              currentUser={state.currentUser}
              rooms={state.rooms}
              roomTypes={state.roomTypes}
              initialTab={router.queryParams?.tab || 'all'}
              initialStatusFilter={router.queryParams?.status || 'all'}
              onAssignRoom={(resId, roomId) => {
                pmsStore.assignRoom(resId, roomId);
                showToast('Success: Room assigned successfully');
              }}
              onCheckIn={(resId, roomId) => {
                pmsStore.checkInReservation(resId, roomId);
                showToast('Success: Check-in successful');
              }}
              onUndoCheckIn={(resId) => {
                const res = pmsStore.undoCheckInReservation(resId);
                if (res?.success) {
                  showToast('↩️ Check-in reverted. Reservation is now Confirmed.');
                } else {
                  showToast(`❌ ${res?.message || 'Could not undo check-in'}`);
                }
              }}
              onCheckOut={(resId, checkOutOptions) => {
                const res = pmsStore.checkOutReservation(resId, checkOutOptions);
                if (res.success) {
                  showToast('Success: Check-out successful. Room auto-flagged DIRTY.');
                } else {
                  showToast(`❌ ${res.message}`);
                }
              }}
              onSelectReservation={(res) => {
                setSelectedReservation(res);
                setIsFolioOpen(true);
              }}
              onNewReservation={() => {
                setSlotPrefillData(null);
                navigate('/reservations/create');
              }}
              onOpenRoomMove={(res) => {
                setSelectedResForMove(res);
                setIsRoomMoveOpen(true);
              }}
              onOpenVoucher={(res) => {
                setSelectedResForVoucher(res);
                setIsVoucherOpen(true);
              }}
              onOpenInvoice={(res) => {
                setSelectedResForInvoice(res);
                setIsInvoiceOpen(true);
              }}
              onCancelReservation={handleCancelReservation}
              onDeleteReservation={handleDeleteReservation}
              onNoShowReservation={handleNoShowReservation}
              onEditReservation={(res) => {
                const statusNorm = (res?.status || '').toLowerCase().replace('-', '_').replace(' ', '_');
                if (statusNorm === 'no_show') {
                  showToast('⚠️ No-Show reservations cannot be edited.');
                  return;
                }
                navigate(`/reservations/${res.id}/edit`);
              }}
              onUpdateReservation={(updated) => {
                pmsStore.updateReservation(updated.id, updated);
                showToast(`✅ Reservation ${updated.bookingReference} updated successfully.`);
              }}
              onPostPendingCharges={(resId) => {
                pmsStore.postPendingCharges(resId);
                showToast('Success: Nightly room charges posted onto folio');
              }}
              onAddFolioCharge={(resId, charge) => {
                pmsStore.addFolioCharge(resId, charge);
                showToast('Success: Folio charge posted');
              }}
              onAddFolioPayment={(resId, payment) => {
                pmsStore.addFolioPayment(resId, payment);
                showToast('Success: Payment recorded');
              }}
              onVoidPayment={(resId, txId, reason) => {
                pmsStore.voidPayment(resId, txId, reason);
                showToast('Success: Payment voided');
              }}
              onAddFolioTransaction={handleAddFolioTransaction}
              onSettleFolio={handleSettleFolio}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpensesView
              property={state.property}
              expenses={state.expenses || []}
              onAddExpense={(data) => pmsStore.addExpense(data)}
              onUpdateExpense={(id, updates) => pmsStore.updateExpense(id, updates)}
              onDeleteExpense={(id) => pmsStore.deleteExpense(id)}
              showToast={showToast}
            />
          )}

          {activeTab === 'housekeeping' && (
            <HousekeepingView
              rooms={state.rooms}
              roomTypes={state.roomTypes}
              reservations={state.reservations}
              onUpdateStatus={handleUpdateRoomStatus}
              onNewReservation={(roomIdOrIds) => {
                if (Array.isArray(roomIdOrIds) && roomIdOrIds.length > 0) {
                  const matchedRooms = roomIdOrIds
                    .map((rid) => state.rooms.find((r) => r.id === rid || r.roomNumber === rid))
                    .filter(Boolean);
                  if (matchedRooms.length === 1) {
                    setSlotPrefillData({ room: matchedRooms[0], roomId: matchedRooms[0].id });
                  } else if (matchedRooms.length > 1) {
                    setSlotPrefillData({ rooms: matchedRooms, room: matchedRooms[0], roomId: matchedRooms[0].id });
                  }
                } else if (roomIdOrIds) {
                  const room = state.rooms.find(r => r.id === roomIdOrIds || r.roomNumber === roomIdOrIds);
                  if (room) setSlotPrefillData({ room, roomId: room.id });
                }
                navigate('/reservations/create');
              }}
              onSelectReservation={(res) => {
                setSelectedReservation(res);
              }}
            />
          )}

          {activeTab === 'cleaninghistory' && (
            <CleaningHistoryView
              cleaningHistory={state.cleaningHistory || []}
              rooms={state.rooms}
              roomTypes={state.roomTypes}
              auditTrail={state.auditTrail || []}
              onDeleteRecord={(recordId) => {
                pmsStore.deleteCleaningHistory(recordId);
                showToast('🗑️ Cleaning history record deleted');
              }}
            />
          )}

          {activeTab === 'rates' && (
            <RatesMatrixView
              roomTypes={state.roomTypes}
              rooms={state.rooms}
              reservations={state.reservations}
              maintenanceBlocks={state.maintenanceBlocks}
              property={state.property}
              stopouts={state.stopouts}
              dailyRates={state.dailyRates}
              restrictions={state.restrictions}
              otaChannels={state.otaChannels}
              ratePlans={state.ratePlans}
              onToggleStopout={(rtId, d) => {
                pmsStore.toggleStopout(rtId, d);
              }}
              onBulkUpdate={(payload) => {
                pmsStore.bulkUpdateRates(payload);
                showToast(`✅ Bulk rates and restrictions applied successfully.`);
              }}
              onSaveRates={(ratesMap, tier) => {
                pmsStore.updateDailyRates(ratesMap, tier);
                const tierLabels = {
                  base: 'Base Rates',
                  extra_adult: 'Extra Adult Rates',
                  extra_child: 'Extra Child Rates',
                  min_nights: 'Minimum Nights'
                };
                const tierName = tierLabels[tier] || 'Rates';
                showToast(`✅ ${tierName} updated and saved successfully.`);
              }}
              onFullSyncChannel={(channelId) => {
                pmsStore.triggerOtaFullSync(channelId);
                showToast(`🌐 Pushed full ARI inventory and derived rates to OTA channel!`);
              }}
            />
          )}

          {activeTab === 'nightaudit' && (
            <NightAuditPage onNavigate={(tab) => navigate(tab === 'dashboard' ? '/dashboard' : '/' + tab)} />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              property={state.property}
              rooms={state.rooms}
              reservations={state.reservations}
              nightAudits={state.nightAudits}
              folios={state.folios}
              showToast={showToast}
            />
          )}

          {activeTab === 'guests' && (
            <GuestCrmView
              reservations={state.reservations}
              onShowToast={showToast}
            />
          )}

          {activeTab === 'myteam' && (
            <MyTeamView
              teamMembers={state.teamMembers}
              propertiesList={state.propertiesList || ['HOTEL NIVASA']}
              currentProperty={state.property?.name || 'HOTEL NIVASA'}
              propertyId={pmsStore.propertyId || 'hotel_astha_main'}
              currentUser={state.currentUser}
              onStaffCreated={(memberRecord) => {
                pmsStore.registerProvisionedStaff(memberRecord);
              }}
              onToggleStaffStatus={(memberId) => {
                pmsStore.toggleStaffStatus(memberId);
              }}
              onInviteMembers={({ emails, assignments }) => {
                pmsStore.inviteTeamMembers({
                  emails,
                  assignments,
                  invitedBy: state.currentUser?.name || 'HOTEL NIVASA'
                });
              }}
              onUpdateMember={(id, patch) => {
                pmsStore.updateTeamMember(id, patch);
              }}
              onManagePermissions={(memberId) => {
                navigate(`/permissions?memberId=${memberId}&subtab=manage_team`);
              }}
              onRemoveInvitation={(id) => pmsStore.removeInvitation(id)}
              onRemoveMember={(id) => pmsStore.removeTeamMember(id)}
              showToast={showToast}
              onNavigateToAccept={(tok) => navigate(`/accept-invite?token=${tok}`)}
            />
          )}

          {activeTab === 'permissions' && (
            <TeamPermissionsView
              teamMembers={state.teamMembers}
              currentUser={state.currentUser}
              propertiesList={state.propertiesList || ['HOTEL NIVASA']}
              currentProperty={state.property?.name || 'HOTEL NIVASA'}
              initialMemberId={router.queryParams?.memberId}
              initialSubtab={router.queryParams?.subtab}
              onSaveGranularPermissions={(userId, perms, targetProps, copyIds) => {
                pmsStore.updateGranularPermissions(userId, perms, targetProps, copyIds);
              }}
              onBack={() => navigate('/my-team')}
              showToast={showToast}
            />
          )}

          {activeTab === 'properties' && (
            <PropertiesView
              subtab={router.subtab || 'all'}
              property={state.property}
              propertiesList={state.propertiesList || ['HOTEL NIVASA']}
              mealPlans={state.mealPlans || []}
              roomTypes={state.roomTypes || []}
              rooms={state.rooms || []}
              ratePlans={state.ratePlans || []}
              taxRules={state.taxRules || []}
              serviceCharges={state.serviceCharges || []}
              onSaveProperty={(patch) => {
                pmsStore.updateProperty(patch);
              }}
              onCreateMealPlan={(planData) => {
                pmsStore.addMealPlan(planData);
              }}
              onUpdateMealPlan={(planId, patch) => {
                pmsStore.updateMealPlan(planId, patch);
              }}
              onDeleteMealPlan={(planId) => {
                pmsStore.deleteMealPlan(planId);
              }}
              onAddRoomType={(data) => {
                pmsStore.addRoomType(data);
              }}
              onUpdateRoomType={(id, patch) => {
                pmsStore.updateRoomType(id, patch);
              }}
              onDeleteRoomType={(id) => {
                const res = pmsStore.deleteRoomType(id);
                if (res && res.success === false) {
                  showToast(res.message, 'error');
                  return res;
                }
                return { success: true };
              }}
              onAddRooms={(roomsList) => {
                pmsStore.addRooms(roomsList);
              }}
              onUpdateRoom={(id, patch) => {
                pmsStore.updateRoom(id, patch);
              }}
              onDeleteRoom={(id) => {
                pmsStore.deleteRoom(id);
              }}
              onCreateRatePlan={(data) => {
                pmsStore.addRatePlan(data);
              }}
              onUpdateRatePlan={(id, patch) => {
                pmsStore.updateRatePlan(id, patch);
              }}
              onDeleteRatePlan={(id) => {
                pmsStore.deleteRatePlan(id);
              }}
              onCreateTaxRule={(data) => {
                pmsStore.addTaxRule(data);
              }}
              onUpdateTaxRule={(id, patch) => {
                pmsStore.updateTaxRule(id, patch);
              }}
              onDeleteTaxRule={(id) => {
                pmsStore.deleteTaxRule(id);
              }}
              onCreateServiceCharge={(data) => {
                pmsStore.addServiceCharge(data);
              }}
              onUpdateServiceCharge={(id, patch) => {
                pmsStore.updateServiceCharge(id, patch);
              }}
              onDeleteServiceCharge={(id) => {
                pmsStore.deleteServiceCharge(id);
              }}
              showToast={showToast}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              property={state.property}
              onSaveProperty={(patch) => {
                pmsStore.updateProperty(patch);
              }}
              showToast={showToast}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              currentUser={state.currentUser}
              teamMembers={state.teamMembers}
              property={state.property}
              onSaveProfile={(patch) => {
                pmsStore.updateCurrentUserProfile(patch);
              }}
              onShowToast={showToast}
            />
          )}
            </>
            )}
          </div>
        </main>
      </div>
        </>
      )}

      {/* --- ALL OPERATIONAL MODALS --- */}

      {/* 1. Walk-In Wizard Modal */}
      <CreateReservationModal
        isOpen={isNewBookingOpen}
        onClose={() => setIsNewBookingOpen(false)}
        initialData={slotPrefillData}
        roomTypes={state.roomTypes}
        rooms={state.rooms}
        ratePlans={state.ratePlans}
        onSubmit={handleCreateReservation}
      />

      {/* 2. Deep-Dive Folio & Reservation Details Modal */}
      <FolioModal
        isOpen={isFolioOpen}
        onClose={() => setIsFolioOpen(false)}
        reservation={selectedReservation}
        folios={state.folios}
        auditTrail={state.auditTrail}
        onCheckIn={handleCheckIn}
        onCheckOut={handleCheckOut}
        onAddTransaction={handleAddFolioTransaction}
        onSettleFolio={handleSettleFolio}
        onOpenRoomMove={(res) => {
          setSelectedResForMove(res);
          setIsRoomMoveOpen(true);
        }}
        onOpenVoucher={(res) => {
          setSelectedResForVoucher(res);
          setIsVoucherOpen(true);
        }}
        onOpenInvoice={(res, fol) => {
          setSelectedResForInvoice(res);
          setIsInvoiceOpen(true);
        }}
      />

      {/* 3. Group Room Move Modal */}
      <GroupRoomMoveModal
        isOpen={isRoomMoveOpen}
        onClose={() => setIsRoomMoveOpen(false)}
        reservation={selectedResForMove}
        rooms={state.rooms}
        roomTypes={state.roomTypes}
        onMoveRoom={handleMoveRoom}
      />

      {/* 4. Branded Booking Voucher Modal */}
      <BookingVoucherModal
        isOpen={isVoucherOpen}
        onClose={() => setIsVoucherOpen(false)}
        reservation={
          selectedResForVoucher
            ? (state.reservations.find((r) => r.id === selectedResForVoucher.id) || selectedResForVoucher)
            : null
        }
        property={state.property}
      />

      {/* 5. Legal Indian GST Tax Invoice Modal */}
      <GstInvoiceModal
        isOpen={isInvoiceOpen}
        onClose={() => setIsInvoiceOpen(false)}
        reservation={
          selectedResForInvoice
            ? (state.reservations.find((r) => r.id === selectedResForInvoice.id) || selectedResForInvoice)
            : null
        }
        folio={selectedResForInvoice ? state.folios[selectedResForInvoice.folioId] : null}
        property={state.property}
      />

      {/* 6. Maintenance Block Modal */}
      <MaintenanceBlockModal
        isOpen={isMaintenanceOpen}
        onClose={() => setIsMaintenanceOpen(false)}
        initialData={maintenanceInitialData}
        rooms={state.rooms}
        onSubmit={handleAddMaintenanceBlock}
        onDelete={handleDeleteMaintenanceBlock}
      />

      <GlobalTooltip />
    </div>
  );
}
