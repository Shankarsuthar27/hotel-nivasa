import React from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, Send, Building } from 'lucide-react';
import { getAccurateArrivalTime, normalizeDateStr, formatTimeToHhMm } from '../../services/dateUtils';
import { pmsStore } from '../../services/pmsStore';
import { calculateRoomTax } from '../../services/taxEngine';
import hotelNivasaLogo from '../../assets/hotel-nivasa-logo.png';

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

function formatPaymentMethodLabel(method) {
  if (!method) return 'Cash';
  const raw = String(method).trim();
  const key = raw.toLowerCase().replace(/[\s_-]+/g, '_');
  const map = {
    upi: 'UPI',
    cash: 'Cash',
    card: 'Card',
    credit_card: 'Credit Card',
    debit_card: 'Debit Card',
    bank_transfer: 'Bank Transfer',
    neft: 'NEFT',
    rtgs: 'RTGS',
    imps: 'IMPS',
    cheque: 'Cheque',
    online: 'Online',
    wallet: 'Wallet'
  };
  return map[key] || raw.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function extractPaymentDetails(transactions = [], reservation = {}, fallbackPaidAmount = 0) {
  const list = (transactions || [])
    .filter((tx) => tx && !tx.isVoided && (tx.type === 'PAYMENT' || tx.direction === 'CREDIT' || tx.direction === 'Credit' || Number(tx.amount) < 0))
    .map((tx) => {
      const methodLabel = formatPaymentMethodLabel(tx.paymentMethod || tx.mode || reservation.paymentMode || reservation.paymentMethod || 'Cash');
      const rawRef = tx.receiptNumber || (tx.reference && tx.reference !== '-' ? tx.reference : '') || tx.voucherNumber || '';
      return {
        methodLabel,
        ref: String(rawRef).trim(),
        amount: Math.abs(Number(tx.amount) || 0)
      };
    });

  if (list.length === 0 && fallbackPaidAmount > 0) {
    const methodLabel = formatPaymentMethodLabel(reservation.paymentMode || reservation.paymentMethod || 'Cash');
    const rawRef = reservation.paymentReference || reservation.receiptNumber || '';
    list.push({
      methodLabel,
      ref: String(rawRef).trim(),
      amount: fallbackPaidAmount
    });
  }
  return list;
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

  const rawGroupRooms = (Array.isArray(reservation.allocatedRooms) && reservation.allocatedRooms.length > 0)
    ? reservation.allocatedRooms
    : (Array.isArray(reservation.configuredRooms) && reservation.configuredRooms.length > 0 ? reservation.configuredRooms : []);
  const isGroupVoucher = rawGroupRooms.length > 1;
  const voucherRoomsList = isGroupVoucher
    ? rawGroupRooms.map((rm) => {
        const rmNum = rm?.roomNumber || (rm?.roomId ? String(rm.roomId).replace(/^rm_/, '') : '');
        const rmRate = isCancelledStatus ? 0 : (Number(rm?.rate) || Number(reservation.baseRatePerNight) || 0);
        const rmCalc = isCancelledStatus
          ? { taxableAmount: 0, totalTax: 0, grossTotal: 0 }
          : calculateRoomTax(rmRate, nights, {
              isComplimentary: Boolean(reservation.isComplimentary),
              isTaxExempt: Boolean(reservation.isTaxExempt),
              isTaxInclusive: typeof rm?.isTaxInclusive === 'boolean' ? rm.isTaxInclusive : Boolean(reservation.isTaxInclusive)
            });
        return {
          roomNumber: rmNum,
          roomTypeName: rm?.roomTypeName || reservation.roomTypeName || 'Room',
          ratePlanCode: rm?.ratePlanCode || rm?.ratePlanName || reservation.ratePlanCode || '',
          adults: Number(rm?.adults) || 1,
          children: Number(rm?.children) || 0,
          ratePerNight: isCancelledStatus ? 0 : Math.round(((rmCalc.taxableAmount || rmRate * nights) / Math.max(1, nights)) * 100) / 100,
          taxTotal: Number(rmCalc.totalTax) || 0,
          grossTotal: isCancelledStatus ? 0 : (Number(rmCalc.grossTotal) || rmRate * nights)
        };
      })
    : null;

  const liveFolio = reservation.folioId ? (pmsStore.getState()?.folios?.[reservation.folioId] || null) : null;
  const paymentDetails = extractPaymentDetails(liveFolio?.transactions || [], reservation, paidAmount);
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

  return createPortal(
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
          <div className="voucher-no-break" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #0f172a', paddingBottom: '1rem', marginBottom: '1.1rem', gap: '1rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.5rem' }}>
              {(() => {
                const logoSrc =
                  property?.logo ||
                  property?.organizationIcon ||
                  (pmsStore?.isLegacyPrimaryProperty?.() ? hotelNivasaLogo : '');
                if (!logoSrc) return null;
                return (
                  <img
                    src={logoSrc}
                    alt={propertyName}
                    style={{ height: '60px', width: 'auto', objectFit: 'contain', display: 'block' }}
                  />
                );
              })()}
              <div>
                <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>{propertyName}</h2>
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
                RESERVATION ALLOCATION{isGroupVoucher ? ` (${voucherRoomsList.length} ROOMS)` : ''}
              </div>
              {isGroupVoucher ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  {voucherRoomsList.map((vRm, vIdx) => (
                    <div key={`v-alloc-${vIdx}`} style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>
                      {vRm.roomNumber ? `Room ${vRm.roomNumber}` : 'Unassigned'}
                      {vRm.roomTypeName ? ` (${vRm.roomTypeName})` : ''}
                      {vRm.ratePlanCode ? ` • Plan: ${vRm.ratePlanCode}` : ''}
                      <span style={{ fontWeight: 500, color: '#475569', fontSize: '0.78rem' }}>
                        {' '}• {vRm.adults} {vRm.adults === 1 ? 'Adult' : 'Adults'}
                        {vRm.children > 0 ? `, ${vRm.children} ${vRm.children === 1 ? 'Child' : 'Children'}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f172a' }}>
                  {reservation.roomNumber ? `Room ${reservation.roomNumber}` : 'Unassigned'}
                  {reservation.roomTypeName ? ` (${reservation.roomTypeName})` : ''}
                  {reservation.ratePlanCode ? ` • Plan: ${reservation.ratePlanCode}` : ''}
                </div>
              )}
              <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '0.15rem' }}>
                Total Occupancy: {adults} {adults === 1 ? 'Adult' : 'Adults'}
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
              {isGroupVoucher ? (
                voucherRoomsList.map((vRm, vIdx) => (
                  <tr key={`v-row-${vIdx}`} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '0.55rem 0.65rem' }}>
                      <strong>Room Accommodation (SAC: 996311)</strong>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        {vRm.roomNumber ? `Room ${vRm.roomNumber}` : 'Room Unassigned'}
                        {vRm.roomTypeName ? ` • ${vRm.roomTypeName}` : ''}
                        {vRm.ratePlanCode ? ` (${vRm.ratePlanCode})` : ''}
                      </div>
                    </td>
                    <td style={{ padding: '0.55rem 0.65rem', textAlign: 'center' }}>{nights}</td>
                    <td style={{ padding: '0.55rem 0.65rem', textAlign: 'right' }}>₹{formatInr(vRm.ratePerNight)}</td>
                    <td style={{ padding: '0.55rem 0.65rem', textAlign: 'right' }}>₹{formatInr(vRm.taxTotal)}</td>
                    <td style={{ padding: '0.55rem 0.65rem', textAlign: 'right', fontWeight: 700 }}>₹{formatInr(vRm.grossTotal)}</td>
                  </tr>
                ))
              ) : (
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
              )}
              {extraDebitCharges.map((tx) => {
                const txBase = Number(tx.amount) || 0;
                const txTax = Number(tx.tax) || 0;
                const txTotal = txBase + txTax;
                return (
                  <tr key={tx.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '0.65rem 0.75rem' }}>
                      <strong>{tx.category || 'Extra Charge'}</strong>
                      {(tx.roomNumber || (tx.desc && tx.desc !== tx.category)) && (
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          {tx.roomNumber ? `Room ${tx.roomNumber}` : ''}
                          {tx.roomNumber && tx.desc && tx.desc !== tx.category ? ' • ' : ''}
                          {tx.desc && tx.desc !== tx.category ? tx.desc : ''}
                        </div>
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
              {paymentDetails.length > 0 && (
                <tr>
                  <td colSpan={4} style={{ padding: '0.2rem 0.75rem 0.45rem', textAlign: 'right', verticalAlign: 'top', fontSize: '0.76rem', color: '#64748b' }}>
                    Payment Type &amp; Ref:
                  </td>
                  <td style={{ padding: '0.2rem 0.75rem 0.45rem', textAlign: 'right', fontSize: '0.76rem', color: '#0f172a', fontWeight: 600 }}>
                    {paymentDetails.map((p, idx) => (
                      <div key={idx}>
                        {p.methodLabel}{p.ref ? ` (Ref: ${p.ref})` : ''}{paymentDetails.length > 1 ? ` — ₹${formatInr(p.amount)}` : ''}
                      </div>
                    ))}
                  </td>
                </tr>
              )}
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
          <div className="voucher-no-break" style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem', fontSize: '0.74rem', color: '#64748b', lineHeight: 1.55 }}>
            <p><strong>Hotel Policies & Terms:</strong></p>
            <ul style={{ paddingLeft: '1.25rem' }}>
              <li>Government-issued photo identification (Aadhaar, Passport, or Driving License) is mandatory for all adults upon check-in.</li>
              <li>Standard Check-In time is {formatVoucherTime(property?.checkInTime || '14:00')} and Check-Out time is {formatVoucherTime(property?.checkOutTime || '11:00')}. Early check-in or late check-out is subject to room availability.</li>
              <li>Smoking is strictly prohibited in all indoor guest rooms and public spaces.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
