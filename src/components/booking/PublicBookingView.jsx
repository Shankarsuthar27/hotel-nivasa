import React, { useState, useEffect, useMemo } from 'react';
import { Building2, Calendar, Users, BedDouble, CheckCircle2, Phone, Mail, MapPin, AlertCircle } from 'lucide-react';
import { FadeArc } from '../ui/FadeArc';
import { firebaseConfig } from '../../services/firebase';
import { getTodayIsoDate, getNextDayIsoDate } from '../../services/dateUtils';

function getWebsiteBookingEndpoint() {
  const envUrl = typeof import.meta !== 'undefined' && import.meta.env?.VITE_WEBSITE_BOOKING_URL;
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return '/api/websiteBooking';
  }
  const projectId = firebaseConfig?.projectId || '';
  return projectId
    ? `https://us-central1-${projectId}.cloudfunctions.net/websiteBooking`
    : '/api/websiteBooking';
}

export default function PublicBookingView({ propertyId = '' }) {
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [hotel, setHotel] = useState(null);
  const [roomTypes, setRoomTypes] = useState([]);

  // Booking form state
  const [checkInDate, setCheckInDate] = useState(() => getTodayIsoDate());
  const [checkOutDate, setCheckOutDate] = useState(() => getNextDayIsoDate(getTodayIsoDate()));
  const [selectedRoomTypeId, setSelectedRoomTypeId] = useState('');
  const [roomsCount, setRoomsCount] = useState(1);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  const endpoint = useMemo(() => getWebsiteBookingEndpoint(), []);

  useEffect(() => {
    let active = true;
    async function loadHotel() {
      setIsLoading(true);
      setLoadError('');
      try {
        const qs = propertyId
          ? `propertyId=${encodeURIComponent(propertyId)}`
          : `domain=${encodeURIComponent(window.location.hostname)}`;
        const resp = await fetch(`${endpoint}?${qs}`);
        const data = await resp.json();
        if (!active) return;
        if (!resp.ok || !data.success) {
          setLoadError(data.error || 'Unable to load hotel booking page.');
          setIsLoading(false);
          return;
        }
        setHotel(data.property);
        const rts = Array.isArray(data.roomTypes) ? data.roomTypes : [];
        setRoomTypes(rts);
        if (rts.length > 0) {
          setSelectedRoomTypeId(rts[0].id);
        }
      } catch (err) {
        if (active) {
          setLoadError(
            'Could not reach booking service. Make sure Firebase Cloud Functions (websiteBooking) are deployed.'
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }
    loadHotel();
    return () => {
      active = false;
    };
  }, [endpoint, propertyId]);

  const selectedRoomType = useMemo(
    () => roomTypes.find((rt) => rt.id === selectedRoomTypeId) || roomTypes[0] || null,
    [roomTypes, selectedRoomTypeId]
  );

  const nights = useMemo(() => {
    if (!checkInDate || !checkOutDate) return 1;
    const d1 = new Date(`${checkInDate}T00:00:00`);
    const d2 = new Date(`${checkOutDate}T00:00:00`);
    const diff = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
    return Math.max(1, Number.isFinite(diff) ? diff : 1);
  }, [checkInDate, checkOutDate]);

  const nightlyRate = selectedRoomType ? Number(selectedRoomType.defaultRate) || 2500 : 2500;
  const gstPercent = nightlyRate >= 7500 ? 18 : 5;
  const roomSubtotal = nightlyRate * nights * roomsCount;
  const estimatedTax = Math.round((roomSubtotal * gstPercent) / 100);
  const estimatedTotal = roomSubtotal + estimatedTax;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    if (!guestName.trim() || !guestPhone.trim()) {
      setSubmitError('Please enter your full name and phone number.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          propertyId: hotel?.id || propertyId,
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim(),
          guestEmail: guestEmail.trim(),
          checkInDate,
          checkOutDate,
          roomTypeId: selectedRoomType?.id || '',
          roomTypeName: selectedRoomType?.name || 'Standard Room',
          ratePlanCode: selectedRoomType?.defaultPlanCode || 'BASIC',
          ratePlanName: selectedRoomType?.defaultPlanName || 'Standard',
          ratePerNight: nightlyRate,
          roomsCount,
          adults,
          children,
          specialRequests: specialRequests.trim()
        })
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        setSubmitError(data.error || 'Could not complete your booking. Please try again.');
        setIsSubmitting(false);
        return;
      }
      setConfirmedBooking(data);
    } catch (err) {
      setSubmitError('Network error while submitting booking. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div style={{ width: '100%', flex: 1, minHeight: '100vh', display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center', justifyContent: 'center', background: '#f8fafc' }}>
        <FadeArc size={44} color="#2563eb" />
        <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#475569' }}>Loading hotel booking engine...</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', padding: '1.5rem' }}>
        <div style={{ maxWidth: '460px', width: '100%', background: '#ffffff', border: '1px solid #fecaca', borderRadius: '14px', padding: '1.75rem', textAlign: 'center' }}>
          <AlertCircle size={32} color="#dc2626" style={{ margin: '0 auto 0.75rem' }} />
          <h2 style={{ margin: '0 0 0.5rem', fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>Booking Page Unavailable</h2>
          <p style={{ margin: 0, fontSize: '0.86rem', color: '#475569', lineHeight: 1.5 }}>{loadError}</p>
        </div>
      </div>
    );
  }

  if (confirmedBooking) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(180deg, #eff4ff 0%, #f8fafc 100%)', padding: '1.5rem' }}>
        <div style={{ maxWidth: '480px', width: '100%', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '2rem', textAlign: 'center', boxShadow: '0 12px 30px rgba(15, 23, 42, 0.08)' }}>
          <CheckCircle2 size={44} color="#059669" style={{ margin: '0 auto 0.75rem' }} />
          <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.3rem', fontWeight: 800, color: '#0f172a' }}>Booking Confirmed!</h2>
          <p style={{ margin: '0 0 1.25rem', fontSize: '0.86rem', color: '#475569' }}>
            Your reservation at <strong>{hotel?.name}</strong> has been received.
          </p>
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1rem', textAlign: 'left', fontSize: '0.86rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '1.25rem' }}>
            <div><strong>Booking Reference:</strong> <span style={{ color: '#2563eb', fontWeight: 700 }}>{confirmedBooking.bookingReference}</span></div>
            <div><strong>Guest Name:</strong> {guestName}</div>
            <div><strong>Check-in:</strong> {checkInDate} &nbsp;→&nbsp; <strong>Check-out:</strong> {checkOutDate} ({confirmedBooking.nights} {confirmedBooking.nights === 1 ? 'Night' : 'Nights'})</div>
            <div><strong>Room Type:</strong> {selectedRoomType?.name || 'Room'} × {roomsCount}</div>
            <div><strong>Total Payable:</strong> ₹{Number(confirmedBooking.totalAmount || 0).toLocaleString('en-IN')}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmedBooking(null);
              setGuestName('');
              setGuestPhone('');
              setGuestEmail('');
              setSpecialRequests('');
            }}
            style={{ padding: '0.6rem 1.25rem', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#ffffff', fontWeight: 600, cursor: 'pointer' }}
          >
            Make Another Booking
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(180deg, #eff4ff 0%, #f8fafc 240px)', padding: '1.5rem 1rem 3rem', color: '#0f172a' }}>
      <div style={{ maxWidth: '880px', margin: '0 auto' }}>
        {/* Hotel Header Card */}
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '1.35rem 1.5rem', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            {hotel?.logo ? (
              <img src={hotel.logo} alt={hotel.name} style={{ height: '54px', width: 'auto', objectFit: 'contain', borderRadius: '8px' }} />
            ) : (
              <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Building2 size={24} />
              </div>
            )}
            <div>
              <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: '#0f172a' }}>{hotel?.name}</h1>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', marginTop: '4px', fontSize: '0.78rem', color: '#64748b' }}>
                {(hotel?.addressLine || hotel?.city) && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <MapPin size={13} />
                    {[hotel.addressLine, hotel.city, hotel.state].filter(Boolean).join(', ')}
                  </span>
                )}
                {hotel?.phone && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <Phone size={13} />
                    {hotel.phone}
                  </span>
                )}
                {hotel?.email && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <Mail size={13} />
                    {hotel.email}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div style={{ fontSize: '0.76rem', color: '#475569', background: '#f8fafc', padding: '0.45rem 0.8rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            Check-in: <strong>{hotel?.checkInTime || '14:00'}</strong> &nbsp;|&nbsp; Check-out: <strong>{hotel?.checkOutTime || '11:00'}</strong>
          </div>
        </div>

        {/* Booking Form + Summary */}
        <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.45fr) minmax(0, 1fr)', gap: '1.25rem', alignItems: 'start' }}>
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '1.4rem', display: 'flex', flexDirection: 'column', gap: '1rem', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)' }}>
            <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Book Your Stay</h2>

            {submitError && (
              <div style={{ padding: '0.65rem 0.85rem', borderRadius: '8px', background: '#fef2f2', color: '#dc2626', fontSize: '0.82rem', fontWeight: 600 }}>
                {submitError}
              </div>
            )}

            {/* Stay Dates */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>
                  <Calendar size={13} color="#2563eb" /> Check-in Date *
                </label>
                <input
                  type="date"
                  required
                  min={getTodayIsoDate()}
                  value={checkInDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCheckInDate(val);
                    if (checkOutDate <= val) setCheckOutDate(getNextDayIsoDate(val));
                  }}
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>
                  <Calendar size={13} color="#2563eb" /> Check-out Date *
                </label>
                <input
                  type="date"
                  required
                  min={getNextDayIsoDate(checkInDate)}
                  value={checkOutDate}
                  onChange={(e) => setCheckOutDate(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
                />
              </div>
            </div>

            {/* Room Type */}
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>
                <BedDouble size={14} color="#2563eb" /> Room Type
              </label>
              <select
                value={selectedRoomTypeId}
                onChange={(e) => setSelectedRoomTypeId(e.target.value)}
                style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
              >
                {roomTypes.length === 0 ? (
                  <option value="">Standard Room (₹2,500 / night)</option>
                ) : (
                  roomTypes.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.name} — ₹{Number(rt.defaultRate || 2500).toLocaleString('en-IN')} / night ({rt.defaultPlanName})
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Rooms & Guests */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Rooms</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={roomsCount}
                  onChange={(e) => setRoomsCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>
                  <Users size={13} color="#2563eb" /> Adults
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={adults}
                  onChange={(e) => setAdults(Math.max(1, Number(e.target.value) || 1))}
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Children</label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={children}
                  onChange={(e) => setChildren(Math.max(0, Number(e.target.value) || 0))}
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
                />
              </div>
            </div>

            {/* Guest Details */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Enter your full name"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Phone Number *</label>
                <input
                  type="tel"
                  required
                  placeholder="+91 98765 43210"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Email Address</label>
              <input
                type="email"
                placeholder="guest@example.com"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Special Requests</label>
              <textarea
                rows={2}
                placeholder="Early check-in, airport pickup, etc."
                value={specialRequests}
                onChange={(e) => setSpecialRequests(e.target.value)}
                style={{ width: '100%', padding: '0.55rem 0.7rem', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.86rem', resize: 'vertical' }}
              />
            </div>
          </div>

          {/* Right Column: Price Summary */}
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '16px', padding: '1.4rem', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)' }}>
            <h3 style={{ margin: '0 0 1rem', fontSize: '1rem', fontWeight: 700 }}>Booking Summary</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.86rem', color: '#475569' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Room Type</span>
                <strong style={{ color: '#0f172a' }}>{selectedRoomType?.name || 'Standard Room'}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Duration</span>
                <strong style={{ color: '#0f172a' }}>{nights} {nights === 1 ? 'Night' : 'Nights'} × {roomsCount} {roomsCount === 1 ? 'Room' : 'Rooms'}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Room Tariff (₹{nightlyRate.toLocaleString('en-IN')}/night)</span>
                <strong style={{ color: '#0f172a' }}>₹{roomSubtotal.toLocaleString('en-IN')}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>GST ({gstPercent}%)</span>
                <strong style={{ color: '#0f172a' }}>₹{estimatedTax.toLocaleString('en-IN')}</strong>
              </div>
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem', marginTop: '0.25rem', display: 'flex', justifyContent: 'space-between', fontSize: '1.05rem', color: '#0f172a' }}>
                <strong>Total Payable</strong>
                <strong style={{ color: '#2563eb' }}>₹{estimatedTotal.toLocaleString('en-IN')}</strong>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                width: '100%',
                marginTop: '1.25rem',
                padding: '0.75rem 1rem',
                borderRadius: '10px',
                border: 'none',
                background: '#2563eb',
                color: '#ffffff',
                fontSize: '0.92rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              {isSubmitting ? 'Confirming...' : 'Confirm Booking'}
            </button>
            <p style={{ margin: '0.65rem 0 0', fontSize: '0.74rem', color: '#64748b', textAlign: 'center' }}>
              Pay at hotel upon arrival. Instant confirmation sent to {hotel?.name}.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
