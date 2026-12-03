import React from 'react';
import { X, Printer, Send, Building } from 'lucide-react';
import { getAccurateArrivalTime, normalizeDateStr, formatTimeToHhMm } from '../../services/dateUtils';
import { pmsStore } from '../../services/pmsStore';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatVoucherDate(dateVal) {
  const iso = normalizeDateStr(dateVal);
  if (!iso) return 'N/A';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  const [, y, m, d] = match;
  const monthIdx = parseInt(m, 10) - 1;
  return `${d} ${MONTH_NAMES[monthIdx] || m} ${y}`;
}

function formatVoucherTime(timeVal) {
  const hhmm = formatTimeToHhMm(timeVal);
  if (!hhmm) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  if (Number.isNaN(h)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${mStr} ${period}`;
}

function formatInr(amount) {
  return (Number(amount) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatBookingSource(source) {
  if (!source) return 'Direct';
  const map = {
    walk_in: 'Walk-In',
    'walk-in': 'Walk-In',
    website: 'Website',
    ota: 'OTA',
    travel_agent: 'Travel Agent',
    'travel agent': 'Travel Agent',
    corporate: 'Corporate',
    phone: 'Phone',
    direct: 'Direct'
  };
  const key = String(source).trim().toLowerCase();
  if (map[key]) return map[key];
  return String(source)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatStatus(status) {
  if (!status) return 'Confirmed';
  return String(status)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function BookingVoucherModal({ isOpen, onClose, reservation, property }) {
  if (!isOpen || !reservation) return null;

  const propertyName = property?.name || property?.legalName || property?.tradeName || 'Hotel';
  const propertyGstin = property?.gstin?.trim().toUpperCase();
  const propertyAddress = [
    property?.addressLine,
    property?.city,
    property?.state
  ].filter(Boolean).join(', ');
  const fullPropertyAddress = [propertyAddress, property?.postalCode].filter(Boolean).join(' - ');

  const rawGuestName = reservation.primaryGuest?.name || reservation.guestName || 'Guest';
  const guestName = String(rawGuestName).replace(/\s*-\s*$/, '').trim() || 'Guest';
  const guestCompany = reservation.company || reservation.primaryGuest?.company || '';
  const guestPhone = reservation.primaryGuest?.phone || reservation.guestPhone || 'N/A';
  const guestEmail = reservation.primaryGuest?.email || reservation.guestEmail || '';
  const guestGstin = (reservation.guestGstin || reservation.primaryGuest?.gstin || '').trim().toUpperCase();

  const nights = Number(reservation.nights) || 1;
  const adults = Number(reservation.adults) || 1;
  const children = Number(reservation.children) || 0;
  const statusNorm = String(reservation.status || '').toLowerCase().replace(/[\s-]/g, '_');
  const isCheckedOutStatus = statusNorm === 'checked_out';
  const isConfirmedStatus = statusNorm === 'confirmed';
  const isCancelledStatus = statusNorm === 'cancelled' || statusNorm === 'canceled';

  const totalAmount = isCancelledStatus ? 0 : (Number(reservation.totalAmount) || 0);
  const paidAmount = Number(reservation.paidAmount) || 0;
  const balanceDue = isCancelledStatus ? 0 : Math.max(0, Number(reservation.balanceDue ?? (totalAmount - paidAmount)) || 0);

  const liveFolio = reservation.folioId ? (pmsStore.getState()?.folios?.[reservation.folioId] || null) : null;
  const extraDebitCharges = isCancelledStatus
    ? []
    : (liveFolio?.transactions || []).filter(
        (t) => !t.isVoided && t.type !== 'ROOM_CHARGE' && (t.direction === 'DEBIT' || Number(t.amount) > 0)
      );
  const extraChargesTotal = extraDebitCharges.reduce(
    (sum, t) => sum + (Number(t.amount) || 0) + (Number(t.tax) || 0),
    0
  );
  const roomRateDisplay = isCancelledStatus ? 0 : (Number(reservation.baseRatePerNight) || 0);
  const roomSectionTotal = isCancelledStatus
    ? 0
    : (extraDebitCharges.length > 0 ? Math.max(0, totalAmount - extraChargesTotal) : totalAmount);
  const roomTaxDisplay = isCancelledStatus
    ? 0
    : (extraDebitCharges.length > 0
        ? (liveFolio?.transactions || [])
            .filter((t) => !t.isVoided && t.type === 'ROOM_CHARGE')
            .reduce((sum, t) => sum + (Number(t.tax) || 0), 0) || Number(reservation.taxAmount || 0)
        : Number(reservation.taxAmount || 0));

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="modal-overlay printable-modal" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '760px' }}>
        {/* Actions Bar (hidden on print) */}
        <div className="modal-header no-print">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Building size={18} color="#2563eb" />
            <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>
              Booking Voucher — {reservation.bookingReference || reservation.id}
            </h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button className="btn-secondary" onClick={handlePrint}>
              <Printer size={15} />
              <span>Print Voucher</span>
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                alert(`Voucher dispatched to ${guestEmail || guestPhone} via WhatsApp & Email!`);
              }}
            >
              <Send size={15} />
              <span>Send to Guest</span>
            </button>
            <button className="btn-secondary" onClick={onClose} style={{ padding: '0.35rem 0.55rem' }}>
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Printable Voucher Body */}
        <div className="modal-body printable-document" style={{ padding: '2rem' }}>
          {/* Hotel Letterhead */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #0f172a', paddingBottom: '1.25rem', marginBottom: '1.5rem', gap: '1rem' }}>
            <div>
              <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>{propertyName}</h2>
              {fullPropertyAddress && (
                <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0.25rem 0 0' }}>{fullPropertyAddress}</p>
              )}
              <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0.15rem 0 0' }}>
                Tel: {property?.phone || 'N/A'} • Email: {property?.email || 'N/A'}
              </p>
              <p style={{ fontSize: '0.75rem', color: '#0f172a', fontWeight: 600, margin: '0.2rem 0 0' }}>
                GSTIN: <span style={{ fontFamily: 'var(--font-mono)', color: propertyGstin ? '#0f172a' : '#64748b' }}>{propertyGstin || 'Unregistered'}</span>
              </p>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{
                background: '#eff6ff',
                color: '#2563eb',
                padding: '0.35rem 0.85rem',
                borderRadius: 'var(--radius-sm)',
                fontWeight: 800,
                fontSize: '0.9rem',
                display: 'inline-block',
                marginBottom: '0.45rem'
              }}>
                GUEST BOOKING VOUCHER
              </div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0f172a', fontFamily: 'var(--font-mono)' }}>
                {reservation.bookingReference || reservation.id}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem' }}>
                Booked via {formatBookingSource(reservation.bookingSource)} • {formatStatus(reservation.status)}
              </div>
            </div>
          </div>

          {/* Guest & Stay Matrix */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', marginBottom: '1.5rem', background: '#f8fafc', padding: '1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid #e2e8f0' }}>
            <div>
              <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: '#64748b', fontWeight: 700, marginBottom: '0.25rem' }}>
                GUEST INFORMATION
              </div>
              <div style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                {guestName}
              </div>
              {guestCompany && (
                <div style={{ fontSize: '0.8rem', color: '#334155', fontWeight: 600 }}>
                  {guestCompany}
                </div>
              )}
              <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '0.15rem' }}>
                Phone: {guestPhone}
              </div>
              {guestEmail && (
                <div style={{ fontSize: '0.82rem', color: '#475569' }}>
                  Email: {guestEmail}
                </div>
              )}
              {guestGstin && (
                <div style={{ fontSize: '0.78rem', color: '#2563eb', fontWeight: 600, marginTop: '0.25rem', fontFamily: 'var(--font-mono)' }}>
                  Guest GSTIN: {guestGstin}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: '#64748b', fontWeight: 700, marginBottom: '0.25rem' }}>
                RESERVATION ALLOCATION
              </div>
              <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f172a' }}>
                {reservation.roomNumber ? `Room ${reservation.roomNumber}` : 'Unassigned'}
                {reservation.roomTypeName ? ` (${reservation.roomTypeName})` : ''}
                {reservation.ratePlanCode ? ` • Plan: ${reservation.ratePlanCode}` : ''}
              </div>
              <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '0.15rem' }}>
                Occupancy: {adults} {adults === 1 ? 'Adult' : 'Adults'}
                {children > 0 ? `, ${children} ${children === 1 ? 'Child' : 'Children'}` : ''}
              </div>
              {(() => {
                const isCheckedOut = String(reservation.status || '').toLowerCase() === 'checked_out';
                const checkInTimeFmt = formatVoucherTime(getAccurateArrivalTime(reservation));
                const checkOutDateStr = normalizeDateStr(reservation.checkOutDate);
                const checkOutTimeStr = formatTimeToHhMm(reservation.checkOutTime || '11:00') || '11:00';

                return (
                  <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '0.25rem', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <div>
                      Stay: <strong>{formatVoucherDate(reservation.checkInDate)}</strong> – <strong>{formatVoucherDate(reservation.checkOutDate)}</strong> ({nights} {nights === 1 ? 'Night' : 'Nights'})
                    </div>
                    <div>
                      Check-in: <strong>{formatVoucherDate(reservation.checkInDate)}</strong>{checkInTimeFmt ? `, ${checkInTimeFmt}` : ''}
                    </div>
                    <div style={isCheckedOut ? { color: '#0f766e', fontWeight: 600 } : undefined}>
                      {isCheckedOut ? 'Checked Out' : 'Check-out'}: <strong>{formatVoucherDate(checkOutDateStr)}</strong>, {formatVoucherTime(checkOutTimeStr)}
                    </div>
                    {reservation.checkOutNote && String(reservation.checkOutNote).trim() !== '' && (
                      <div style={{ marginTop: '2px', color: '#334155' }}>
                        Check-out Note: <strong>{reservation.checkOutNote}</strong>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {reservation.specialRequests && (
            <div style={{ marginBottom: '1.25rem', padding: '0.7rem 1rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 'var(--radius-sm)', fontSize: '0.8rem', color: '#92400e' }}>
              <strong>Special Requests:</strong> {reservation.specialRequests}
            </div>
          )}

          {/* Financial Breakdown Table */}
          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '1.5rem', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: '#f1f5f9', borderBottom: '2px solid #cbd5e1' }}>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left' }}>Description</th>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>Nights</th>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Tariff/Night</th>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Tax (GST)</th>
                <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Total Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '0.75rem' }}>
                  <strong>Room Accommodation (SAC: 996311)</strong>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    {reservation.roomNumber ? `Room ${reservation.roomNumber}` : 'Room Unassigned'}
                    {reservation.ratePlanCode ? ` (${reservation.ratePlanCode})` : ''}
                  </div>
                </td>
                <td style={{ padding: '0.75rem', textAlign: 'center' }}>{nights}</td>
                <td style={{ padding: '0.75rem', textAlign: 'right' }}>₹{formatInr(roomRateDisplay)}</td>
                <td style={{ padding: '0.75rem', textAlign: 'right' }}>₹{formatInr(roomTaxDisplay)}</td>
                <td style={{ padding: '0.75rem', textAlign: 'right', fontWeight: 700 }}>₹{formatInr(roomSectionTotal)}</td>
              </tr>
              {extraDebitCharges.map((tx) => {
                const txBase = Number(tx.amount) || 0;
                const txTax = Number(tx.tax) || 0;
                const txTotal = txBase + txTax;
                return (
                  <tr key={tx.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '0.65rem 0.75rem' }}>
                      <strong>{tx.category || 'Extra Charge'}</strong>
                      {tx.desc && tx.desc !== tx.category && (
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{tx.desc}</div>
                      )}
                    </td>
                    <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>1</td>
                    <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>₹{formatInr(txBase)}</td>
                    <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>₹{formatInr(txTax)}</td>
                    <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 700 }}>₹{formatInr(txTotal)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4} style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>Total Booking Cost:</td>
                <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: 700 }}>₹{formatInr(totalAmount)}</td>
              </tr>
              <tr>
                <td colSpan={4} style={{ padding: '0.4rem 0.75rem', textAlign: 'right', color: '#059669', fontWeight: 600 }}>Amount Paid / Advance:</td>
                <td style={{ padding: '0.4rem 0.75rem', textAlign: 'right', color: '#059669', fontWeight: 700 }}>
                  {paidAmount > 0 ? `-₹${formatInr(paidAmount)}` : '₹0.00'}
                </td>
              </tr>
              <tr style={{ fontSize: '0.96rem', borderTop: '2px solid #0f172a' }}>
                <td colSpan={4} style={{ padding: '0.75rem', textAlign: 'right', fontWeight: 800 }}>
                  {isConfirmedStatus ? 'Balance Payable at Check-In:' : (isCheckedOutStatus ? 'Net Balance Due:' : 'Balance Due:')}
                </td>
                <td style={{ padding: '0.75rem', textAlign: 'right', fontWeight: 800, color: balanceDue > 0 ? '#dc2626' : '#059669' }}>
                  {isCancelledStatus ? '₹0.00 (Cancelled)' : (balanceDue > 0 ? `₹${formatInr(balanceDue)}` : '₹0.00 (Paid)')}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Hotel Policies & Verification */}
          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '1rem', fontSize: '0.74rem', color: '#64748b', lineHeight: 1.6 }}>
            <p><strong>Hotel Policies & Terms:</strong></p>
            <ul style={{ paddingLeft: '1.25rem' }}>
              <li>Government-issued photo identification (Aadhaar, Passport, or Driving License) is mandatory for all adults upon check-in.</li>
              <li>Standard Check-In time is {formatVoucherTime(property?.checkInTime || '14:00')} and Check-Out time is {formatVoucherTime(property?.checkOutTime || '11:00')}. Early check-in or late check-out is subject to room availability.</li>
              <li>Smoking is strictly prohibited in all indoor guest rooms and public spaces.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
