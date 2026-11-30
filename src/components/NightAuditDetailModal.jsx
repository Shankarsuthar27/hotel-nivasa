import React, { useState, useEffect } from 'react';
import {
  X,
  Printer,
  Download,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Building,
  User,
  Search,
  DollarSign,
  TrendingUp,
  Percent,
  Receipt
} from 'lucide-react';
import { formatCurrency, formatDisplayDate } from '../services/nightAuditEngine';
import { getTodayIsoDate, getNextDayIsoDate } from '../services/dateUtils';

export default function NightAuditDetailModal({
  isOpen,
  onClose,
  auditRecord,
  property = {}
}) {
  const [activeTab, setActiveTab] = useState('summary');
  const [searchQuery, setSearchQuery] = useState('');
  const [printFormat, setPrintFormat] = useState('a4'); // 'a4' | 'thermal'

  // Close on Escape
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && isOpen) onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !auditRecord) return null;

  const displayDate = auditRecord.date || formatDisplayDate(auditRecord.auditDate) || formatDisplayDate(getTodayIsoDate());
  const newDate = auditRecord.newBusinessDate || formatDisplayDate(auditRecord.newBusinessDateIso) || formatDisplayDate(getNextDayIsoDate(auditRecord.auditDate || getTodayIsoDate()));
  const performedBy = auditRecord.performedBy || auditRecord.startedBy || 'System';
  const completedTime = auditRecord.completedTime || auditRecord.completedAt || (auditRecord.performedAt ? `${formatDisplayDate(auditRecord.performedAt)} ${new Date(auditRecord.performedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}` : `${displayDate} 01:00 AM`);

  const checkedOutList = auditRecord.checkedOutList || [];

  const storedRoomCharges = auditRecord.roomCharges || [];
  const rawRoomCharges = storedRoomCharges.length > 0
    ? storedRoomCharges
    : checkedOutList
        .filter((co) => (Number(co.roomCharges) || 0) > 0 || (Number(co.tax) || 0) > 0)
        .map((co) => {
          const nightsCnt = Math.max(1, Number(co.nights) || 1);
          const perNightTariff = Math.round(((Number(co.roomCharges) || 0) / nightsCnt) * 100) / 100;
          const perNightTax = Math.round(((Number(co.tax) || 0) / nightsCnt) * 100) / 100;
          const cgst = Math.round((perNightTax / 2) * 100) / 100;
          const sgst = Math.round((perNightTax - cgst) * 100) / 100;
          return {
            room: co.room || '—',
            folio: co.folio ? String(co.folio).toUpperCase() : '—',
            guest: co.guest || 'Guest',
            nrmlTariff: perNightTariff,
            ofrdTariff: perNightTariff,
            cgst,
            sgst,
            totalTax: perNightTax,
            totalRent: Math.round((perNightTariff + perNightTax) * 100) / 100,
            note: 'Checked Out'
          };
        });

  const filteredRoomCharges = searchQuery.trim()
    ? rawRoomCharges.filter(
        (rc) =>
          (rc.room || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
          (rc.guest || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
          (rc.folio || '').toLowerCase().includes(searchQuery.toLowerCase())
      )
    : rawRoomCharges;

  const totalTariff = rawRoomCharges.reduce((acc, r) => acc + (Number(r.ofrdTariff) || 0), 0);
  const totalCGST = rawRoomCharges.reduce((acc, r) => acc + (Number(r.cgst) || 0), 0);
  const totalSGST = rawRoomCharges.reduce((acc, r) => acc + (Number(r.sgst) || 0), 0);
  const totalRentSum = rawRoomCharges.reduce((acc, r) => acc + (Number(r.totalRent) || 0), 0);

  const baseKpis = auditRecord.kpis || {
    totalRooms: auditRecord.roomStatus?.total || 0,
    sellableRooms: auditRecord.roomStatus?.total || 0,
    occupiedRooms: auditRecord.roomStatus?.occupied || 0,
    vacantRooms: auditRecord.roomStatus?.vacant || 0,
    blockedRooms: auditRecord.roomStatus?.blocked || 0,
    occupancyPercent: auditRecord.occupancyPercent || 0,
    adr: auditRecord.adr || 0,
    revpar: auditRecord.revpar || 0,
    totalRoomRevenue: auditRecord.totalRoomTariff || 0
  };
  const effectiveOccupied = baseKpis.occupiedRooms > 0 ? baseKpis.occupiedRooms : rawRoomCharges.length;
  const effectiveTotalRooms = baseKpis.totalRooms || 0;
  const effectiveSellable = baseKpis.sellableRooms || effectiveTotalRooms || 1;
  const effectiveRevenue = baseKpis.totalRoomRevenue > 0 ? baseKpis.totalRoomRevenue : totalTariff;
  const kpis = {
    ...baseKpis,
    occupiedRooms: effectiveOccupied,
    vacantRooms: baseKpis.occupiedRooms > 0
      ? baseKpis.vacantRooms
      : Math.max(0, effectiveTotalRooms - effectiveOccupied - (baseKpis.blockedRooms || 0)),
    occupancyPercent: baseKpis.occupancyPercent > 0
      ? baseKpis.occupancyPercent
      : (effectiveSellable > 0 ? Math.round((effectiveOccupied / effectiveSellable) * 1000) / 10 : 0),
    adr: baseKpis.adr > 0
      ? baseKpis.adr
      : (effectiveOccupied > 0 ? Math.round((effectiveRevenue / effectiveOccupied) * 100) / 100 : 0),
    revpar: baseKpis.revpar > 0
      ? baseKpis.revpar
      : (effectiveSellable > 0 ? Math.round((effectiveRevenue / effectiveSellable) * 100) / 100 : 0),
    totalRoomRevenue: effectiveRevenue
  };

  const paxStatus = auditRecord.paxStatus || [
    { status: 'Arrived', rooms: 0, adult: 0, child: 0 },
    { status: 'Checked Out', rooms: checkedOutList.length, adult: checkedOutList.length, child: 0 },
    { status: 'Stayover', rooms: storedRoomCharges.length, adult: storedRoomCharges.length, child: 0 }
  ];

  const outletRevenues = auditRecord.outletRevenues || {
    roomRent: { name: 'Front Office / Rooms', amount: totalTariff },
    restaurant: { name: 'Restaurant / F&B', amount: 0 },
    roomService: { name: 'Room Service', amount: 0 },
    laundry: { name: 'Laundry', amount: 0 },
    spa: { name: 'Spa & Wellness', amount: 0 },
    extraCharges: { name: 'Extra Charges', amount: 0 }
  };
  const totalDepartmentRevenue = Object.values(outletRevenues).reduce(
    (sum, o) => sum + (Number(o?.amount) || 0),
    0
  );

  const collections = auditRecord.collections || {
    cash: { name: 'Cash', amount: 0 },
    upi: { name: 'UPI / QR', amount: 0 },
    card: { name: 'Card', amount: 0 },
    bankTransfer: { name: 'Bank Transfer', amount: 0 },
    cityLedger: { name: 'City Ledger', amount: 0 }
  };
  const totalCollectionsSum = Object.values(collections).reduce(
    (sum, c) => sum + (Number(c?.amount) || 0),
    0
  );

  // CSV Export for Room Charges & GST Register
  const handleExportCSV = () => {
    if (rawRoomCharges.length === 0) {
      alert('No room charges to export.');
      return;
    }

    const headers = [
      'Room',
      'Folio No',
      'Guest Name',
      'Rack Tariff (INR)',
      'Offered Tariff (INR)',
      'CGST (INR)',
      'SGST (INR)',
      'Total Rent (INR)',
      'Manager Note'
    ];

    const rows = rawRoomCharges.map((r) => [
      `"${r.room || ''}"`,
      `"${r.folio || ''}"`,
      `"${r.guest || ''}"`,
      (r.nrmlTariff || 0).toFixed(2),
      (r.ofrdTariff || 0).toFixed(2),
      (r.cgst || 0).toFixed(2),
      (r.sgst || 0).toFixed(2),
      (r.totalRent || 0).toFixed(2),
      `"${r.note || ''}"`
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Night_Audit_${displayDate.replace(/\s+/g, '_')}_Room_Charges_GST.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const escHtml = (v) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const handlePrint = (mode = 'a4') => {
    setPrintFormat(mode);
    const propName = property?.name || 'HOTEL NIVASA';
    const propSub = [property?.address, property?.city, property?.state].filter(Boolean).join(', ');
    const propContact = [property?.phone, property?.email, property?.gstin ? `GSTIN: ${property.gstin}` : '']
      .filter(Boolean)
      .join(' • ');

    const isThermal = mode === 'thermal';

    const roomChargesRowsHtml = rawRoomCharges.length === 0
      ? `<tr><td colspan="8" style="text-align:center;color:#64748b;padding:10px;">No stayover room charges recorded</td></tr>`
      : rawRoomCharges
          .map(
            (rc) => `
          <tr>
            <td><strong>${escHtml(rc.room)}</strong></td>
            <td style="font-family:monospace;">${escHtml(rc.folio)}</td>
            <td>${escHtml(rc.guest)}</td>
            <td class="num">${formatCurrency(rc.nrmlTariff)}</td>
            <td class="num">${formatCurrency(rc.ofrdTariff)}</td>
            <td class="num">${formatCurrency(rc.cgst)}</td>
            <td class="num">${formatCurrency(rc.sgst)}</td>
            <td class="num"><strong>${formatCurrency(rc.totalRent)}</strong></td>
          </tr>`
          )
          .join('') +
        `
          <tr class="total-row">
            <td colspan="4"><strong>Total (${rawRoomCharges.length} ${rawRoomCharges.length === 1 ? 'Room' : 'Rooms'})</strong></td>
            <td class="num"><strong>${formatCurrency(totalTariff)}</strong></td>
            <td class="num"><strong>${formatCurrency(totalCGST)}</strong></td>
            <td class="num"><strong>${formatCurrency(totalSGST)}</strong></td>
            <td class="num"><strong>${formatCurrency(totalRentSum)}</strong></td>
          </tr>`;

    const checkedOutRowsHtml = checkedOutList.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:10px;">No departures occurred on this business date</td></tr>`
      : checkedOutList
          .map(
            (co) => `
          <tr>
            <td><strong>${escHtml(co.room)}</strong></td>
            <td style="font-family:monospace;">${escHtml(co.folio)}</td>
            <td>${escHtml(co.guest)}</td>
            <td>${escHtml(co.arrival)} → ${escHtml(co.departure)}</td>
            <td class="num">${formatCurrency(co.roomCharges)}</td>
            <td class="num">${formatCurrency(co.tax)}</td>
            <td class="num"><strong>${formatCurrency(co.payment)}</strong></td>
          </tr>`
          )
          .join('');

    const htmlA4 = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Night Audit Report - ${escHtml(displayDate)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 10pt; line-height: 1.4; }
    .header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
    .header h1 { margin: 0 0 3px; font-size: 16pt; letter-spacing: 0.4px; }
    .header .sub { font-size: 9pt; color: #475569; margin: 2px 0; }
    .meta-bar { display: flex; justify-content: space-between; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 8.5pt; margin-bottom: 14px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
    .kpi-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #ffffff; }
    .kpi-label { font-size: 7.5pt; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 13pt; font-weight: 700; color: #0f172a; margin: 2px 0; }
    .kpi-sub { font-size: 7.5pt; color: #64748b; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    h3 { font-size: 10pt; margin: 12px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #cbd5e1; color: #1e293b; text-transform: uppercase; letter-spacing: 0.3px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 8.5pt; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; color: #334155; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .ctr { text-align: center; }
    .total-row td { background: #f8fafc; font-weight: 700; border-top: 1.5px solid #64748b; }
    .inv-strip { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 12px; }
    .notes { border: 1px solid #cbd5e1; background: #f8fafc; padding: 8px 10px; border-radius: 6px; font-size: 8.5pt; margin-bottom: 14px; }
    .sigs { display: flex; justify-content: space-between; margin-top: 28px; font-size: 8.5pt; color: #475569; }
    .sig-box { width: 38%; border-top: 1px solid #64748b; padding-top: 4px; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escHtml(propName)}</h1>
    ${propSub ? `<div class="sub">${escHtml(propSub)}</div>` : ''}
    ${propContact ? `<div class="sub">${escHtml(propContact)}</div>` : ''}
    <div style="font-weight:700;font-size:11pt;margin-top:6px;">DAILY MANAGER'S NIGHT AUDIT CLOSING REPORT</div>
  </div>

  <div class="meta-bar">
    <div><strong>Business Date:</strong> ${escHtml(displayDate)}</div>
    <div><strong>Next Business Date:</strong> ${escHtml(newDate)}</div>
    <div><strong>Closed By:</strong> ${escHtml(performedBy)}</div>
    <div><strong>Closed At:</strong> ${escHtml(completedTime)}</div>
  </div>

  <div class="kpi-grid">
    <div class="kpi-card">
      <div class="kpi-label">Occupancy %</div>
      <div class="kpi-val">${kpis.occupancyPercent}%</div>
      <div class="kpi-sub">${kpis.occupiedRooms} / ${kpis.sellableRooms} Rooms</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">ADR (Avg Daily Rate)</div>
      <div class="kpi-val">${formatCurrency(kpis.adr)}</div>
      <div class="kpi-sub">Per Occupied Room</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">RevPAR</div>
      <div class="kpi-val">${formatCurrency(kpis.revpar)}</div>
      <div class="kpi-sub">Per Available Room</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Total Room Revenue</div>
      <div class="kpi-val">${formatCurrency(kpis.totalRoomRevenue)}</div>
      <div class="kpi-sub">Excl. GST</div>
    </div>
  </div>

  <div class="inv-strip">
    <div class="kpi-card"><div class="kpi-label">Total Rooms</div><div class="kpi-val" style="font-size:11pt;">${kpis.totalRooms}</div></div>
    <div class="kpi-card"><div class="kpi-label">Occupied</div><div class="kpi-val" style="font-size:11pt;">${kpis.occupiedRooms}</div></div>
    <div class="kpi-card"><div class="kpi-label">Vacant</div><div class="kpi-val" style="font-size:11pt;">${kpis.vacantRooms}</div></div>
    <div class="kpi-card"><div class="kpi-label">Blocked / OOO</div><div class="kpi-val" style="font-size:11pt;">${kpis.blockedRooms}</div></div>
    <div class="kpi-card"><div class="kpi-label">Departed</div><div class="kpi-val" style="font-size:11pt;">${checkedOutList.length}</div></div>
  </div>

  <div class="two-col">
    <div>
      <h3>Departmental Revenue</h3>
      <table>
        <thead><tr><th>Department</th><th class="num">Amount (INR)</th></tr></thead>
        <tbody>
          ${Object.values(outletRevenues)
            .map((o) => `<tr><td>${escHtml(o?.name)}</td><td class="num">${formatCurrency(o?.amount || 0)}</td></tr>`)
            .join('')}
          <tr class="total-row"><td>Total Departmental Revenue</td><td class="num">${formatCurrency(totalDepartmentRevenue)}</td></tr>
        </tbody>
      </table>
    </div>
    <div>
      <h3>Shift Collections (Tender)</h3>
      <table>
        <thead><tr><th>Payment Mode</th><th class="num">Collected (INR)</th></tr></thead>
        <tbody>
          ${Object.values(collections)
            .map((c) => `<tr><td>${escHtml(c?.name)}</td><td class="num">${formatCurrency(c?.amount || 0)}</td></tr>`)
            .join('')}
          <tr class="total-row"><td>Total Shift Collections</td><td class="num">${formatCurrency(totalCollectionsSum)}</td></tr>
        </tbody>
      </table>
    </div>
  </div>

  <h3>Room Movement & Pax Summary</h3>
  <table>
    <thead><tr><th>Status</th><th class="ctr">Rooms</th><th class="ctr">Adults</th><th class="ctr">Children</th></tr></thead>
    <tbody>
      ${paxStatus
        .map((p) => `<tr><td><strong>${escHtml(p.status)}</strong></td><td class="ctr">${p.rooms}</td><td class="ctr">${p.adult}</td><td class="ctr">${p.child}</td></tr>`)
        .join('')}
    </tbody>
  </table>

  <h3>Room Charges & GST Register (${rawRoomCharges.length})</h3>
  <table>
    <thead>
      <tr>
        <th>Room</th><th>Folio</th><th>Guest</th>
        <th class="num">Rack Rate</th><th class="num">Offered</th>
        <th class="num">CGST</th><th class="num">SGST</th><th class="num">Total Rent</th>
      </tr>
    </thead>
    <tbody>${roomChargesRowsHtml}</tbody>
  </table>

  <h3>Checked Out Guests (${checkedOutList.length})</h3>
  <table>
    <thead>
      <tr>
        <th>Room</th><th>Folio</th><th>Guest</th><th>Stay Dates</th>
        <th class="num">Room Charges</th><th class="num">Tax</th><th class="num">Payment</th>
      </tr>
    </thead>
    <tbody>${checkedOutRowsHtml}</tbody>
  </table>

  ${auditRecord.managerNotes ? `<div class="notes"><strong>Manager's Audit Notes:</strong> ${escHtml(auditRecord.managerNotes)}</div>` : ''}

  <div class="sigs">
    <div class="sig-box">Night Auditor (${escHtml(performedBy)})</div>
    <div class="sig-box">General Manager / Owner Approval</div>
  </div>
</body>
</html>`;

    const htmlThermal = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Night Audit Receipt - ${escHtml(displayDate)}</title>
  <style>
    @page { size: 80mm auto; margin: 3mm; }
    * { box-sizing: border-box; }
    body { width: 74mm; margin: 0 auto; font-family: 'Courier New', Courier, monospace; font-size: 9pt; line-height: 1.35; color: #000; }
    .ctr { text-align: center; }
    .bold { font-weight: 700; }
    .dash { border-top: 1px dashed #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; gap: 6px; }
    .sec { font-weight: 700; text-transform: uppercase; margin: 4px 0 2px; font-size: 8.5pt; }
    .small { font-size: 8pt; }
  </style>
</head>
<body>
  <div class="ctr bold" style="font-size:11pt;">${escHtml(propName)}</div>
  ${propSub ? `<div class="ctr small">${escHtml(propSub)}</div>` : ''}
  <div class="ctr bold" style="margin-top:4px;">NIGHT AUDIT CLOSING</div>
  <div class="dash"></div>
  <div class="small">
    <div class="row"><span>Business Date:</span><span class="bold">${escHtml(displayDate)}</span></div>
    <div class="row"><span>Next Day:</span><span>${escHtml(newDate)}</span></div>
    <div class="row"><span>Closed By:</span><span>${escHtml(performedBy)}</span></div>
    <div class="row"><span>Time:</span><span>${escHtml(completedTime)}</span></div>
  </div>
  <div class="dash"></div>
  <div class="sec">Inventory & KPIs</div>
  <div class="small">
    <div class="row"><span>Total / Occupied:</span><span>${kpis.totalRooms} / ${kpis.occupiedRooms}</span></div>
    <div class="row"><span>Vacant / Blocked:</span><span>${kpis.vacantRooms} / ${kpis.blockedRooms}</span></div>
    <div class="row"><span>Occupancy:</span><span class="bold">${kpis.occupancyPercent}%</span></div>
    <div class="row"><span>ADR:</span><span>${formatCurrency(kpis.adr)}</span></div>
    <div class="row"><span>RevPAR:</span><span>${formatCurrency(kpis.revpar)}</span></div>
    <div class="row"><span>Room Revenue:</span><span class="bold">${formatCurrency(kpis.totalRoomRevenue)}</span></div>
  </div>
  <div class="dash"></div>
  <div class="sec">Departmental Revenue</div>
  <div class="small">
    ${Object.values(outletRevenues)
      .map((o) => `<div class="row"><span>${escHtml(o?.name)}</span><span>${formatCurrency(o?.amount || 0)}</span></div>`)
      .join('')}
    <div class="dash"></div>
    <div class="row bold"><span>TOTAL REVENUE</span><span>${formatCurrency(totalDepartmentRevenue)}</span></div>
  </div>
  <div class="dash"></div>
  <div class="sec">Shift Collections</div>
  <div class="small">
    ${Object.values(collections)
      .map((c) => `<div class="row"><span>${escHtml(c?.name)}</span><span>${formatCurrency(c?.amount || 0)}</span></div>`)
      .join('')}
    <div class="dash"></div>
    <div class="row bold"><span>TOTAL COLLECTED</span><span>${formatCurrency(totalCollectionsSum)}</span></div>
  </div>
  <div class="dash"></div>
  <div class="sec">Room Charges (${rawRoomCharges.length})</div>
  <div class="small">
    ${
      rawRoomCharges.length === 0
        ? '<div class="ctr">No room charges recorded</div>'
        : rawRoomCharges
            .map(
              (rc) => `
          <div style="margin-bottom:4px;">
            <div class="row bold"><span>${escHtml(rc.room)} (${escHtml(rc.folio)})</span><span>${formatCurrency(rc.totalRent)}</span></div>
            <div class="row"><span>${escHtml(rc.guest)}</span><span>GST: ${formatCurrency((Number(rc.cgst) || 0) + (Number(rc.sgst) || 0))}</span></div>
          </div>`
            )
            .join('') +
          `<div class="dash"></div><div class="row bold"><span>ROOM + GST TOTAL</span><span>${formatCurrency(totalRentSum)}</span></div>`
    }
  </div>
  ${
    checkedOutList.length > 0
      ? `<div class="dash"></div>
         <div class="sec">Checked Out (${checkedOutList.length})</div>
         <div class="small">
           ${checkedOutList
             .map((co) => `<div class="row"><span>${escHtml(co.room)} ${escHtml(co.guest)}</span><span>${formatCurrency(co.payment)}</span></div>`)
             .join('')}
         </div>`
      : ''
  }
  <div class="dash"></div>
  <div class="ctr small">*** END OF NIGHT AUDIT ***</div>
</body>
</html>`;

    const printHtml = isThermal ? htmlThermal : htmlA4;
    const win = window.open('', '_blank', isThermal ? 'width=380,height=700' : 'width=960,height=800');
    if (win) {
      win.document.open();
      win.document.write(printHtml);
      win.document.close();
      win.focus();
      setTimeout(() => {
        win.print();
      }, 250);
    } else {
      window.print();
    }
  };

  return (
    <div className="na-modal-overlay" onClick={onClose}>
      <div
        className={`na-modal-box ${printFormat === 'thermal' ? 'thermal-80mm' : ''}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {/* Printable Letterhead (visible in @media print) */}
        <div className="na-print-header" style={{ display: 'none' }}>
          <h2 style={{ margin: '0 0 4px', fontSize: '18pt' }}>{property.name || 'HOTEL NIVASA'}</h2>
          <p style={{ margin: '0 0 6px', fontSize: '10pt', color: '#555' }}>
            Daily Manager's Night Audit Closing Report • Business Date: {displayDate}
          </p>
          <div style={{ fontSize: '9pt', color: '#666' }}>
            Generated By: {performedBy} • Advanced Date to: {newDate}
          </div>
        </div>

        {/* Modal Header */}
        <div className="na-modal-header no-print">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: '8px',
                background: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Receipt size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>
                Night Audit Record — {displayDate}
              </h3>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                Closed by <strong>{performedBy}</strong> on {completedTime} • Next Day: <strong>{newDate}</strong>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              type="button"
              className="na-btn-action primary"
              onClick={handleExportCSV}
              title="Download Room Charges & GST Register as CSV"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              className="na-btn-action primary"
              onClick={() => handlePrint('a4')}
              title="Print A4 Manager's Daily Report"
            >
              <Printer size={14} />
              <span>Print A4</span>
            </button>

            <button
              type="button"
              className="na-btn-action"
              style={{ background: '#f8fafc', color: '#334155', border: '1px solid #cbd5e1' }}
              onClick={() => handlePrint('thermal')}
              title="Print 80mm Thermal Receipt"
            >
              <Printer size={14} />
              <span>80mm Thermal</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                color: '#64748b',
                padding: '4px',
                marginLeft: '4px'
              }}
              aria-label="Close"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Tab Strip */}
        <div className="na-modal-tabs no-print">
          <button
            type="button"
            className={`na-modal-tab-btn ${activeTab === 'summary' ? 'active' : ''}`}
            onClick={() => setActiveTab('summary')}
          >
            Summary & KPIs
          </button>
          <button
            type="button"
            className={`na-modal-tab-btn ${activeTab === 'charges' ? 'active' : ''}`}
            onClick={() => setActiveTab('charges')}
          >
            Room Charges ({rawRoomCharges.length})
          </button>
          <button
            type="button"
            className={`na-modal-tab-btn ${activeTab === 'checkedOut' ? 'active' : ''}`}
            onClick={() => setActiveTab('checkedOut')}
          >
            Checked Out ({checkedOutList.length})
          </button>
          <button
            type="button"
            className={`na-modal-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            Inventory & Shift
          </button>
        </div>

        {/* Modal Body */}
        <div className="na-modal-body">
          {/* TAB 1: SUMMARY & KPIS */}
          {activeTab === 'summary' && (
            <div>
              {/* Top KPI Cards */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                  gap: '0.85rem',
                  marginBottom: '1.5rem'
                }}
              >
                <div className="na-kpi-box">
                  <div className="na-kpi-label">Occupancy %</div>
                  <div className="na-kpi-val" style={{ color: '#2563eb' }}>
                    {kpis.occupancyPercent}%
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    {kpis.occupiedRooms} / {kpis.sellableRooms} Rooms
                  </div>
                </div>

                <div className="na-kpi-box">
                  <div className="na-kpi-label">ADR (Avg Daily Rate)</div>
                  <div className="na-kpi-val">{formatCurrency(kpis.adr)}</div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Excl. GST</div>
                </div>

                <div className="na-kpi-box">
                  <div className="na-kpi-label">RevPAR</div>
                  <div className="na-kpi-val">{formatCurrency(kpis.revpar)}</div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Per Sellable Room</div>
                </div>

                <div className="na-kpi-box">
                  <div className="na-kpi-label">Room Tariff Posted</div>
                  <div className="na-kpi-val" style={{ color: '#16a34a' }}>
                    {formatCurrency(totalTariff)}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{rawRoomCharges.length} Folios</div>
                </div>

                <div className="na-kpi-box">
                  <div className="na-kpi-label">Total GST Collected</div>
                  <div className="na-kpi-val">{formatCurrency(totalCGST + totalSGST)}</div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    CGST {formatCurrency(totalCGST)} • SGST {formatCurrency(totalSGST)}
                  </div>
                </div>
              </div>

              {/* Departmental & Collections Summary */}
              <div className="na-recon-grid">
                <div className="na-recon-card">
                  <div className="na-recon-card-title">
                    <span>Revenue by Department</span>
                    <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 500 }}>Daily Ledger</span>
                  </div>
                  <div className="na-recon-list">
                    {Object.values(outletRevenues).map((out, idx) => (
                      <div key={idx} className="na-recon-row">
                        <span>{out.name}</span>
                        <strong>{formatCurrency(out.amount)}</strong>
                      </div>
                    ))}
                    <div className="na-recon-total-bar">
                      <span>Total Revenue</span>
                      <strong style={{ color: '#16a34a' }}>{formatCurrency(totalDepartmentRevenue || totalRentSum)}</strong>
                    </div>
                  </div>
                </div>

                <div className="na-recon-card">
                  <div className="na-recon-card-title">
                    <span>Collections by Mode</span>
                    <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 500 }}>Reconciled</span>
                  </div>
                  <div className="na-recon-list">
                    {Object.values(collections).map((col, idx) => (
                      <div key={idx} className="na-recon-row">
                        <span>{col.name}</span>
                        <strong>{formatCurrency(col.amount)}</strong>
                      </div>
                    ))}
                    <div className="na-recon-total-bar">
                      <span>Total Collected</span>
                      <strong style={{ color: '#2563eb' }}>{formatCurrency(totalCollectionsSum)}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Pax Movement Summary */}
              <div style={{ marginTop: '1.25rem' }}>
                <h4 style={{ fontSize: '0.92rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#1e293b' }}>
                  Guest / Pax Movement
                </h4>
                <div className="na-table-wrap">
                  <table className="na-table">
                    <thead>
                      <tr>
                        <th>Status</th>
                        <th style={{ textAlign: 'center' }}>Rooms</th>
                        <th style={{ textAlign: 'center' }}>Adults</th>
                        <th style={{ textAlign: 'center' }}>Children</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paxStatus.map((p, idx) => (
                        <tr key={idx}>
                          <td style={{ fontWeight: 600 }}>{p.status}</td>
                          <td style={{ textAlign: 'center' }}>{p.rooms}</td>
                          <td style={{ textAlign: 'center' }}>{p.adult}</td>
                          <td style={{ textAlign: 'center' }}>{p.child}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ROOM CHARGES & GST REGISTER */}
          {activeTab === 'charges' && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }} className="no-print">
                <div style={{ position: 'relative', width: 300 }}>
                  <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: '#94a3b8' }} />
                  <input
                    type="text"
                    placeholder="Search by room, guest, folio..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '6px 10px 6px 32px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.85rem'
                    }}
                  />
                </div>
                <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                  Showing <strong>{filteredRoomCharges.length}</strong> of {rawRoomCharges.length} entries
                </div>
              </div>

              <div className="na-table-wrap">
                <table className="na-table">
                  <thead>
                    <tr>
                      <th>Room</th>
                      <th>Folio</th>
                      <th>Guest</th>
                      <th style={{ textAlign: 'right' }}>Rack Rate</th>
                      <th style={{ textAlign: 'right' }}>Offered Tariff</th>
                      <th style={{ textAlign: 'right' }}>CGST</th>
                      <th style={{ textAlign: 'right' }}>SGST</th>
                      <th style={{ textAlign: 'right' }}>Total Rent</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRoomCharges.length === 0 ? (
                      <tr>
                        <td colSpan={8}>
                          <div className="na-empty-state">
                            <div className="na-empty-icon">
                              <Receipt size={20} />
                            </div>
                            <p style={{ margin: 0, fontWeight: 600 }}>No stayover room charges recorded</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredRoomCharges.map((rc, idx) => (
                        <tr key={idx}>
                          <td style={{ fontWeight: 600 }}>{rc.room}</td>
                          <td>
                            <span style={{ fontFamily: 'monospace', fontSize: '0.78rem', color: '#2563eb' }}>
                              {rc.folio}
                            </span>
                          </td>
                          <td>{rc.guest}</td>
                          <td style={{ textAlign: 'right', color: '#64748b' }}>
                            {formatCurrency(rc.nrmlTariff)}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>
                            {formatCurrency(rc.ofrdTariff)}
                          </td>
                          <td style={{ textAlign: 'right', color: '#d97706' }}>
                            {formatCurrency(rc.cgst)}
                          </td>
                          <td style={{ textAlign: 'right', color: '#d97706' }}>
                            {formatCurrency(rc.sgst)}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: '#16a34a' }}>
                            {formatCurrency(rc.totalRent)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {filteredRoomCharges.length > 0 && (
                    <tfoot>
                      <tr style={{ background: '#f8fafc', fontWeight: 700, borderTop: '2px solid #cbd5e1' }}>
                        <td colSpan={4}>Total ({filteredRoomCharges.length} Folios)</td>
                        <td style={{ textAlign: 'right' }}>{formatCurrency(totalTariff)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706' }}>{formatCurrency(totalCGST)}</td>
                        <td style={{ textAlign: 'right', color: '#d97706' }}>{formatCurrency(totalSGST)}</td>
                        <td style={{ textAlign: 'right', color: '#16a34a' }}>{formatCurrency(totalRentSum)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: CHECKED OUT LIST */}
          {activeTab === 'checkedOut' && (
            <div>
              <div className="na-table-wrap">
                <table className="na-table">
                  <thead>
                    <tr>
                      <th>Room</th>
                      <th>Folio</th>
                      <th>Guest</th>
                      <th>Stay Dates</th>
                      <th style={{ textAlign: 'center' }}>Nights</th>
                      <th style={{ textAlign: 'right' }}>Room Charges</th>
                      <th style={{ textAlign: 'right' }}>Tax</th>
                      <th style={{ textAlign: 'right' }}>Payment</th>
                      <th style={{ textAlign: 'right' }}>Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checkedOutList.length === 0 ? (
                      <tr>
                        <td colSpan={9}>
                          <div className="na-empty-state">
                            <div className="na-empty-icon">
                              <User size={20} />
                            </div>
                            <p style={{ margin: 0, fontWeight: 600 }}>No departures occurred on this business date</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      checkedOutList.map((co, idx) => (
                        <tr key={idx}>
                          <td style={{ fontWeight: 600 }}>{co.room}</td>
                          <td style={{ fontFamily: 'monospace', color: '#2563eb' }}>{co.folio}</td>
                          <td>{co.guest}</td>
                          <td style={{ fontSize: '0.8rem', color: '#64748b' }}>
                            {co.arrival} → {co.departure}
                          </td>
                          <td style={{ textAlign: 'center' }}>{co.nights}</td>
                          <td style={{ textAlign: 'right' }}>{formatCurrency(co.roomCharges)}</td>
                          <td style={{ textAlign: 'right' }}>{formatCurrency(co.tax)}</td>
                          <td style={{ textAlign: 'right', color: '#16a34a' }}>{formatCurrency(co.payment)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: co.balance > 0 ? '#dc2626' : '#16a34a' }}>
                            {formatCurrency(co.balance)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: INVENTORY & SHIFT OVERVIEW */}
          {activeTab === 'overview' && (
            <div>
              <h4 style={{ fontSize: '0.92rem', fontWeight: 700, margin: '0 0 0.75rem 0', color: '#1e293b' }}>
                Physical Room Inventory Breakdown
              </h4>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                  gap: '0.85rem',
                  marginBottom: '1.5rem'
                }}
              >
                <div className="na-kpi-box">
                  <div className="na-kpi-label">Total Rooms</div>
                  <div className="na-kpi-val">{kpis.totalRooms}</div>
                </div>
                <div className="na-kpi-box">
                  <div className="na-kpi-label">Occupied</div>
                  <div className="na-kpi-val" style={{ color: '#2563eb' }}>
                    {kpis.occupiedRooms}
                  </div>
                </div>
                <div className="na-kpi-box">
                  <div className="na-kpi-label">Vacant</div>
                  <div className="na-kpi-val" style={{ color: '#16a34a' }}>
                    {kpis.vacantRooms}
                  </div>
                </div>
                <div className="na-kpi-box">
                  <div className="na-kpi-label">Blocked / OOO</div>
                  <div className="na-kpi-val" style={{ color: '#ea580c' }}>
                    {kpis.blockedRooms}
                  </div>
                </div>
                <div className="na-kpi-box">
                  <div className="na-kpi-label">Departed Today</div>
                  <div className="na-kpi-val">{checkedOutList.length}</div>
                </div>
              </div>

              {auditRecord.managerNotes && (
                <div style={{ marginTop: '1.5rem' }}>
                  <h4 style={{ fontSize: '0.92rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#1e293b' }}>
                    Manager's Audit Notes
                  </h4>
                  <div
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '1rem',
                      fontSize: '0.86rem',
                      lineHeight: 1.5,
                      color: '#334155'
                    }}
                  >
                    {auditRecord.managerNotes}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
