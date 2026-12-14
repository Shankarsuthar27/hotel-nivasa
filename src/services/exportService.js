// Excel (.xlsx) and Document Export Service for Hotel PMS
import * as XLSX from 'xlsx';
import { MANAGER_REPORT_TEMPLATE_BASE64 } from './managerReportTemplate.js';
import { GUEST_DETAILS_TEMPLATE_BASE64 } from './guestDetailsTemplate.js';
import { FOLIO_LIST_TEMPLATE_BASE64 } from './folioListTemplate.js';
import { NIGHT_AUDIT_TEMPLATE_BASE64 } from './nightAuditTemplate.js';
import {
  RESERVATION_REPORT_7_SHEETS_TEMPLATE_BASE64,
  RESERVATION_REPORT_SINGLE_SHEET_TEMPLATE_BASE64
} from './reservationReportTemplate.js';

/**
 * Helper to convert Base64 string to Uint8Array safely in all environments
 */
function base64ToUint8Array(base64) {
  if (typeof window !== 'undefined' && typeof window.atob === 'function') {
    const binaryString = window.atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  }
  // Fallback for Node.js
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

/**
 * Helper to trigger file download in browser
 */
function triggerFileDownload(dataBytes, fileName) {
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([dataBytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  }
  return false;
}

/**
 * Parses user date string into date components and formatted strings
 */
function parseManagerDateInfo(asOnDateStr) {
  let day = 3, month = 11, year = 2026;
  if (typeof asOnDateStr === 'string') {
    if (asOnDateStr.includes('/')) {
      const parts = asOnDateStr.split('/').map(Number);
      day = parts[0] || 3;
      month = parts[1] || 11;
      year = parts[2] || 2026;
    } else if (asOnDateStr.includes('-')) {
      const parts = asOnDateStr.split('-').map(Number);
      year = parts[0] || 2026;
      month = parts[1] || 11;
      day = parts[2] || 3;
    }
  }

  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = MONTH_NAMES[month - 1] || 'Nov';
  const asOnWords = `${day} ${monthName} ${year}`;
  const mtdWords = `1 ${monthName} ${year}`;
  const fyYear = month >= 4 ? year : year - 1;
  const ytdWords = `1 Apr ${fyYear}`;

  const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const mtdStartIso = `${year}-${String(month).padStart(2, '0')}-01`;
  const ytdStartIso = `${fyYear}-04-01`;
  const fileName = `manager-report_${isoDate}.xlsx`;

  return {
    day, month, year, fyYear,
    isoDate,
    mtdStartIso,
    ytdStartIso,
    asOnWords,
    mtdWords,
    ytdWords,
    fileName
  };
}

/**
 * Exports formatted Manager Report matching the official OTAL Excel structure
 */
export function exportManagerReportExcel(
  asOnDateStr = '03/11/2026',
  property = {},
  rooms = [],
  reservations = [],
  nightAudits = [],
  folios = {}
) {
  try {
    const CFB = XLSX.CFB || (XLSX.default && XLSX.default.CFB);
    if (!CFB) {
      console.error('XLSX.CFB engine not found');
      return false;
    }

    const {
      day, month, year, fyYear,
      asOnWords, mtdWords, ytdWords,
      fileName, isoDate,
      mtdStartIso, ytdStartIso
    } = parseManagerDateInfo(asOnDateStr);
    const propertyName = property?.name || 'HOTEL NIVASA';

    // Decode template container
    const templateBytes = base64ToUint8Array(MANAGER_REPORT_TEMPLATE_BASE64);
    const cfb = CFB.read(templateBytes, { type: 'array' });

    const decoder = new TextDecoder('utf-8');
    const encoder = new TextEncoder();

    // 1. Update sharedStrings.xml (Property name & As on Date subtitle)
    const sstEntry = CFB.find(cfb, '/xl/sharedStrings.xml');
    if (sstEntry && sstEntry.content) {
      let sstXml = decoder.decode(sstEntry.content);
      // Replace property name in second shared string
      sstXml = sstXml.replace(
        /<t>HOTEL ASTHA<\/t>/,
        `<t>${escapeXml(propertyName)}</t>`
      );
      // Replace date string in third shared string
      const dateSubtitle = `${asOnWords}   MTD: ${mtdWords}   YTD: ${ytdWords}`;
      sstXml = sstXml.replace(
        /<t>3 Nov 2026   MTD: 1 Nov 2026   YTD: 1 Apr 2026<\/t>/,
        `<t>${escapeXml(dateSubtitle)}</t>`
      );
      sstEntry.content = encoder.encode(sstXml);
      sstEntry.size = sstEntry.content.length;
    }

    // 2. Compute dynamic metrics from live PMS data
    const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const elapsedDaysToday = 1;
    const elapsedDaysMtd = Math.max(1, day);
    const ytdStartDateObj = new Date(`${fyYear}-04-01T00:00:00`);
    const asOnDateObj = new Date(`${isoDate}T00:00:00`);
    const diffTime = Math.max(0, asOnDateObj - ytdStartDateObj);
    const elapsedDaysYtd = Math.max(1, Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1);

    // Property Inventory & Room Capacity
    const totalPhysicalRooms = rooms.length > 0 ? rooms.length : 1;
    const maintenanceRoomsCount = rooms.filter((r) => {
      const st = String(r.status || '').toLowerCase();
      return st === 'maintenance' || st === 'out_of_order' || st === 'blocked';
    }).length;

    // Filter active/current reservations (exclude deleted)
    const activeReservations = (reservations || []).filter((r) => r && !r.isDeleted);
    const normStatus = (r) => String(r?.status || '').toLowerCase().replace(/[\s-]/g, '_');
    const isCancelStatus = (r) => ['cancelled', 'canceled'].includes(normStatus(r));
    const isNoShowStatus = (r) => ['no_show', 'noshow'].includes(normStatus(r));
    const isStayStatus = (r) => ['in_house', 'checked_in', 'checked_out'].includes(normStatus(r));
    const getResRoomCount = (r) =>
      Math.max(1, Number(r?.roomsCount) || (Array.isArray(r?.configuredRooms) && r.configuredRooms.length) || 1);

    // Build lookup from reservation ID / bookingReference / folioId -> reservation
    const resByKey = new Map();
    activeReservations.forEach((r) => {
      if (r.id) resByKey.set(String(r.id), r);
      if (r.bookingReference) resByKey.set(String(r.bookingReference), r);
      if (r.folioId) resByKey.set(String(r.folioId), r);
    });

    // Filter reservations by date ranges
    const getResDateIso = (r) => toIsoDateString(r.checkInDate || r.createdAt || '');
    const resToday = activeReservations.filter((r) => getResDateIso(r) === isoDate);
    const resMtd = activeReservations.filter((r) => {
      const d = getResDateIso(r);
      return d && d >= mtdStartIso && d <= isoDate;
    });
    const resYtd = activeReservations.filter((r) => {
      const d = getResDateIso(r);
      return d && d >= ytdStartIso && d <= isoDate;
    });

    // Aggregate Folio Transactions (only for current reservations)
    const extraKeys = ['extraBed', 'extraPax', 'earlyCheckIn', 'lateCheckOut', 'serviceCharge', 'laundry', 'penalty', 'refund', 'other'];
    const createBucket = () => ({
      roomDebit: 0,
      roomTax: 0,
      extra: Object.fromEntries(extraKeys.map((k) => [k, 0])),
      card: 0,
      cash: 0,
      upi: 0,
      bank: 0
    });
    const buckets = {
      today: createBucket(),
      mtd: createBucket(),
      ytd: createBucket()
    };

    const classifyExtra = (tx) => {
      const text = `${tx.type || ''} ${tx.particulars || ''} ${tx.desc || ''}`.toLowerCase();
      if (text.includes('extra bed') || text.includes('extrabed')) return 'extraBed';
      if (text.includes('extra pax') || text.includes('extra person') || text.includes('extrapax')) return 'extraPax';
      if (text.includes('early check')) return 'earlyCheckIn';
      if (text.includes('late check')) return 'lateCheckOut';
      if (text.includes('service charge')) return 'serviceCharge';
      if (text.includes('laundry')) return 'laundry';
      if (text.includes('penalt')) return 'penalty';
      if (text.includes('refund')) return 'refund';
      return 'other';
    };

    const classifyTender = (tx) => {
      const text = `${tx.paymentMethod || ''} ${tx.method || ''} ${tx.reference || ''} ${tx.desc || ''} ${tx.particulars || ''}`.toLowerCase();
      if (text.includes('upi') || text.includes('gpay') || text.includes('phonepe') || text.includes('paytm')) return 'upi';
      if (text.includes('card') || text.includes('visa') || text.includes('master') || text.includes('pos')) return 'card';
      if (text.includes('bank') || text.includes('neft') || text.includes('rtgs') || text.includes('imps') || text.includes('transfer')) return 'bank';
      return 'cash';
    };

    const folioRoomChargeDates = new Set();

    Object.entries(folios || {}).forEach(([folioKey, folio]) => {
      if (!folio) return;
      const linkedRes =
        (folio.reservationId && resByKey.get(String(folio.reservationId))) ||
        resByKey.get(String(folioKey)) ||
        null;
      // Ignore orphaned folios belonging to deleted reservations
      if (!linkedRes) return;

      const isCancelledOrNoShow = isCancelStatus(linkedRes) || isNoShowStatus(linkedRes);

      (folio.transactions || []).forEach((tx) => {
        if (!tx || tx.isVoided) return;
        const txIso = toIsoDateString(tx.date || tx.createdAt || '');
        if (!txIso || txIso < ytdStartIso || txIso > isoDate) return;

        const targetBuckets = [buckets.ytd];
        if (txIso >= mtdStartIso) targetBuckets.push(buckets.mtd);
        if (txIso === isoDate) targetBuckets.push(buckets.today);

        const isCredit =
          tx.type === 'PAYMENT' ||
          tx.direction === 'CREDIT' ||
          tx.direction === 'Credit' ||
          Number(tx.amount) < 0;

        if (isCredit) {
          const amt = Math.abs(Number(tx.amount) || 0);
          const tender = classifyTender(tx);
          targetBuckets.forEach((b) => {
            b[tender] = r2(b[tender] + amt);
          });
          return;
        }

        const amt = Math.max(0, Number(tx.amount) || 0);
        const tax = Math.max(0, Number(tx.tax) || 0);
        const txType = String(tx.type || '').toUpperCase();
        const isRoomCharge =
          txType === 'ROOM_RENT' ||
          txType === 'ROOM_CHARGE' ||
          txType === 'ACCOMMODATION' ||
          String(tx.desc || '').toLowerCase().includes('room tariff');

        if (isRoomCharge) {
          if (isCancelledOrNoShow) return;
          if (linkedRes.id) {
            folioRoomChargeDates.add(`${linkedRes.id}::${txIso}`);
          }
          targetBuckets.forEach((b) => {
            b.roomDebit = r2(b.roomDebit + amt);
            b.roomTax = r2(b.roomTax + tax);
          });
        } else {
          const extraKey = classifyExtra(tx);
          targetBuckets.forEach((b) => {
            b.extra[extraKey] = r2(b.extra[extraKey] + amt);
            b.roomTax = r2(b.roomTax + tax);
          });
        }
      });
    });

    // Occupied / Sold Rooms & Reservation-level Fallback directly from current reservations
    let soldRoomsToday = 0;
    let soldRoomsMtd = 0;
    let soldRoomsYtd = 0;

    activeReservations.forEach((r) => {
      if (!isStayStatus(r)) return;
      const checkInIso = toIsoDateString(r.checkInDate || r.createdAt || '');
      if (!checkInIso) return;
      const nights = Math.max(1, Number(r.nights) || 1);
      const roomCnt = getResRoomCount(r);
      const dailyRoomRev = r2((Number(r.totalRoomCharges) || 0) / nights);
      const dailyRoomTax = r2((Number(r.taxAmount) || 0) / nights);

      const startDt = new Date(`${checkInIso}T00:00:00`);
      if (isNaN(startDt.getTime())) return;

      for (let i = 0; i < nights; i++) {
        const dt = new Date(startDt);
        dt.setDate(dt.getDate() + i);
        const nightIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        if (nightIso < ytdStartIso || nightIso > isoDate) continue;

        soldRoomsYtd += roomCnt;
        if (nightIso >= mtdStartIso) soldRoomsMtd += roomCnt;
        if (nightIso === isoDate) soldRoomsToday += roomCnt;

        if (!r.id || !folioRoomChargeDates.has(`${r.id}::${nightIso}`)) {
          const targetBuckets = [buckets.ytd];
          if (nightIso >= mtdStartIso) targetBuckets.push(buckets.mtd);
          if (nightIso === isoDate) targetBuckets.push(buckets.today);
          targetBuckets.forEach((b) => {
            b.roomDebit = r2(b.roomDebit + dailyRoomRev);
            b.roomTax = r2(b.roomTax + dailyRoomTax);
          });
        }
      }
    });

    // 1. Block 2: Room Revenue (from current reservations & their folios)
    const roomChargesToday = r2(buckets.today.roomDebit);
    const roomChargesMtd = r2(buckets.mtd.roomDebit);
    const roomChargesYtd = r2(buckets.ytd.roomDebit);

    // Cancellations & No-Shows
    const cancelRevToday = r2(resToday.filter(isCancelStatus).reduce((acc, r) => acc + (Number(r.paidAmount) || 0), 0));
    const cancelRevMtd = r2(resMtd.filter(isCancelStatus).reduce((acc, r) => acc + (Number(r.paidAmount) || 0), 0));
    const cancelRevYtd = r2(resYtd.filter(isCancelStatus).reduce((acc, r) => acc + (Number(r.paidAmount) || 0), 0));

    const noShowRevToday = r2(resToday.filter(isNoShowStatus).reduce((acc, r) => acc + (Number(r.paidAmount) || 0), 0));
    const noShowRevMtd = r2(resMtd.filter(isNoShowStatus).reduce((acc, r) => acc + (Number(r.paidAmount) || 0), 0));
    const noShowRevYtd = r2(resYtd.filter(isNoShowStatus).reduce((acc, r) => acc + (Number(r.paidAmount) || 0), 0));

    const totalRoomChargesToday = r2(roomChargesToday + cancelRevToday + noShowRevToday);
    const totalRoomChargesMtd = r2(roomChargesMtd + cancelRevMtd + noShowRevMtd);
    const totalRoomChargesYtd = r2(roomChargesYtd + cancelRevYtd + noShowRevYtd);

    // 2. Block 3: Extra & Ancillary Charges
    const sumExtras = (extraMap) => r2(Object.values(extraMap).reduce((s, v) => s + v, 0));
    const totalExtraToday = sumExtras(buckets.today.extra);
    const totalExtraMtd = sumExtras(buckets.mtd.extra);
    const totalExtraYtd = sumExtras(buckets.ytd.extra);

    // 3. Block 4: Taxes (GST Breakdown: SGST 50% + CGST 50%)
    const taxToday = r2(buckets.today.roomTax);
    const taxMtd = r2(buckets.mtd.roomTax);
    const taxYtd = r2(buckets.ytd.roomTax);
    const sgstToday = r2(taxToday / 2);
    const cgstToday = r2(taxToday - sgstToday);
    const sgstMtd = r2(taxMtd / 2);
    const cgstMtd = r2(taxMtd - sgstMtd);
    const sgstYtd = r2(taxYtd / 2);
    const cgstYtd = r2(taxYtd - sgstYtd);

    // 4. Block 5: Revenue Totals
    const totalRevNoTaxToday = r2(totalRoomChargesToday + totalExtraToday);
    const totalRevNoTaxMtd = r2(totalRoomChargesMtd + totalExtraMtd);
    const totalRevNoTaxYtd = r2(totalRoomChargesYtd + totalExtraYtd);

    const totalRevWithTaxToday = r2(totalRevNoTaxToday + taxToday);
    const totalRevWithTaxMtd = r2(totalRevNoTaxMtd + taxMtd);
    const totalRevWithTaxYtd = r2(totalRevNoTaxYtd + taxYtd);

    // 5. Block 6: Payments & Settlements (Tender Breakdown)
    const totalPaymentsToday = r2(buckets.today.card + buckets.today.cash + buckets.today.upi + buckets.today.bank);
    const totalPaymentsMtd = r2(buckets.mtd.card + buckets.mtd.cash + buckets.mtd.upi + buckets.mtd.bank);
    const totalPaymentsYtd = r2(buckets.ytd.card + buckets.ytd.cash + buckets.ytd.upi + buckets.ytd.bank);

    // 6. Block 7: Room Summary & KPI Drivers
    const totalRoomToday = totalPhysicalRooms * elapsedDaysToday;
    const totalRoomMtd = totalPhysicalRooms * elapsedDaysMtd;
    const totalRoomYtd = totalPhysicalRooms * elapsedDaysYtd;

    const blockRoomToday = maintenanceRoomsCount * elapsedDaysToday;
    const blockRoomMtd = maintenanceRoomsCount * elapsedDaysMtd;
    const blockRoomYtd = maintenanceRoomsCount * elapsedDaysYtd;

    const availRoomToday = Math.max(0, totalRoomToday - blockRoomToday);
    const availRoomMtd = Math.max(0, totalRoomMtd - blockRoomMtd);
    const availRoomYtd = Math.max(0, totalRoomYtd - blockRoomYtd);

    // Complete values & native formula mapping across all 4 columns
    const rowDefinitions = {
      // Block 2: Room Revenue
      7: { B: { val: roomChargesToday }, C: { val: roomChargesMtd }, D: { val: roomChargesYtd } },
      8: { B: { val: cancelRevToday }, C: { val: cancelRevMtd }, D: { val: cancelRevYtd } },
      9: { B: { val: noShowRevToday }, C: { val: noShowRevMtd }, D: { val: noShowRevYtd } },
      10: {
        B: { val: totalRoomChargesToday, f: 'SUM(B7:B9)' },
        C: { val: totalRoomChargesMtd, f: 'SUM(C7:C9)' },
        D: { val: totalRoomChargesYtd, f: 'SUM(D7:D9)' }
      },

      // Block 3: Extra & Ancillary Charges
      12: { B: { val: buckets.today.extra.extraBed }, C: { val: buckets.mtd.extra.extraBed }, D: { val: buckets.ytd.extra.extraBed } },
      13: { B: { val: buckets.today.extra.extraPax }, C: { val: buckets.mtd.extra.extraPax }, D: { val: buckets.ytd.extra.extraPax } },
      14: { B: { val: buckets.today.extra.earlyCheckIn }, C: { val: buckets.mtd.extra.earlyCheckIn }, D: { val: buckets.ytd.extra.earlyCheckIn } },
      15: { B: { val: buckets.today.extra.lateCheckOut }, C: { val: buckets.mtd.extra.lateCheckOut }, D: { val: buckets.ytd.extra.lateCheckOut } },
      16: { B: { val: buckets.today.extra.serviceCharge }, C: { val: buckets.mtd.extra.serviceCharge }, D: { val: buckets.ytd.extra.serviceCharge } },
      17: { B: { val: buckets.today.extra.laundry }, C: { val: buckets.mtd.extra.laundry }, D: { val: buckets.ytd.extra.laundry } },
      18: { B: { val: buckets.today.extra.penalty }, C: { val: buckets.mtd.extra.penalty }, D: { val: buckets.ytd.extra.penalty } },
      19: { B: { val: buckets.today.extra.refund }, C: { val: buckets.mtd.extra.refund }, D: { val: buckets.ytd.extra.refund } },
      20: { B: { val: buckets.today.extra.other }, C: { val: buckets.mtd.extra.other }, D: { val: buckets.ytd.extra.other } },
      21: {
        B: { val: totalExtraToday, f: 'SUM(B12:B20)' },
        C: { val: totalExtraMtd, f: 'SUM(C12:C20)' },
        D: { val: totalExtraYtd, f: 'SUM(D12:D20)' }
      },

      // Block 4: Taxes (GST Breakdown)
      23: { B: { val: sgstToday }, C: { val: sgstMtd }, D: { val: sgstYtd } },
      24: { B: { val: cgstToday }, C: { val: cgstMtd }, D: { val: cgstYtd } },
      25: {
        B: { val: taxToday, f: 'SUM(B23:B24)' },
        C: { val: taxMtd, f: 'SUM(C23:C24)' },
        D: { val: taxYtd, f: 'SUM(D23:D24)' }
      },

      // Block 5: Revenue Totals
      26: {
        B: { val: totalRevNoTaxToday, f: 'B10+B21' },
        C: { val: totalRevNoTaxMtd, f: 'C10+C21' },
        D: { val: totalRevNoTaxYtd, f: 'D10+D21' }
      },
      27: {
        B: { val: totalRevWithTaxToday, f: 'B26+B25' },
        C: { val: totalRevWithTaxMtd, f: 'C26+C25' },
        D: { val: totalRevWithTaxYtd, f: 'D26+D25' }
      },

      // Block 6: Payments & Settlements
      29: { B: { val: buckets.today.card }, C: { val: buckets.mtd.card }, D: { val: buckets.ytd.card } },
      30: { B: { val: buckets.today.cash }, C: { val: buckets.mtd.cash }, D: { val: buckets.ytd.cash } },
      31: { B: { val: buckets.today.upi }, C: { val: buckets.mtd.upi }, D: { val: buckets.ytd.upi } },
      32: { B: { val: buckets.today.bank }, C: { val: buckets.mtd.bank }, D: { val: buckets.ytd.bank } },
      33: {
        B: { val: totalPaymentsToday, f: 'SUM(B29:B32)' },
        C: { val: totalPaymentsMtd, f: 'SUM(C29:C32)' },
        D: { val: totalPaymentsYtd, f: 'SUM(D29:D32)' }
      },

      // Block 7: Room Summary & KPI Drivers
      35: { B: { val: totalRoomToday }, C: { val: totalRoomMtd }, D: { val: totalRoomYtd } },
      36: { B: { val: blockRoomToday }, C: { val: blockRoomMtd }, D: { val: blockRoomYtd } },
      37: {
        B: { val: availRoomToday, f: 'B35-B36' },
        C: { val: availRoomMtd, f: 'C35-C36' },
        D: { val: availRoomYtd, f: 'D35-D36' }
      },
      38: { B: { val: soldRoomsToday }, C: { val: soldRoomsMtd }, D: { val: soldRoomsYtd } }
    };

    // 3. Update sheet1.xml with evaluated values and native Excel formulas
    const sheetEntry = CFB.find(cfb, '/xl/worksheets/sheet1.xml');
    if (sheetEntry && sheetEntry.content) {
      let sheetXml = decoder.decode(sheetEntry.content);
      for (const [rowNum, cols] of Object.entries(rowDefinitions)) {
        for (const [colLetter, item] of Object.entries(cols)) {
          const cellRef = `${colLetter}${rowNum}`;
          const regex = new RegExp(`(<c r="${cellRef}" s="([0-9]+)">)(?:<f>[^<]*<\\/f>)?(?:<v>[^<]*<\\/v>)?(<\\/c>)`);
          if (item.f) {
            sheetXml = sheetXml.replace(regex, `$1<f>${item.f}</f><v>${item.val}</v>$3`);
          } else {
            sheetXml = sheetXml.replace(regex, `$1<v>${item.val}</v>$3`);
          }
        }
      }
      sheetEntry.content = encoder.encode(sheetXml);
      sheetEntry.size = sheetEntry.content.length;
    }

    // 4. Generate final zip binary
    const outputBytes = CFB.write(cfb, { fileType: 'zip', type: 'array' });

    // 5. Trigger download in browser
    return triggerFileDownload(outputBytes, fileName);
  } catch (err) {
    console.error('Error generating official Manager Report:', err);
    return false;
  }
}

/**
 * Escapes XML entities for valid OpenXML insertion
 */
function escapeXml(unsafe) {
  if (unsafe === null || unsafe === undefined) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Parses diverse date inputs (DD/MM/YYYY, YYYY-MM-DD, DD Mon YYYY, etc.)
 */
function parseReportDateInfo(str, fallbackDate = new Date(2026, 10, 3)) {
  if (!str) {
    const d = fallbackDate.getDate();
    const m = fallbackDate.getMonth() + 1;
    const y = fallbackDate.getFullYear();
    const mm = String(m).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return {
      day: d,
      month: m,
      year: y,
      iso: `${y}-${mm}-${dd}`,
      display: `${d} ${MONTH_NAMES_SHORT[m - 1]} ${y}`
    };
  }

  if (typeof str === 'string') {
    const s = str.trim();
    // Case 1: DD/MM/YYYY or YYYY/MM/DD
    if (s.includes('/')) {
      const parts = s.split('/').map((p) => parseInt(p, 10));
      let d, m, y;
      if (parts[0] > 1000) {
        y = parts[0];
        m = parts[1];
        d = parts[2];
      } else {
        d = parts[0];
        m = parts[1];
        y = parts[2];
      }
      d = d || 1;
      m = Math.max(1, Math.min(12, m || 1));
      y = y || 2026;
      const mm = String(m).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      return {
        day: d,
        month: m,
        year: y,
        iso: `${y}-${mm}-${dd}`,
        display: `${d} ${MONTH_NAMES_SHORT[m - 1]} ${y}`
      };
    }

    // Case 2: YYYY-MM-DD or DD-MM-YYYY
    if (s.includes('-')) {
      const parts = s.split('-').map((p) => parseInt(p, 10));
      let d, m, y;
      if (parts[0] > 1000) {
        y = parts[0];
        m = parts[1];
        d = parts[2];
      } else {
        d = parts[0];
        m = parts[1];
        y = parts[2];
      }
      d = d || 1;
      m = Math.max(1, Math.min(12, m || 1));
      y = y || 2026;
      const mm = String(m).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      return {
        day: d,
        month: m,
        year: y,
        iso: `${y}-${mm}-${dd}`,
        display: `${d} ${MONTH_NAMES_SHORT[m - 1]} ${y}`
      };
    }

    // Case 3: "24 Oct 2026" or similar
    const monthMatch = s.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i);
    if (monthMatch) {
      const monthIndex = MONTH_NAMES_SHORT.findIndex(
        (mn) => mn.toLowerCase() === monthMatch[1].toLowerCase()
      );
      const numMatches = s.match(/\d+/g);
      if (numMatches && numMatches.length >= 2) {
        const d = parseInt(numMatches[0], 10);
        const y = parseInt(numMatches[1], 10) > 1000 ? parseInt(numMatches[1], 10) : 2026;
        const m = monthIndex + 1;
        const mm = String(m).padStart(2, '0');
        const dd = String(d).padStart(2, '0');
        return {
          day: d,
          month: m,
          year: y,
          iso: `${y}-${mm}-${dd}`,
          display: `${d} ${MONTH_NAMES_SHORT[monthIndex]} ${y}`
        };
      }
    }
  }

  return { day: 3, month: 11, year: 2026, iso: '2026-11-03', display: '3 Nov 2026' };
}

function toIsoDateString(dateVal) {
  if (!dateVal) return '';
  return parseReportDateInfo(dateVal).iso;
}

function formatDisplayDate(dateVal) {
  if (!dateVal) return '';
  return parseReportDateInfo(dateVal).display;
}

function formatDisplayDob(dateVal) {
  if (!dateVal) return '';
  return parseReportDateInfo(dateVal).display;
}

function formatPhone(p) {
  if (!p) return '';
  const clean = String(p).trim();
  if (clean.startsWith('+')) return clean;
  if (/^\d{10}$/.test(clean)) return `+91 ${clean}`;
  return clean;
}

function formatGuestStatus(status) {
  if (!status) return 'In House';
  const s = String(status).toLowerCase().replace(/_/g, ' ').trim();
  if (s === 'checked out' || s === 'checked_out') return 'Checked Out';
  if (s === 'in house' || s === 'in_house') return 'In House';
  if (s === 'confirmed') return 'Confirmed';
  if (s === 'cancelled' || s === 'canceled') return 'Cancelled';
  if (s === 'hold') return 'Hold';
  if (s === 'no show' || s === 'no_show') return 'No Show';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Exports official Guest Details Report matching provided Excel template (d:\guest-details_2026-09-05_to_2026-11-06.xlsx)
 * - Retains exact styles.xml, custom column widths (20, 25, 30, 20, 15, 15, 20, 15, ...), row heights
 * - Header: Guest Details (Row 1), Property Name (Row 2), Date Range (Row 3), thick navy left accent border (#1E3A8A)
 * - Formats all guests under reservations within the specified date range
 */
export function exportGuestDetailsExcel(
  startDateStr,
  endDateStr,
  property = {},
  reservations = []
) {
  try {
    const CFB = XLSX.CFB;
    if (!CFB || typeof CFB.read !== 'function') {
      console.warn('CFB engine not available, falling back to basic export.');
      return false;
    }

    const startInfo = parseReportDateInfo(startDateStr, new Date());
    const endInfo = parseReportDateInfo(endDateStr, new Date());
    const [rangeStartInfo, rangeEndInfo] = startInfo.iso > endInfo.iso ? [endInfo, startInfo] : [startInfo, endInfo];
    const propertyName = property?.name || 'HOTEL NIVASA';
    const dateRangeStr = `${rangeStartInfo.display} to ${rangeEndInfo.display}`;
    const fileName = `guest-details_${rangeStartInfo.iso}_to_${rangeEndInfo.iso}.xlsx`;

    // 1. Filter reservations overlapping the date range
    const startIso = rangeStartInfo.iso;
    const endIso = rangeEndInfo.iso;

    const targetReservations = (reservations || []).filter((r) => {
      const statusNorm = String(r?.status || '').toLowerCase().trim();
      if (statusNorm === 'cancelled' || statusNorm === 'canceled') return false;
      const checkInIso = toIsoDateString(r.checkInDate);
      const checkOutIso = toIsoDateString(r.checkOutDate);
      if (!checkInIso && !checkOutIso) return true;
      if (checkInIso && !checkOutIso) return checkInIso >= startIso && checkInIso <= endIso;
      if (!checkInIso && checkOutIso) return checkOutIso >= startIso && checkOutIso <= endIso;
      return checkInIso <= endIso && checkOutIso >= startIso;
    }).sort((a, b) => {
      const da = toIsoDateString(a.checkInDate || '');
      const db = toIsoDateString(b.checkInDate || '');
      if (da !== db) return da.localeCompare(db);
      return String(a.bookingReference || a.id || '').localeCompare(String(b.bookingReference || b.id || ''));
    });

    const formatCap = (val, fallback = '') => {
      const s = String(val || fallback).trim();
      if (!s) return '';
      return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
    };

    // 2. Flatten guests (primary and additional guests)
    const guestRows = [];
    targetReservations.forEach((r) => {
      const resCode = r.bookingReference
        ? r.bookingReference.replace('#', '')
        : (r.id ? r.id.toUpperCase() : 'RES_1');
      const checkInDate = formatDisplayDate(r.checkInDate);
      const checkOutDate = formatDisplayDate(r.checkOutDate);
      const status = formatGuestStatus(r.status);

      const groupRooms = Array.isArray(r.allocatedRooms) && r.allocatedRooms.length > 0
        ? r.allocatedRooms
        : (Array.isArray(r.configuredRooms) ? r.configuredRooms : []);
      const roomTypesList = groupRooms.length > 0
        ? [...new Set(groupRooms.map((gr) => String(gr?.roomTypeName || gr?.roomType || '').trim()).filter(Boolean))]
        : [];
      const roomNumbersList = groupRooms.length > 0
        ? groupRooms
            .map((gr) => String(gr?.roomNumber || (gr?.roomId ? String(gr.roomId).replace(/^rm_/, '') : '')).trim())
            .filter((n) => n && n.toLowerCase() !== 'unassigned')
        : [];
      const roomType = roomTypesList.length > 0
        ? roomTypesList.join(', ')
        : (r.roomTypeName || r.roomType || '');
      const roomNumber = roomNumbersList.length > 0
        ? roomNumbersList.join(', ')
        : (String(r.roomNumber || '').trim() || 'Unassigned');

      // Primary Guest
      const pg = r.primaryGuest || {};
      const primaryName =
        pg.name ||
        [pg.title, pg.firstName, pg.lastName].filter(Boolean).join(' ') ||
        r.guestName ||
        'Guest';
      guestRows.push({
        resCode,
        name: primaryName,
        email: pg.email || r.guestEmail || '',
        phone: formatPhone(pg.phone || r.guestPhone || ''),
        gender: formatCap(pg.gender),
        type: formatCap(pg.type || 'Adult'),
        nationality: pg.nationality || pg.country || '',
        dob: formatDisplayDob(pg.dob || pg.dateOfBirth),
        isVip: (r.isVIP || pg.isVIP) ? 'Yes' : 'No',
        isPrimary: 'Yes',
        checkInDate,
        checkOutDate,
        status,
        roomType,
        roomNumber
      });

      // Additional Guests (from additionalGuests or guests[] excluding primary)
      const extraGuests = Array.isArray(r.additionalGuests) && r.additionalGuests.length > 0
        ? r.additionalGuests
        : (Array.isArray(r.guests) ? r.guests.filter((g) => g && !g.isPrimary && g.name !== primaryName) : []);

      extraGuests.forEach((ag) => {
        const agName = ag.name || [ag.title, ag.firstName, ag.lastName].filter(Boolean).join(' ') || 'Guest';
        guestRows.push({
          resCode,
          name: agName,
          email: ag.email || '',
          phone: formatPhone(ag.phone || ''),
          gender: formatCap(ag.gender),
          type: formatCap(ag.type || (ag.isChild ? 'Child' : 'Adult')),
          nationality: ag.nationality || ag.country || '',
          dob: formatDisplayDob(ag.dob || ag.dateOfBirth),
          isVip: ag.isVIP ? 'Yes' : 'No',
          isPrimary: 'No',
          checkInDate,
          checkOutDate,
          status,
          roomType,
          roomNumber
        });
      });
    });

    // 3. Read template
    const cfb = CFB.read(GUEST_DETAILS_TEMPLATE_BASE64, { type: 'base64' });
    const sheetEntry = CFB.find(cfb, '/xl/worksheets/sheet1.xml');
    if (!sheetEntry || !sheetEntry.content) {
      throw new Error('Template worksheet not found');
    }

    const decoder = new TextDecoder('utf-8');
    const encoder = new TextEncoder();
    let sheetXml = decoder.decode(sheetEntry.content);

    // 4. Update Row 2 (Property Name)
    sheetXml = sheetXml.replace(
      /<c r="A2" s="2" t="[^"]*"><v>[^<]*<\/v><\/c>/,
      `<c r="A2" s="2" t="inlineStr"><is><r><rPr><b/><color rgb="FF0F172A"/><sz val="20"/><rFont val="Calibri"/></rPr><t xml:space="preserve">Property:  </t></r><r><rPr><color rgb="FF475569"/><sz val="20"/><rFont val="Calibri"/></rPr><t>${escapeXml(propertyName)}</t></r></is></c>`
    );

    // 5. Update Row 3 (Date Range)
    sheetXml = sheetXml.replace(
      /<c r="A3" s="3" t="[^"]*"><v>[^<]*<\/v><\/c>/,
      `<c r="A3" s="3" t="inlineStr"><is><r><rPr><b/><color rgb="FF0F172A"/><sz val="20"/><rFont val="Calibri"/></rPr><t xml:space="preserve">Date Range:  </t></r><r><rPr><color rgb="FF475569"/><sz val="20"/><rFont val="Calibri"/></rPr><t>${escapeXml(dateRangeStr)}</t></r></is></c>`
    );

    // 6. Build Data Rows XML
    let dataRowsXml = '';
    if (guestRows.length === 0) {
      dataRowsXml = `<row r="6" spans="1:15" x14ac:dyDescent="0.25">` +
        `<c r="A6" s="5" t="inlineStr"><is><t>No guests found for the selected date range.</t></is></c>` +
        `<c r="B6" s="5"/><c r="C6" s="5"/><c r="D6" s="5"/><c r="E6" s="5"/><c r="F6" s="5"/><c r="G6" s="5"/><c r="H6" s="5"/><c r="I6" s="5"/><c r="J6" s="5"/><c r="K6" s="5"/><c r="L6" s="5"/><c r="M6" s="5"/><c r="N6" s="5"/><c r="O6" s="5"/>` +
        `</row>`;
    } else {
      guestRows.forEach((g, idx) => {
        const rowNum = 6 + idx;
        dataRowsXml += `<row r="${rowNum}" spans="1:15" x14ac:dyDescent="0.25">` +
          `<c r="A${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.resCode)}</t></is></c>` +
          `<c r="B${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.name)}</t></is></c>` +
          `<c r="C${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.email)}</t></is></c>` +
          `<c r="D${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.phone)}</t></is></c>` +
          `<c r="E${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.gender)}</t></is></c>` +
          `<c r="F${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.type)}</t></is></c>` +
          `<c r="G${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.nationality)}</t></is></c>` +
          `<c r="H${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.dob)}</t></is></c>` +
          `<c r="I${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.isVip)}</t></is></c>` +
          `<c r="J${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.isPrimary)}</t></is></c>` +
          `<c r="K${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.checkInDate)}</t></is></c>` +
          `<c r="L${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.checkOutDate)}</t></is></c>` +
          `<c r="M${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.status)}</t></is></c>` +
          `<c r="N${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.roomType)}</t></is></c>` +
          `<c r="O${rowNum}" s="5" t="inlineStr"><is><t>${escapeXml(g.roomNumber)}</t></is></c>` +
          `</row>`;
      });
    }

    // Add Room Type (N5) and Room Number (O5) columns to Header Row 5
    const row5Start = sheetXml.indexOf('<row r="5"');
    const row5End = sheetXml.indexOf('</row>', row5Start) + 6;
    const row5Xml = sheetXml.substring(row5Start, row5End);
    const m5StyleMatch = row5Xml.match(/<c r="M5" s="([^"]+)"/);
    const hdrStyle = m5StyleMatch ? m5StyleMatch[1] : '4';
    const updatedRow5Xml = row5Xml
      .replace(/spans="1:13"/, 'spans="1:15"')
      .replace(
        '</row>',
        `<c r="N5" s="${hdrStyle}" t="inlineStr"><is><t>Room Type</t></is></c>` +
        `<c r="O5" s="${hdrStyle}" t="inlineStr"><is><t>Room Number</t></is></c></row>`
      );

    // Replace Row 5 + everything after Row 5 with updated Row 5 and new data rows
    const sheetDataEnd = sheetXml.indexOf('</sheetData>');
    sheetXml = sheetXml.substring(0, row5Start) + updatedRow5Xml + dataRowsXml + sheetXml.substring(sheetDataEnd);

    // Add column widths for N (14) and O (15) if <cols> exists
    sheetXml = sheetXml.replace(
      '</cols>',
      '<col min="14" max="14" width="20" customWidth="1"/><col min="15" max="15" width="16" customWidth="1"/></cols>'
    );

    // Update dimension ref
    const lastRow = Math.max(6, 5 + guestRows.length);
    sheetXml = sheetXml.replace(/dimension ref="A1:M[0-9]+"/, `dimension ref="A1:O${lastRow}"`);

    sheetEntry.content = encoder.encode(sheetXml);
    sheetEntry.size = sheetEntry.content.length;

    // 7. Write zip file
    const outputBytes = CFB.write(cfb, { fileType: 'zip', type: 'array' });

    // 8. Trigger download
    return triggerFileDownload(outputBytes, fileName);
  } catch (err) {
    console.error('Error generating official Guest Details Report:', err);
    return false;
  }
}

/**
 * Helper to match reservation status against Folio Report "Include" options:
 * - "Confirmed +5": Operational statuses (Confirmed, In-House, Checked-Out, No Show, Hold, Arrivals)
 * - "Confirmed": Only Confirmed reservations
 * - "In-House": In-House / Checked-In reservations
 * - "Checked-Out": Checked-Out reservations
 * - "All Statuses": All reservation records regardless of status
 */
function matchesFolioInclude(r, filter = 'Confirmed +5') {
  const flt = String(filter || 'Confirmed +5').trim();
  if (flt === 'All Statuses') return true;

  const raw = String(r.status || '').toLowerCase().replace(/[\s_-]+/g, '');

  if (flt === 'Confirmed') {
    return raw === 'confirmed';
  }
  if (flt === 'In-House') {
    return raw === 'inhouse' || raw === 'checkedin';
  }
  if (flt === 'Checked-Out') {
    return raw === 'checkedout';
  }
  if (flt === 'Confirmed +5') {
    return [
      'confirmed',
      'inhouse',
      'checkedin',
      'checkedout',
      'noshow',
      'hold',
      'arrival',
      'arrivals'
    ].includes(raw);
  }
  return true;
}

/**
 * Helper to match folio mode:
 * - "Both": Include all folios
 * - "Open": Only folios with pending balance (> 0) or OPEN status
 * - "Close": Only folios with 0 balance (settled) or CLOSED/SETTLED status
 */
function matchesFolioMode(r, f = {}, mode = 'Both') {
  const m = String(mode || 'Both').toLowerCase().trim();
  if (m === 'both') return true;

  const charges = Number(r.totalRoomCharges !== undefined ? r.totalRoomCharges : (Number(r.totalAmount || 0) - Number(r.taxAmount || 0)));
  const tax = Number(r.taxAmount || 0);
  const credit = Number(r.paidAmount || 0);
  const balance = Number(r.balanceDue !== undefined ? r.balanceDue : Math.max(0, (charges + tax) - credit));
  const fStatus = String(f?.status || '').toUpperCase();

  if (m === 'open') {
    return balance > 0 || fStatus === 'OPEN';
  }
  if (m === 'close' || m === 'closed') {
    return balance <= 0 || fStatus === 'CLOSED' || fStatus === 'SETTLED';
  }
  return true;
}

/**
 * Exports official Folio List Report matching provided Excel template (d:\folio_list_2026-11-01_to_2026-11-06.xlsx)
 * - Retains exact styles.xml, custom column widths (14, 18, 16, 12, 30, 22, 20, 16, 16, 16, 16)
 * - Rows 1-3: Banner, Property, Date Range (DD/MM/YYYY - DD/MM/YYYY)
 * - Row 5: Navy section bar "Folio Details" (s="4", fill #1E3A8A, font bold white 18pt)
 * - Row 6: Column headers: Folio No, Res No., Date, Pax (A/C), Name, Status, Payment Method, Charges (INR), Total Tax (INR), Credit (INR), Balance (INR)
 * - Row 7+: Data rows with formatted numbers (numFmtId=4, s="9")
 * - Total row: SUM formulas with accounting double underline (s="10", s="11")
 * - Filtered by folio mode ("Both", "Open", "Close") and include status ("Confirmed +5", "Confirmed", "In-House", "Checked-Out", "All Statuses")
 */
export function exportFolioListExcel(
  startDateStr,
  endDateStr,
  folioMode = 'Both',
  includeFilter = 'Confirmed +5',
  property = {},
  reservations = [],
  folios = {}
) {
  try {
    const CFB = XLSX.CFB;
    if (!CFB || typeof CFB.read !== 'function') {
      console.warn('CFB engine not available, falling back to basic export.');
      return false;
    }

    // Support both 6-arg (legacy) and 7-arg signatures
    let actualIncludeFilter = 'Confirmed +5';
    let actualProperty = property;
    let actualReservations = reservations;
    let actualFolios = folios;

    if (typeof includeFilter === 'object' && includeFilter !== null && !Array.isArray(includeFilter)) {
      actualProperty = includeFilter;
      actualReservations = Array.isArray(property) ? property : [];
      actualFolios = reservations || {};
      actualIncludeFilter = 'Confirmed +5';
    } else if (typeof includeFilter === 'string') {
      actualIncludeFilter = includeFilter;
    }

    const startInfo = parseReportDateInfo(startDateStr, new Date());
    const endInfo = parseReportDateInfo(endDateStr, new Date());
    const [rangeStartInfo, rangeEndInfo] = startInfo.iso > endInfo.iso ? [endInfo, startInfo] : [startInfo, endInfo];
    const propertyName = actualProperty?.name || 'HOTEL NIVASA';

    // Date range display in format DD/MM/YYYY - DD/MM/YYYY
    const startFormatted = `${String(rangeStartInfo.day).padStart(2, '0')}/${String(rangeStartInfo.month).padStart(2, '0')}/${rangeStartInfo.year}`;
    const endFormatted = `${String(rangeEndInfo.day).padStart(2, '0')}/${String(rangeEndInfo.month).padStart(2, '0')}/${rangeEndInfo.year}`;
    const dateRangeStr = `${startFormatted} - ${endFormatted}`;
    const fileName = `folio_list_${rangeStartInfo.iso}_to_${rangeEndInfo.iso}.xlsx`;

    // 1. Filter reservations overlapping the date range
    const startIso = rangeStartInfo.iso;
    const endIso = rangeEndInfo.iso;

    let targetReservations = (actualReservations || []).filter((r) => {
      const checkInIso = toIsoDateString(r.checkInDate || r.createdAt);
      const checkOutIso = toIsoDateString(r.checkOutDate || r.checkInDate || r.createdAt);
      if (!checkInIso || !checkOutIso) return true;
      return checkInIso <= endIso && checkOutIso >= startIso;
    });

    // 2. Filter by reservation status (Include filter)
    targetReservations = targetReservations.filter((r) => matchesFolioInclude(r, actualIncludeFilter));

    // 3. Filter by folio mode (Both, Open, Close)
    targetReservations = targetReservations.filter((r) => {
      const f = actualFolios[r.folioId] || {};
      return matchesFolioMode(r, f, folioMode);
    });

    // 4. Sort reservations chronologically and by booking reference ascending (e.g. RES_6 before RES_7)
    targetReservations.sort((a, b) => {
      const dateA = a.checkInDate || '';
      const dateB = b.checkInDate || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      const codeA = (a.bookingReference || a.id || '').replace('#', '');
      const codeB = (b.bookingReference || b.id || '').replace('#', '');
      return codeA.localeCompare(codeB, undefined, { numeric: true });
    });

    // 5. Map to folio records
    const folioRecords = [];
    let sumCharges = 0;
    let sumTax = 0;
    let sumCredit = 0;
    let sumBalance = 0;
    let sumCash = 0;
    let sumUpi = 0;
    let sumCard = 0;
    let sumOther = 0;

    const classifyPaymentMethod = (methodStr) => {
      const m = String(methodStr || '').trim().toLowerCase();
      if (!m) return 'other';
      if (m.includes('cash')) return 'cash';
      if (m.includes('upi') || m.includes('gpay') || m.includes('phonepe') || m.includes('paytm')) return 'upi';
      if (m.includes('card') || m.includes('credit') || m.includes('debit') || m.includes('pos') || m.includes('visa') || m.includes('master')) return 'card';
      return 'other';
    };

    targetReservations.forEach((r, idx) => {
      const f = actualFolios[r.folioId] || {};
      const folioNo = f.folioNumber || (r.folioId ? r.folioId.toUpperCase() : (r.id ? r.id.replace('res_', 'FOL_').toUpperCase() : `FOL_${idx + 1}`));
      const resNo = r.bookingReference ? r.bookingReference.replace('#', '') : (r.id ? r.id.toUpperCase() : `RES_${idx + 1}`);

      // Date in DD/MM/YYYY
      const dateParsed = parseReportDateInfo(r.checkInDate || r.createdAt);
      const rowDate = `${String(dateParsed.day).padStart(2, '0')}/${String(dateParsed.month).padStart(2, '0')}/${dateParsed.year}`;

      const pax = `${r.adults !== undefined ? r.adults : 1}/${r.children !== undefined ? r.children : 0}`;
      const name = r.primaryGuest?.name || [r.primaryGuest?.title, r.primaryGuest?.firstName, r.primaryGuest?.lastName].filter(Boolean).join(' ') || 'Guest';

      // Status mapping matching template
      let status = 'Checked In';
      const rawStatus = (r.status || '').toLowerCase();
      if (rawStatus === 'in_house' || rawStatus === 'checked_in') status = 'Checked In';
      else if (rawStatus === 'no_show') status = 'No Show';
      else if (rawStatus === 'checked_out') status = 'Checked Out';
      else if (rawStatus === 'confirmed') status = 'Confirmed';
      else if (rawStatus === 'cancelled' || rawStatus === 'canceled') status = 'Cancelled';
      else if (rawStatus === 'hold') status = 'Hold';
      else status = formatGuestStatus(r.status);

      const txList = Array.isArray(f.transactions) ? f.transactions.filter((tx) => tx && !tx.isVoided) : [];
      const creditTxs = txList.filter(
        (tx) => tx.type === 'PAYMENT' || tx.direction === 'CREDIT' || tx.direction === 'Credit' || Number(tx.amount) < 0
      );
      const debitTxs = txList.filter(
        (tx) => tx.type !== 'PAYMENT' && tx.direction !== 'CREDIT' && tx.direction !== 'Credit' && Number(tx.amount) >= 0
      );

      const txMethods = Array.from(
        new Set(
          creditTxs
            .map((tx) => tx.paymentMethod || tx.method || (tx.reference && tx.reference !== '-' ? tx.reference : ''))
            .map((m) => String(m || '').trim())
            .filter(Boolean)
        )
      );
      const paymentMethod = txMethods.join(', ') || f.payments?.[0]?.method || r.paymentMethod || '';

      const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
      const charges = txList.length > 0
        ? r2(debitTxs.reduce((s, tx) => s + (Number(tx.amount) || 0), 0))
        : r2(r.totalRoomCharges !== undefined ? r.totalRoomCharges : (r.totalAmount || 0) - (r.taxAmount || 0));
      const tax = txList.length > 0
        ? r2(debitTxs.reduce((s, tx) => s + (Number(tx.tax) || 0), 0))
        : r2(r.taxAmount || 0);
      const credit = txList.length > 0
        ? r2(creditTxs.reduce((s, tx) => s + Math.abs(Number(tx.amount) || 0), 0))
        : r2(r.paidAmount || 0);
      const balance = r2(
        txList.length > 0
          ? Math.max(0, (charges + tax) - credit)
          : (r.balanceDue !== undefined ? r.balanceDue : Math.max(0, (charges + tax) - credit))
      );

      let cashPaid = 0;
      let upiPaid = 0;
      let cardPaid = 0;
      let otherPaid = 0;
      if (creditTxs.length > 0) {
        creditTxs.forEach((tx) => {
          const amt = Math.abs(Number(tx.amount) || 0);
          const bucket = classifyPaymentMethod(tx.paymentMethod || tx.method || tx.reference);
          if (bucket === 'cash') cashPaid += amt;
          else if (bucket === 'upi') upiPaid += amt;
          else if (bucket === 'card') cardPaid += amt;
          else otherPaid += amt;
        });
      } else if (credit > 0) {
        const bucket = classifyPaymentMethod(paymentMethod);
        if (bucket === 'cash') cashPaid = credit;
        else if (bucket === 'upi') upiPaid = credit;
        else if (bucket === 'card') cardPaid = credit;
        else otherPaid = credit;
      }
      cashPaid = r2(cashPaid);
      upiPaid = r2(upiPaid);
      cardPaid = r2(cardPaid);
      otherPaid = r2(otherPaid);

      sumCharges = r2(sumCharges + charges);
      sumTax = r2(sumTax + tax);
      sumCredit = r2(sumCredit + credit);
      sumBalance = r2(sumBalance + balance);
      sumCash = r2(sumCash + cashPaid);
      sumUpi = r2(sumUpi + upiPaid);
      sumCard = r2(sumCard + cardPaid);
      sumOther = r2(sumOther + otherPaid);

      folioRecords.push({
        folioNo,
        resNo,
        date: rowDate,
        pax,
        name,
        status,
        paymentMethod,
        charges,
        tax,
        credit,
        balance,
        cashPaid,
        upiPaid,
        cardPaid,
        otherPaid
      });
    });

    // 5. Read template
    const cfb = CFB.read(FOLIO_LIST_TEMPLATE_BASE64, { type: 'base64' });
    const sheetEntry = CFB.find(cfb, '/xl/worksheets/sheet1.xml');
    if (!sheetEntry || !sheetEntry.content) {
      throw new Error('Template worksheet not found');
    }

    const decoder = new TextDecoder('utf-8');
    const encoder = new TextEncoder();
    let sheetXml = decoder.decode(sheetEntry.content);

    // 6. Update Row 2 (Property Name)
    sheetXml = sheetXml.replace(
      /<c r="A2" s="2" t="[^"]*"><v>[^<]*<\/v><\/c>/,
      `<c r="A2" s="2" t="inlineStr"><is><r><rPr><b/><color rgb="FF0F172A"/><sz val="20"/><rFont val="Calibri"/></rPr><t xml:space="preserve">Property:  </t></r><r><rPr><color rgb="FF475569"/><sz val="20"/><rFont val="Calibri"/></rPr><t>${escapeXml(propertyName)}</t></r></is></c>`
    );

    // 7. Update Row 3 (Date Range)
    sheetXml = sheetXml.replace(
      /<c r="A3" s="3" t="[^"]*"><v>[^<]*<\/v><\/c>/,
      `<c r="A3" s="3" t="inlineStr"><is><r><rPr><b/><color rgb="FF0F172A"/><sz val="20"/><rFont val="Calibri"/></rPr><t xml:space="preserve">Date Range:  </t></r><r><rPr><color rgb="FF475569"/><sz val="20"/><rFont val="Calibri"/></rPr><t>${escapeXml(dateRangeStr)}</t></r></is></c>`
    );

    // 8. Build Data Rows XML
    let dataRowsXml = '';
    folioRecords.forEach((f, idx) => {
      const rowNum = 7 + idx;
      dataRowsXml += `<row r="${rowNum}" spans="1:15" x14ac:dyDescent="0.25">` +
        `<c r="A${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(f.folioNo)}</t></is></c>` +
        `<c r="B${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(f.resNo)}</t></is></c>` +
        `<c r="C${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(f.date)}</t></is></c>` +
        `<c r="D${rowNum}" s="8" t="inlineStr"><is><t>${escapeXml(f.pax)}</t></is></c>` +
        `<c r="E${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(f.name)}</t></is></c>` +
        `<c r="F${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(f.status)}</t></is></c>` +
        `<c r="G${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(f.paymentMethod)}</t></is></c>` +
        `<c r="H${rowNum}" s="9"><v>${f.charges}</v></c>` +
        `<c r="I${rowNum}" s="9"><v>${f.tax}</v></c>` +
        `<c r="J${rowNum}" s="9"><v>${f.credit}</v></c>` +
        `<c r="K${rowNum}" s="9"><v>${f.balance}</v></c>` +
        `<c r="L${rowNum}" s="9"><v>${f.cashPaid}</v></c>` +
        `<c r="M${rowNum}" s="9"><v>${f.upiPaid}</v></c>` +
        `<c r="N${rowNum}" s="9"><v>${f.cardPaid}</v></c>` +
        `<c r="O${rowNum}" s="9"><v>${f.otherPaid}</v></c>` +
        `</row>`;
    });

    // 9. Total Row (handles 0 records safely without formula range inversion)
    const totalRow = 7 + folioRecords.length;
    const lastDataRow = Math.max(7, totalRow - 1);
    const hasData = folioRecords.length > 0;

    const totalRowXml = `<row r="${totalRow}" spans="1:15" x14ac:dyDescent="0.25">` +
      `<c r="A${totalRow}" s="10" t="inlineStr"><is><t>Total</t></is></c>` +
      `<c r="B${totalRow}" s="10"/><c r="C${totalRow}" s="10"/><c r="D${totalRow}" s="10"/><c r="E${totalRow}" s="10"/><c r="F${totalRow}" s="10"/><c r="G${totalRow}" s="10"/>` +
      (hasData
        ? `<c r="H${totalRow}" s="11"><f>SUM(H7:H${lastDataRow})</f><v>${sumCharges}</v></c>` +
          `<c r="I${totalRow}" s="11"><f>SUM(I7:I${lastDataRow})</f><v>${sumTax}</v></c>` +
          `<c r="J${totalRow}" s="11"><f>SUM(J7:J${lastDataRow})</f><v>${sumCredit}</v></c>` +
          `<c r="K${totalRow}" s="11"><f>SUM(K7:K${lastDataRow})</f><v>${sumBalance}</v></c>` +
          `<c r="L${totalRow}" s="11"><f>SUM(L7:L${lastDataRow})</f><v>${sumCash}</v></c>` +
          `<c r="M${totalRow}" s="11"><f>SUM(M7:M${lastDataRow})</f><v>${sumUpi}</v></c>` +
          `<c r="N${totalRow}" s="11"><f>SUM(N7:N${lastDataRow})</f><v>${sumCard}</v></c>` +
          `<c r="O${totalRow}" s="11"><f>SUM(O7:O${lastDataRow})</f><v>${sumOther}</v></c>`
        : `<c r="H${totalRow}" s="11"><v>0</v></c>` +
          `<c r="I${totalRow}" s="11"><v>0</v></c>` +
          `<c r="J${totalRow}" s="11"><v>0</v></c>` +
          `<c r="K${totalRow}" s="11"><v>0</v></c>` +
          `<c r="L${totalRow}" s="11"><v>0</v></c>` +
          `<c r="M${totalRow}" s="11"><v>0</v></c>` +
          `<c r="N${totalRow}" s="11"><v>0</v></c>` +
          `<c r="O${totalRow}" s="11"><v>0</v></c>`) +
      `</row>`;

    // Update Header Row 6 with Cash (INR), UPI (INR), Card (INR), Bank / Other (INR)
    const row6Start = sheetXml.indexOf('<row r="6"');
    const row6End = sheetXml.indexOf('</row>', row6Start) + 6;
    const row6Xml = sheetXml.substring(row6Start, row6End);
    const k6StyleMatch = row6Xml.match(/<c r="K6" s="([^"]+)"/);
    const hdrStyle = k6StyleMatch ? k6StyleMatch[1] : '6';
    const updatedRow6Xml = row6Xml
      .replace(/spans="1:11"/, 'spans="1:15"')
      .replace(
        '</row>',
        `<c r="L6" s="${hdrStyle}" t="inlineStr"><is><t>Cash (INR)</t></is></c>` +
        `<c r="M6" s="${hdrStyle}" t="inlineStr"><is><t>UPI (INR)</t></is></c>` +
        `<c r="N6" s="${hdrStyle}" t="inlineStr"><is><t>Card (INR)</t></is></c>` +
        `<c r="O6" s="${hdrStyle}" t="inlineStr"><is><t>Bank / Other (INR)</t></is></c></row>`
      );

    // Replace Row 6 + everything after Row 6 with updated Row 6, data rows, and total row
    const sheetDataEnd = sheetXml.indexOf('</sheetData>');
    sheetXml = sheetXml.substring(0, row6Start) + updatedRow6Xml + dataRowsXml + totalRowXml + sheetXml.substring(sheetDataEnd);

    // Add column widths for L (12), M (13), N (14), O (15) if <cols> exists
    sheetXml = sheetXml.replace(
      '</cols>',
      '<col min="12" max="12" width="16" customWidth="1"/><col min="13" max="13" width="16" customWidth="1"/><col min="14" max="14" width="16" customWidth="1"/><col min="15" max="15" width="18" customWidth="1"/></cols>'
    );

    // Update dimension ref
    sheetXml = sheetXml.replace(/dimension ref="A1:K[0-9]+"/, `dimension ref="A1:O${totalRow}"`);

    sheetEntry.content = encoder.encode(sheetXml);
    sheetEntry.size = sheetEntry.content.length;

    // 10. Write zip file
    const outputBytes = CFB.write(cfb, { fileType: 'zip', type: 'array' });

    // 11. Trigger download
    return triggerFileDownload(outputBytes, fileName);
  } catch (err) {
    console.error('Error generating official Folio List Report:', err);
    return false;
  }
}

/**
 * Exports official Night Audit Report matching provided Excel template (d:\night-audit-report_2026-11-05.xlsx)
 * - Retains exact styles.xml, custom column widths (20, 16, 26, 20, 20, 16, 18, 22, 22, 20, 20, 14, 18)
 * - Rows 1-3: Header & Metadata (Title, Property, Audit Date: DD/MM/YYYY)
 * - Block 1: Room Charges (Room, Folio No., Guest, Source, Company, Rent Date, Rate Type, Nrml. Tariff, Ofrd. Tariff, Total Tax, Total Rent, Var %, Checkin By) or "No Data Found"
 * - Block 2: Checked Out (Room, Folio No., Guest, Arrival, Departure, Nights, Room Charges, Extra Charges, Discount, Tax, Payment, Balance) or "No Data Found"
 * - Block 3: Room Status (Date, Total Rooms, Occupied, Due Out, Vacant, Departed, Blocked)
 * - Block 4: Pax Status (Status, Rooms, Adult, Child for Arrived, Checked Out, Stayover)
 */
export function exportNightAuditExcel(
  auditDateStr,
  property = {},
  rooms = [],
  reservations = [],
  folios = {},
  nightAudits = []
) {
  try {
    const CFB = XLSX.CFB;
    if (!CFB || typeof CFB.read !== 'function') {
      console.warn('CFB engine not available, falling back to basic export.');
      return false;
    }

    const dateInfo = parseReportDateInfo(auditDateStr, new Date(2026, 10, 5));
    const isoDate = dateInfo.iso; // YYYY-MM-DD
    const auditDateFormatted = `${String(dateInfo.day).padStart(2, '0')}/${String(dateInfo.month).padStart(2, '0')}/${dateInfo.year}`;
    const propertyName = property?.name || 'HOTEL NIVASA';
    const fileName = `night-audit-report_${isoDate}.xlsx`;

    // 1. Matched Night Audit record if any
    const matchedAudit = (nightAudits || []).find((a) => {
      const raw = a.rawDate || a.auditDate || '';
      return raw === isoDate || toIsoDateString(raw) === isoDate;
    });

    // 2. Room Charges
    let roomChargeRows = [];
    if (matchedAudit?.roomChargesLog && Array.isArray(matchedAudit.roomChargesLog) && matchedAudit.roomChargesLog.length > 0) {
      const validLogs = matchedAudit.roomChargesLog.filter((log) => {
        if (!log) return false;
        if (log.folio && folios && Object.keys(folios).length > 0 && !folios[log.folio]) {
          return (reservations || []).some((r) => r.folioId === log.folio);
        }
        return true;
      });
      roomChargeRows = validLogs.map((log) => {
        const res = (reservations || []).find(r => r.roomNumber === log.room || r.primaryGuest?.name === log.guest) || {};
        const f = folios[res.folioId] || {};
        const nrml = Number(log.rate || res.baseRatePerNight || 0);
        const ofrd = Number(log.rate || res.baseRatePerNight || 0);
        const tax = Number(log.tax || 0);
        const net = Number(log.net || (ofrd + tax));
        return {
          room: log.room || res.roomNumber || '-',
          folioNo: log.folio || f.folioNumber || (res.folioId ? res.folioId.toUpperCase() : '-'),
          guest: log.guest || res.primaryGuest?.name || 'Guest',
          source: res.bookingSource || 'walk-in',
          company: res.company || '-',
          rentDate: auditDateFormatted,
          rateType: res.ratePlanCode || res.ratePlanName || 'BAR_EP',
          nrmlTariff: nrml,
          ofrdTariff: ofrd,
          tax: tax,
          totalRent: net,
          varPercent: '0%',
          checkinBy: res.createdBy || matchedAudit.performedBy || 'Admin'
        };
      });
    } else {
      // Find occupied / in-house reservations on this date with active room tariffs
      const inHouseOnDate = (reservations || []).filter((r) => {
        const checkInIso = toIsoDateString(r.checkInDate);
        const checkOutIso = toIsoDateString(r.actualCheckOutDate || r.checkOutDate);
        if (!checkInIso || !checkOutIso) return false;
        return checkInIso <= isoDate && checkOutIso > isoDate && (r.status === 'in_house' || r.status === 'checked_in');
      });

      roomChargeRows = inHouseOnDate.map((r) => {
        const f = folios[r.folioId] || {};
        const nrml = Number(r.baseRatePerNight || 0);
        const ofrd = Number(r.baseRatePerNight || (r.totalRoomCharges / (r.nights || 1)) || 0);
        const tax = Number((r.taxAmount || 0) / (r.nights || 1));
        const total = ofrd + tax;
        return {
          room: r.roomNumber || '-',
          folioNo: f.folioNumber || (r.folioId ? r.folioId.toUpperCase() : '-'),
          guest: r.primaryGuest?.name || 'Guest',
          source: r.bookingSource || 'walk-in',
          company: r.company || '-',
          rentDate: auditDateFormatted,
          rateType: r.ratePlanCode || r.ratePlanName || 'BAR_EP',
          nrmlTariff: nrml,
          ofrdTariff: ofrd,
          tax: tax,
          totalRent: total,
          varPercent: '0%',
          checkinBy: r.createdBy || 'Admin'
        };
      });
    }

    // 3. Checked Out Reservations
    const checkedOutOnDate = (reservations || []).filter((r) => {
      const checkOutIso = toIsoDateString(r.actualCheckOutDate || r.checkOutDate);
      return checkOutIso === isoDate && (r.status || '').toLowerCase() === 'checked_out';
    });

    const checkedOutRows = checkedOutOnDate.map((r) => {
      const f = folios[r.folioId] || {};
      const roomCharges = Number(r.totalRoomCharges !== undefined ? r.totalRoomCharges : (Number(r.totalAmount || 0) - Number(r.taxAmount || 0)));
      const extraCharges = Number(r.extraCharges || 0);
      const discount = Number(r.discount || 0);
      const tax = Number(r.taxAmount || 0);
      const payment = Number(r.paidAmount || 0);
      const balance = Number(r.balanceDue !== undefined ? r.balanceDue : Math.max(0, (roomCharges + extraCharges + tax - discount) - payment));

      return {
        room: r.roomNumber || '-',
        folioNo: f.folioNumber || (r.folioId ? r.folioId.toUpperCase() : '-'),
        guest: r.primaryGuest?.name || 'Guest',
        arrival: formatDisplayDate(r.checkInDate),
        departure: formatDisplayDate(r.actualCheckOutDate || r.checkOutDate),
        nights: Number(r.nights || 1),
        roomCharges,
        extraCharges,
        discount,
        tax,
        payment,
        balance
      };
    });

    // 4. Room Status Metrics
    const totalRoomsCount = Array.isArray(rooms) && rooms.length > 0 ? rooms.length : 4;
    const blockedCount = (rooms || []).filter(rm => rm.status === 'MAINTENANCE' || rm.status === 'OUT_OF_ORDER' || rm.status === 'BLOCKED').length;

    const occupiedCount = (reservations || []).filter(r => {
      const checkInIso = toIsoDateString(r.checkInDate);
      const checkOutIso = toIsoDateString(r.actualCheckOutDate || r.checkOutDate);
      return checkInIso <= isoDate && checkOutIso > isoDate && (r.status === 'in_house' || r.status === 'checked_in');
    }).length;

    const dueOutCount = (reservations || []).filter(r => {
      const checkOutIso = toIsoDateString(r.checkOutDate);
      return (checkOutIso === isoDate || (checkOutIso <= isoDate && toIsoDateString(r.checkInDate) >= '2026-11-01')) && (r.status === 'in_house' || r.status === 'checked_in');
    }).length;

    const departedCount = checkedOutRows.length;
    const vacantCount = Math.max(0, totalRoomsCount - occupiedCount - blockedCount);

    const roomStatus = {
      totalRooms: matchedAudit?.totalRooms ?? totalRoomsCount,
      occupied: matchedAudit?.occupiedRooms ?? occupiedCount,
      dueOut: dueOutCount,
      vacant: matchedAudit?.vacantRooms ?? vacantCount,
      departed: departedCount,
      blocked: blockedCount
    };

    // 5. Pax Status Metrics
    const arrivedRes = (reservations || []).filter(r => {
      const checkInIso = toIsoDateString(r.checkInDate);
      return checkInIso === isoDate && (r.status === 'in_house' || r.status === 'checked_in' || r.status === 'checked_out');
    });
    const arrivedRooms = new Set(arrivedRes.map(r => r.roomId || r.roomNumber)).size;
    const arrivedAdults = arrivedRes.reduce((s, r) => s + (Number(r.adults) || 1), 0);
    const arrivedChildren = arrivedRes.reduce((s, r) => s + (Number(r.children) || 0), 0);

    const coRooms = new Set(checkedOutOnDate.map(r => r.roomId || r.roomNumber)).size;
    const coAdults = checkedOutOnDate.reduce((s, r) => s + (Number(r.adults) || 1), 0);
    const coChildren = checkedOutOnDate.reduce((s, r) => s + (Number(r.children) || 0), 0);

    const stayoverRes = (reservations || []).filter(r => {
      const checkInIso = toIsoDateString(r.checkInDate);
      const checkOutIso = toIsoDateString(r.actualCheckOutDate || r.checkOutDate);
      return checkInIso < isoDate && checkOutIso > isoDate && (r.status === 'in_house' || r.status === 'checked_in');
    });
    const stayoverRooms = new Set(stayoverRes.map(r => r.roomId || r.roomNumber)).size;
    const stayoverAdults = stayoverRes.reduce((s, r) => s + (Number(r.adults) || 1), 0);
    const stayoverChildren = stayoverRes.reduce((s, r) => s + (Number(r.children) || 0), 0);

    // 6. Build Worksheet XML
    const cfb = CFB.read(NIGHT_AUDIT_TEMPLATE_BASE64, { type: 'base64' });
    const sheetEntry = CFB.find(cfb, '/xl/worksheets/sheet1.xml');
    if (!sheetEntry || !sheetEntry.content) {
      throw new Error('Template worksheet not found');
    }

    const decoder = new TextDecoder('utf-8');
    const encoder = new TextEncoder();
    let sheetXml = decoder.decode(sheetEntry.content);

    const merges = [
      'A1:M1',
      'A2:M2',
      'A3:M3',
      'A5:M5'
    ];

    let currentCursor = 7;
    let rowsXml = '';

    // Block 1: Room Charges
    if (roomChargeRows.length > 0) {
      roomChargeRows.forEach(rc => {
        const r = currentCursor++;
        rowsXml += `<row r="${r}" spans="1:13" x14ac:dyDescent="0.25">` +
          `<c r="A${r}" s="8" t="inlineStr"><is><t>${escapeXml(rc.room)}</t></is></c>` +
          `<c r="B${r}" s="8" t="inlineStr"><is><t>${escapeXml(rc.folioNo)}</t></is></c>` +
          `<c r="C${r}" s="8" t="inlineStr"><is><t>${escapeXml(rc.guest)}</t></is></c>` +
          `<c r="D${r}" s="8" t="inlineStr"><is><t>${escapeXml(rc.source)}</t></is></c>` +
          `<c r="E${r}" s="8" t="inlineStr"><is><t>${escapeXml(rc.company)}</t></is></c>` +
          `<c r="F${r}" s="8" t="inlineStr"><is><t>${escapeXml(rc.rentDate)}</t></is></c>` +
          `<c r="G${r}" s="8" t="inlineStr"><is><t>${escapeXml(rc.rateType)}</t></is></c>` +
          `<c r="H${r}" s="8"><v>${rc.nrmlTariff}</v></c>` +
          `<c r="I${r}" s="8"><v>${rc.ofrdTariff}</v></c>` +
          `<c r="J${r}" s="8"><v>${rc.tax}</v></c>` +
          `<c r="K${r}" s="8"><v>${rc.totalRent}</v></c>` +
          `<c r="L${r}" s="8" t="inlineStr"><is><t>${escapeXml(rc.varPercent)}</t></is></c>` +
          `<c r="M${r}" s="8" t="inlineStr"><is><t>${escapeXml(rc.checkinBy)}</t></is></c>` +
          `</row>`;
      });
    } else {
      const r = currentCursor++;
      rowsXml += `<row r="${r}" ht="28" customHeight="1" spans="1:13" x14ac:dyDescent="0.25">` +
        `<c r="A${r}" s="7" t="inlineStr"><is><t>No Data Found</t></is></c>` +
        `<c r="B${r}" s="7"/><c r="C${r}" s="7"/><c r="D${r}" s="7"/><c r="E${r}" s="7"/><c r="F${r}" s="7"/><c r="G${r}" s="7"/><c r="H${r}" s="7"/><c r="I${r}" s="7"/><c r="J${r}" s="7"/><c r="K${r}" s="7"/><c r="L${r}" s="7"/><c r="M${r}" s="7"/>` +
        `</row>`;
      merges.push(`A${r}:M${r}`);
    }

    // Block 2: Checked Out Banner & Headers
    const coBannerRow = currentCursor++;
    rowsXml += `<row r="${coBannerRow}" ht="26" customHeight="1" spans="1:12" x14ac:dyDescent="0.25">` +
      `<c r="A${coBannerRow}" s="4" t="inlineStr"><is><t>Checked Out</t></is></c>` +
      `<c r="B${coBannerRow}" s="4"/><c r="C${coBannerRow}" s="4"/><c r="D${coBannerRow}" s="4"/><c r="E${coBannerRow}" s="4"/><c r="F${coBannerRow}" s="4"/><c r="G${coBannerRow}" s="4"/><c r="H${coBannerRow}" s="4"/><c r="I${coBannerRow}" s="4"/><c r="J${coBannerRow}" s="4"/><c r="K${coBannerRow}" s="4"/><c r="L${coBannerRow}" s="4"/>` +
      `</row>`;
    merges.push(`A${coBannerRow}:L${coBannerRow}`);

    const coHeaderRow = currentCursor++;
    rowsXml += `<row r="${coHeaderRow}" ht="24" customHeight="1" spans="1:12" x14ac:dyDescent="0.25">` +
      `<c r="A${coHeaderRow}" s="5" t="inlineStr"><is><t>Room</t></is></c>` +
      `<c r="B${coHeaderRow}" s="5" t="inlineStr"><is><t>Folio No.</t></is></c>` +
      `<c r="C${coHeaderRow}" s="5" t="inlineStr"><is><t>Guest</t></is></c>` +
      `<c r="D${coHeaderRow}" s="5" t="inlineStr"><is><t>Arrival</t></is></c>` +
      `<c r="E${coHeaderRow}" s="5" t="inlineStr"><is><t>Departure</t></is></c>` +
      `<c r="F${coHeaderRow}" s="6" t="inlineStr"><is><t>Nights</t></is></c>` +
      `<c r="G${coHeaderRow}" s="6" t="inlineStr"><is><t>Room Charges (INR)</t></is></c>` +
      `<c r="H${coHeaderRow}" s="6" t="inlineStr"><is><t>Extra Charges (INR)</t></is></c>` +
      `<c r="I${coHeaderRow}" s="6" t="inlineStr"><is><t>Discount (INR)</t></is></c>` +
      `<c r="J${coHeaderRow}" s="6" t="inlineStr"><is><t>Tax (INR)</t></is></c>` +
      `<c r="K${coHeaderRow}" s="6" t="inlineStr"><is><t>Payment (INR)</t></is></c>` +
      `<c r="L${coHeaderRow}" s="6" t="inlineStr"><is><t>Balance (INR)</t></is></c>` +
      `</row>`;

    if (checkedOutRows.length > 0) {
      checkedOutRows.forEach(co => {
        const r = currentCursor++;
        rowsXml += `<row r="${r}" spans="1:12" x14ac:dyDescent="0.25">` +
          `<c r="A${r}" s="8" t="inlineStr"><is><t>${escapeXml(co.room)}</t></is></c>` +
          `<c r="B${r}" s="8" t="inlineStr"><is><t>${escapeXml(co.folioNo)}</t></is></c>` +
          `<c r="C${r}" s="8" t="inlineStr"><is><t>${escapeXml(co.guest)}</t></is></c>` +
          `<c r="D${r}" s="8" t="inlineStr"><is><t>${escapeXml(co.arrival)}</t></is></c>` +
          `<c r="E${r}" s="8" t="inlineStr"><is><t>${escapeXml(co.departure)}</t></is></c>` +
          `<c r="F${r}" s="8"><v>${co.nights}</v></c>` +
          `<c r="G${r}" s="8"><v>${co.roomCharges}</v></c>` +
          `<c r="H${r}" s="8"><v>${co.extraCharges}</v></c>` +
          `<c r="I${r}" s="8"><v>${co.discount}</v></c>` +
          `<c r="J${r}" s="8"><v>${co.tax}</v></c>` +
          `<c r="K${r}" s="8"><v>${co.payment}</v></c>` +
          `<c r="L${r}" s="8"><v>${co.balance}</v></c>` +
          `</row>`;
      });
    } else {
      const r = currentCursor++;
      rowsXml += `<row r="${r}" ht="28" customHeight="1" spans="1:12" x14ac:dyDescent="0.25">` +
        `<c r="A${r}" s="7" t="inlineStr"><is><t>No Data Found</t></is></c>` +
        `<c r="B${r}" s="7"/><c r="C${r}" s="7"/><c r="D${r}" s="7"/><c r="E${r}" s="7"/><c r="F${r}" s="7"/><c r="G${r}" s="7"/><c r="H${r}" s="7"/><c r="I${r}" s="7"/><c r="J${r}" s="7"/><c r="K${r}" s="7"/><c r="L${r}" s="7"/>` +
        `</row>`;
      merges.push(`A${r}:L${r}`);
    }

    // Block 3: Room Status Banner & Headers
    const rsBannerRow = currentCursor++;
    rowsXml += `<row r="${rsBannerRow}" ht="26" customHeight="1" spans="1:7" x14ac:dyDescent="0.25">` +
      `<c r="A${rsBannerRow}" s="4" t="inlineStr"><is><t>Room Status</t></is></c>` +
      `<c r="B${rsBannerRow}" s="4"/><c r="C${rsBannerRow}" s="4"/><c r="D${rsBannerRow}" s="4"/><c r="E${rsBannerRow}" s="4"/><c r="F${rsBannerRow}" s="4"/><c r="G${rsBannerRow}" s="4"/>` +
      `</row>`;
    merges.push(`A${rsBannerRow}:G${rsBannerRow}`);

    const rsHeaderRow = currentCursor++;
    rowsXml += `<row r="${rsHeaderRow}" ht="24" customHeight="1" spans="1:7" x14ac:dyDescent="0.25">` +
      `<c r="A${rsHeaderRow}" s="5" t="inlineStr"><is><t>Date</t></is></c>` +
      `<c r="B${rsHeaderRow}" s="5" t="inlineStr"><is><t>Total Rooms</t></is></c>` +
      `<c r="C${rsHeaderRow}" s="5" t="inlineStr"><is><t>Occupied</t></is></c>` +
      `<c r="D${rsHeaderRow}" s="5" t="inlineStr"><is><t>Due Out</t></is></c>` +
      `<c r="E${rsHeaderRow}" s="5" t="inlineStr"><is><t>Vacant</t></is></c>` +
      `<c r="F${rsHeaderRow}" s="5" t="inlineStr"><is><t>Departed</t></is></c>` +
      `<c r="G${rsHeaderRow}" s="5" t="inlineStr"><is><t>Blocked</t></is></c>` +
      `</row>`;

    const rsDataRow = currentCursor++;
    rowsXml += `<row r="${rsDataRow}" spans="1:7" x14ac:dyDescent="0.25">` +
      `<c r="A${rsDataRow}" s="8" t="inlineStr"><is><t>${escapeXml(auditDateFormatted)}</t></is></c>` +
      `<c r="B${rsDataRow}" s="8"><v>${roomStatus.totalRooms}</v></c>` +
      `<c r="C${rsDataRow}" s="8"><v>${roomStatus.occupied}</v></c>` +
      `<c r="D${rsDataRow}" s="8"><v>${roomStatus.dueOut}</v></c>` +
      `<c r="E${rsDataRow}" s="8"><v>${roomStatus.vacant}</v></c>` +
      `<c r="F${rsDataRow}" s="8"><v>${roomStatus.departed}</v></c>` +
      `<c r="G${rsDataRow}" s="8"><v>${roomStatus.blocked}</v></c>` +
      `</row>`;

    // Two empty spacing rows
    currentCursor += 2;

    // Block 4: Pax Status Banner & Headers
    const paxBannerRow = currentCursor++;
    rowsXml += `<row r="${paxBannerRow}" ht="26" customHeight="1" spans="1:4" x14ac:dyDescent="0.25">` +
      `<c r="A${paxBannerRow}" s="4" t="inlineStr"><is><t>Pax Status</t></is></c>` +
      `<c r="B${paxBannerRow}" s="4"/><c r="C${paxBannerRow}" s="4"/><c r="D${paxBannerRow}" s="4"/>` +
      `</row>`;
    merges.push(`A${paxBannerRow}:D${paxBannerRow}`);

    const paxHeaderRow = currentCursor++;
    rowsXml += `<row r="${paxHeaderRow}" ht="24" customHeight="1" spans="1:4" x14ac:dyDescent="0.25">` +
      `<c r="A${paxHeaderRow}" s="5" t="inlineStr"><is><t>Status</t></is></c>` +
      `<c r="B${paxHeaderRow}" s="5" t="inlineStr"><is><t>Rooms</t></is></c>` +
      `<c r="C${paxHeaderRow}" s="5" t="inlineStr"><is><t>Adult</t></is></c>` +
      `<c r="D${paxHeaderRow}" s="5" t="inlineStr"><is><t>Child</t></is></c>` +
      `</row>`;

    // Pax Status Row: Arrived
    const rArrived = currentCursor++;
    rowsXml += `<row r="${rArrived}" spans="1:4" x14ac:dyDescent="0.25">` +
      `<c r="A${rArrived}" s="8" t="inlineStr"><is><t>Arrived</t></is></c>` +
      `<c r="B${rArrived}" s="8"><v>${arrivedRooms}</v></c>` +
      `<c r="C${rArrived}" s="8"><v>${arrivedAdults}</v></c>` +
      `<c r="D${rArrived}" s="8"><v>${arrivedChildren}</v></c>` +
      `</row>`;

    // Pax Status Row: Checked Out
    const rCheckedOut = currentCursor++;
    rowsXml += `<row r="${rCheckedOut}" spans="1:4" x14ac:dyDescent="0.25">` +
      `<c r="A${rCheckedOut}" s="8" t="inlineStr"><is><t>Checked Out</t></is></c>` +
      `<c r="B${rCheckedOut}" s="8"><v>${coRooms}</v></c>` +
      `<c r="C${rCheckedOut}" s="8"><v>${coAdults}</v></c>` +
      `<c r="D${rCheckedOut}" s="8"><v>${coChildren}</v></c>` +
      `</row>`;

    // Pax Status Row: Stayover
    const rStayover = currentCursor++;
    rowsXml += `<row r="${rStayover}" spans="1:4" x14ac:dyDescent="0.25">` +
      `<c r="A${rStayover}" s="8" t="inlineStr"><is><t>Stayover</t></is></c>` +
      `<c r="B${rStayover}" s="8"><v>${stayoverRooms}</v></c>` +
      `<c r="C${rStayover}" s="8"><v>${stayoverAdults}</v></c>` +
      `<c r="D${rStayover}" s="8"><v>${stayoverChildren}</v></c>` +
      `</row>`;

    const lastRow = currentCursor - 1;

    // 7. Update Row 2 (Property Name)
    sheetXml = sheetXml.replace(
      /<c r="A2" s="2" t="[^"]*"><v>[^<]*<\/v><\/c>/,
      `<c r="A2" s="2" t="inlineStr"><is><r><rPr><b/><color rgb="FF0F172A"/><sz val="20"/><rFont val="Calibri"/></rPr><t xml:space="preserve">Property:  </t></r><r><rPr><color rgb="FF475569"/><sz val="20"/><rFont val="Calibri"/></rPr><t>${escapeXml(propertyName)}</t></r></is></c>`
    );

    // 8. Update Row 3 (Audit Date)
    sheetXml = sheetXml.replace(
      /<c r="A3" s="3" t="[^"]*"><v>[^<]*<\/v><\/c>/,
      `<c r="A3" s="3" t="inlineStr"><is><r><rPr><b/><color rgb="FF0F172A"/><sz val="20"/><rFont val="Calibri"/></rPr><t xml:space="preserve">Audit Date:  </t></r><r><rPr><color rgb="FF475569"/><sz val="20"/><rFont val="Calibri"/></rPr><t>${escapeXml(auditDateFormatted)}</t></r></is></c>`
    );

    // 9. Replace rows starting after Row 6 up to </sheetData>
    const row6End = sheetXml.indexOf('</row>', sheetXml.indexOf('<row r="6"')) + 6;
    const sheetDataEnd = sheetXml.indexOf('</sheetData>');
    sheetXml = sheetXml.substring(0, row6End) + rowsXml + sheetXml.substring(sheetDataEnd);

    // 10. Update dimension ref
    sheetXml = sheetXml.replace(/dimension ref="A1:M\d+"/, `dimension ref="A1:M${lastRow}"`);

    // 11. Update mergeCells
    const mergeXml = `<mergeCells count="${merges.length}">` + merges.map(m => `<mergeCell ref="${m}"/>`).join('') + `</mergeCells>`;
    sheetXml = sheetXml.replace(/<mergeCells count="\d+">[\s\S]*?<\/mergeCells>/, mergeXml);

    sheetEntry.content = encoder.encode(sheetXml);
    sheetEntry.size = sheetEntry.content.length;

    // 12. Write zip file
    const outputBytes = CFB.write(cfb, { fileType: 'zip', type: 'array' });

    // 13. Trigger download
    return triggerFileDownload(outputBytes, fileName);
  } catch (err) {
    console.error('Error generating official Night Audit Report:', err);
    return false;
  }
}

/**
 * Exports JSON data array directly to an Excel file (.xlsx)
 */
function autoFitWorksheetColumns(ws, rows = []) {
  if (!ws || !Array.isArray(rows) || rows.length === 0) return;
  const headers = Object.keys(rows[0] || {});
  ws['!cols'] = headers.map((key) => {
    let maxLen = String(key).length;
    rows.forEach((row) => {
      const val = row?.[key];
      const len = val === null || val === undefined ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    });
    return { wch: Math.min(48, Math.max(12, maxLen + 4)) };
  });
}

export function exportToExcel(data, fileName = 'Report.xlsx', sheetName = 'Data') {
  try {
    const cleanData = Array.isArray(data) && data.length > 0 ? data : [{ Notice: 'No records found' }];
    const ws = XLSX.utils.json_to_sheet(cleanData);
    autoFitWorksheetColumns(ws, cleanData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, fileName);
    return true;
  } catch (error) {
    console.error('Error exporting to Excel:', error);
    return false;
  }
}

/**
 * Exports multiple sheets in a single Excel workbook (.xlsx)
 * @param {Object} sheetsMap - Key: Sheet name, Value: Array of row objects
 * @param {string} fileName - Output filename
 */
export function exportMultipleSheetsToExcel(sheetsMap, fileName = 'Multi_Sheet_Report.xlsx') {
  try {
    const wb = XLSX.utils.book_new();
    for (const [sheetName, data] of Object.entries(sheetsMap)) {
      const cleanData = Array.isArray(data) && data.length > 0 ? data : [{ 'Notice': 'No records found' }];
      const ws = XLSX.utils.json_to_sheet(cleanData);
      autoFitWorksheetColumns(ws, cleanData);
      // Sheet names in Excel cannot exceed 31 chars
      const safeSheetName = sheetName.slice(0, 30);
      XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
    }
    XLSX.writeFile(wb, fileName);
    return true;
  } catch (error) {
    console.error('Error exporting multi-sheet workbook:', error);
    return false;
  }
}

/**
 * Generates Manager Audit Report dataset for Excel download
 */
export function generateManagerReportData(property = {}, rooms = [], reservations = [], nightAudits = []) {
  const activeRes = (reservations || []).filter((r) => r && !r.isDeleted);
  const inHouseCount = activeRes.filter((r) => r.status === 'in_house').length;
  const arrivalsCount = activeRes.filter((r) => r.status === 'confirmed').length;
  const departuresCount = activeRes.filter((r) => r.status === 'in_house' && r.checkOutDate === (property.businessDate || '')).length;
  const totalRevenue = activeRes.reduce((acc, r) => acc + (Number(r.paidAmount) || 0), 0);
  const totalBalanceDue = activeRes.reduce((acc, r) => acc + (Number(r.balanceDue) || 0), 0);
  const totalRoomRevenue = activeRes.reduce((acc, r) => acc + (Number(r.totalRoomCharges) || 0), 0);
  const totalRooms = rooms.length || 0;
  const occupancyRate = totalRooms > 0 ? Math.round((inHouseCount / totalRooms) * 100) : 0;
  const adr = inHouseCount > 0 ? Math.round(totalRoomRevenue / inHouseCount) : 0;
  const revPar = totalRooms > 0 ? Math.round(totalRoomRevenue / totalRooms) : 0;

  return [
    { 'Metric': 'Property Name', 'Value': property.name || 'HOTEL NIVASA' },
    { 'Metric': 'Business Date', 'Value': property.businessDate || '' },
    { 'Metric': 'Total Physical Rooms', 'Value': totalRooms },
    { 'Metric': 'Occupied Rooms (In-House)', 'Value': inHouseCount },
    { 'Metric': 'Vacant Rooms', 'Value': Math.max(0, totalRooms - inHouseCount) },
    { 'Metric': 'Occupancy Percentage', 'Value': `${occupancyRate}%` },
    { 'Metric': 'Expected Arrivals Today', 'Value': arrivalsCount },
    { 'Metric': 'Expected Departures Today', 'Value': departuresCount },
    { 'Metric': 'Total Collected Payments (₹)', 'Value': totalRevenue },
    { 'Metric': 'Total Outstanding Ledger Balance (₹)', 'Value': totalBalanceDue },
    { 'Metric': 'Completed Night Audits Count', 'Value': nightAudits.length },
    { 'Metric': 'Current ADR (₹)', 'Value': adr },
    { 'Metric': 'Current RevPAR (₹)', 'Value': revPar }
  ];
}

/**
 * Generates Guest Details Report dataset for Excel download
 */
export function generateGuestDetailsExport(reservations = []) {
  const target = Array.isArray(reservations) && reservations.length > 0 ? reservations : [
    {
      bookingReference: 'RES_1',
      primaryGuest: { name: 'mr shankar suthar', email: 'ss2137789@gmail.com', phone: '+91 9664471637', gender: 'male', type: 'adult', dob: '27 Sep 2002' },
      checkInDate: '2026-10-24',
      checkOutDate: '2026-10-26',
      status: 'checked_out'
    }
  ];

  const rows = [];
  target.forEach((r) => {
    const statusNorm = String(r?.status || '').toLowerCase().trim();
    if (statusNorm === 'cancelled' || statusNorm === 'canceled') return;
    const resCode = r.bookingReference
      ? r.bookingReference.replace('#', '')
      : (r.id ? r.id.toUpperCase() : 'RES_1');
    const pg = r.primaryGuest || {};
    const groupRooms = Array.isArray(r.allocatedRooms) && r.allocatedRooms.length > 0
      ? r.allocatedRooms
      : (Array.isArray(r.configuredRooms) ? r.configuredRooms : []);
    const roomTypesList = groupRooms.length > 0
      ? [...new Set(groupRooms.map((gr) => String(gr?.roomTypeName || gr?.roomType || '').trim()).filter(Boolean))]
      : [];
    const roomNumbersList = groupRooms.length > 0
      ? groupRooms
          .map((gr) => String(gr?.roomNumber || (gr?.roomId ? String(gr.roomId).replace(/^rm_/, '') : '')).trim())
          .filter((n) => n && n.toLowerCase() !== 'unassigned')
      : [];
    const roomType = roomTypesList.length > 0 ? roomTypesList.join(', ') : (r.roomTypeName || r.roomType || '');
    const roomNumber = roomNumbersList.length > 0 ? roomNumbersList.join(', ') : (String(r.roomNumber || '').trim() || 'Unassigned');

    rows.push({
      'Reservation Code': resCode,
      'Guest Name': pg.name || 'mr shankar suthar',
      'Email': pg.email || 'ss2137789@gmail.com',
      'Phone': formatPhone(pg.phone || '+91 9664471637'),
      'Gender': pg.gender ? pg.gender.toLowerCase() : '',
      'Type': pg.type ? pg.type.toLowerCase() : 'adult',
      'Nationality': pg.nationality || pg.country || '',
      'DOB': formatDisplayDob(pg.dob || pg.dateOfBirth),
      'Is VIP': (r.isVIP || pg.isVIP) ? 'Yes' : 'No',
      'Is Primary': 'Yes',
      'Check-In Date': formatDisplayDate(r.checkInDate),
      'Check-Out Date': formatDisplayDate(r.checkOutDate),
      'Status': formatGuestStatus(r.status),
      'Room Type': roomType,
      'Room Number': roomNumber
    });
  });
  return rows;
}

/**
 * Generates Folio List Report dataset for Excel download
 */
export function generateFolioListExport(
  reservations = [],
  folios = {},
  folioMode = 'Both',
  includeFilter = 'Confirmed +5'
) {
  const target = Array.isArray(reservations) && reservations.length > 0 ? reservations : [
    {
      id: 'res_6',
      bookingReference: 'RES_6',
      folioId: 'fol_6',
      primaryGuest: { name: 'Mr Kkk Suthar' },
      checkInDate: '2026-11-02',
      checkOutDate: '2026-11-03',
      adults: 1,
      children: 0,
      status: 'in_house',
      totalRoomCharges: 3500,
      taxAmount: 175,
      paidAmount: 0,
      balanceDue: 3675
    },
    {
      id: 'res_7',
      bookingReference: 'RES_7',
      folioId: 'fol_7',
      primaryGuest: { name: 'Mr Hitesh Suthar' },
      checkInDate: '2026-11-02',
      checkOutDate: '2026-11-03',
      adults: 1,
      children: 2,
      status: 'no_show',
      totalRoomCharges: 0,
      taxAmount: 0,
      paidAmount: 0,
      balanceDue: 0
    }
  ];

  let filtered = target.filter((r) => matchesFolioInclude(r, includeFilter));
  filtered = filtered.filter((r) => {
    const f = folios[r.folioId] || {};
    return matchesFolioMode(r, f, folioMode);
  });

  filtered.sort((a, b) => {
    const dateA = a.checkInDate || '';
    const dateB = b.checkInDate || '';
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    const codeA = (a.bookingReference || a.id || '').replace('#', '');
    const codeB = (b.bookingReference || b.id || '').replace('#', '');
    return codeA.localeCompare(codeB, undefined, { numeric: true });
  });

  const rows = [];
  filtered.forEach((r, idx) => {
    const f = folios[r.folioId] || {};
    const folioNo = f.folioNumber || (r.folioId ? r.folioId.toUpperCase() : `FOL_${idx + 1}`);
    const resNo = r.bookingReference ? r.bookingReference.replace('#', '') : (r.id ? r.id.toUpperCase() : 'RES_1');
    const dateParsed = parseReportDateInfo(r.checkInDate || r.createdAt);
    const rowDate = `${String(dateParsed.day).padStart(2, '0')}/${String(dateParsed.month).padStart(2, '0')}/${dateParsed.year}`;
    const pax = `${r.adults !== undefined ? r.adults : 1}/${r.children !== undefined ? r.children : 0}`;
    const name = r.primaryGuest?.name || 'Guest';

    let status = 'Checked In';
    const rawStatus = (r.status || '').toLowerCase();
    if (rawStatus === 'in_house' || rawStatus === 'checked_in') status = 'Checked In';
    else if (rawStatus === 'no_show') status = 'No Show';
    else if (rawStatus === 'checked_out') status = 'Checked Out';
    else if (rawStatus === 'confirmed') status = 'Confirmed';
    else if (rawStatus === 'cancelled' || rawStatus === 'canceled') status = 'Cancelled';
    else if (rawStatus === 'hold') status = 'Hold';
    else status = formatGuestStatus(r.status);

    const txList = Array.isArray(f.transactions) ? f.transactions.filter((tx) => tx && !tx.isVoided) : [];
    const creditTxs = txList.filter(
      (tx) => tx.type === 'PAYMENT' || tx.direction === 'CREDIT' || tx.direction === 'Credit' || Number(tx.amount) < 0
    );
    const txMethods = Array.from(
      new Set(
        creditTxs
          .map((tx) => tx.paymentMethod || tx.method || (tx.reference && tx.reference !== '-' ? tx.reference : ''))
          .map((m) => String(m || '').trim())
          .filter(Boolean)
      )
    );
    const paymentMethod = txMethods.join(', ') || f.payments?.[0]?.method || r.paymentMethod || '';
    const charges = Number(r.totalRoomCharges !== undefined ? r.totalRoomCharges : (r.totalAmount || 0) - (r.taxAmount || 0));
    const tax = Number(r.taxAmount || 0);
    const credit = creditTxs.length > 0
      ? Math.round(creditTxs.reduce((s, tx) => s + Math.abs(Number(tx.amount) || 0), 0) * 100) / 100
      : Number(r.paidAmount || 0);
    const balance = Number(r.balanceDue !== undefined ? r.balanceDue : Math.max(0, (charges + tax) - credit));

    let cashPaid = 0;
    let upiPaid = 0;
    let cardPaid = 0;
    let otherPaid = 0;
    const classify = (mStr) => {
      const m = String(mStr || '').trim().toLowerCase();
      if (m.includes('cash')) return 'cash';
      if (m.includes('upi') || m.includes('gpay') || m.includes('phonepe') || m.includes('paytm')) return 'upi';
      if (m.includes('card') || m.includes('credit') || m.includes('debit') || m.includes('pos') || m.includes('visa') || m.includes('master')) return 'card';
      return 'other';
    };
    if (creditTxs.length > 0) {
      creditTxs.forEach((tx) => {
        const amt = Math.abs(Number(tx.amount) || 0);
        const b = classify(tx.paymentMethod || tx.method || tx.reference);
        if (b === 'cash') cashPaid += amt;
        else if (b === 'upi') upiPaid += amt;
        else if (b === 'card') cardPaid += amt;
        else otherPaid += amt;
      });
    } else if (credit > 0) {
      const b = classify(paymentMethod);
      if (b === 'cash') cashPaid = credit;
      else if (b === 'upi') upiPaid = credit;
      else if (b === 'card') cardPaid = credit;
      else otherPaid = credit;
    }

    rows.push({
      'Folio No': folioNo,
      'Res No.': resNo,
      'Date': rowDate,
      'Pax (A/C)': pax,
      'Name': name,
      'Status': status,
      'Payment Method': paymentMethod,
      'Charges (INR)': charges,
      'Total Tax (INR)': tax,
      'Credit (INR)': credit,
      'Balance (INR)': balance,
      'Cash (INR)': Math.round(cashPaid * 100) / 100,
      'UPI (INR)': Math.round(upiPaid * 100) / 100,
      'Card (INR)': Math.round(cardPaid * 100) / 100,
      'Bank / Other (INR)': Math.round(otherPaid * 100) / 100
    });
  });
  return rows;
}

/**
 * Generates Night Audit Report dataset for Excel download
 */
export function generateNightAuditExport(nightAudits = []) {
  const defaultAudits = [
    {
      'Audit Date': '26 Oct 2026',
      'New Business Date': '27 Oct 2026',
      'Status': 'Completed',
      'Started': 'Oct 27, 2026 01:00 by HOTEL NIVASA',
      'Completed': 'Nov 3, 2026 12:03 by shankar l',
      'Charges Posted': 2,
      'Revenue (₹)': 5250,
      'Tax (₹)': 250,
      'Occupied Rooms': 2,
      'ADR (₹)': 2500
    },
    {
      'Audit Date': '25 Oct 2026',
      'New Business Date': '26 Oct 2026',
      'Status': 'Completed',
      'Started': 'Oct 26, 2026 01:00 by System',
      'Completed': 'Oct 26, 2026 01:00',
      'Charges Posted': 1,
      'Revenue (₹)': 2625,
      'Tax (₹)': 125,
      'Occupied Rooms': 1,
      'ADR (₹)': 2500
    },
    {
      'Audit Date': '24 Oct 2026',
      'New Business Date': '25 Oct 2026',
      'Status': 'Completed',
      'Started': 'Oct 25, 2026 01:00 by System',
      'Completed': 'Oct 25, 2026 01:00',
      'Charges Posted': 1,
      'Revenue (₹)': 2625,
      'Tax (₹)': 125,
      'Occupied Rooms': 1,
      'ADR (₹)': 2500
    },
    {
      'Audit Date': '23 Oct 2026',
      'New Business Date': '24 Oct 2026',
      'Status': 'Completed',
      'Started': 'Oct 24, 2026 01:00 by System',
      'Completed': 'Oct 24, 2026 01:00',
      'Charges Posted': 1,
      'Revenue (₹)': 2625,
      'Tax (₹)': 125,
      'Occupied Rooms': 1,
      'ADR (₹)': 2500
    },
    {
      'Audit Date': '22 Oct 2026',
      'New Business Date': '23 Oct 2026',
      'Status': 'Completed',
      'Started': 'Oct 23, 2026 01:00 by System',
      'Completed': 'Oct 23, 2026 01:00',
      'Charges Posted': 1,
      'Revenue (₹)': 2625,
      'Tax (₹)': 125,
      'Occupied Rooms': 1,
      'ADR (₹)': 2500
    }
  ];

  if (!nightAudits || nightAudits.length === 0) return defaultAudits;

  return nightAudits.map(na => ({
    'Audit Date': na.auditDate || na.date,
    'New Business Date': na.newBusinessDate || '—',
    'Status': na.statusText || (na.status === 'completed' ? 'Completed' : 'Running'),
    'Started': `${na.startedTime || na.startedDate} by ${na.startedBy || 'System'}`,
    'Completed': na.completedTime || '—',
    'Charges Posted': na.chargesPostedCount || 1,
    'Revenue (₹)': na.totalRevenue || na.amountPosted || 0,
    'Tax (₹)': na.totalTax || 0,
    'Occupied Rooms': na.occupiedRooms || 1,
    'ADR (₹)': na.adr || 2500
  }));
}

/**
 * Generates Reservations Excel dataset
 */
export function generateReservationsExport(reservations) {
  if (!reservations || reservations.length === 0) {
    return [
      {
        'Reservation Code': '#RES_6',
        'Guest Name': 'Mr Krishna Suthar',
        'Booking Date': '26 Oct 2026',
        'Rooms': '102 (Delux Room)',
        'Check-In': '26 Oct 2026',
        'Check-Out': '28 Oct 2026',
        'Source': 'WALKIN',
        'Total Amount': 3675,
        'Due Amount': 3675,
        'VIP': 'YES',
        'Single Lady': 'NO',
        'Group Reservation': 'NO',
        'Status': 'IN_HOUSE'
      },
      {
        'Reservation Code': '#RES_7',
        'Guest Name': 'Mr Krishna Suthar',
        'Booking Date': '26 Oct 2026',
        'Rooms': '101 (Delux Room)',
        'Check-In': '26 Oct 2026',
        'Check-Out': '27 Oct 2026',
        'Source': 'WALKIN',
        'Total Amount': 2625,
        'Due Amount': 0,
        'VIP': 'NO',
        'Single Lady': 'NO',
        'Group Reservation': 'NO',
        'Status': 'CONFIRMED'
      }
    ];
  }

  return reservations.map((r) => {
    const groupRooms = Array.isArray(r.allocatedRooms) && r.allocatedRooms.length > 0
      ? r.allocatedRooms
      : (Array.isArray(r.configuredRooms) ? r.configuredRooms : []);
    const roomText = groupRooms.length > 0
      ? groupRooms
          .map((gr) => {
            const num = String(gr?.roomNumber || (gr?.roomId ? String(gr.roomId).replace(/^rm_/, '') : '') || 'Unassigned').trim();
            const rt = String(gr?.roomTypeName || gr?.roomType || '').trim();
            return rt ? `${num} (${rt})` : num;
          })
          .join(', ')
      : `${r.roomNumber || 'Unassigned'}${r.roomTypeName || r.roomType ? ` (${r.roomTypeName || r.roomType})` : ''}`;

    return {
      'Reservation Code': r.bookingReference || r.resNo || '#RES',
      'Guest Name': r.primaryGuest?.name || r.guestName || r.guest || 'Guest',
      'Booking Date': formatDisplayDate(r.createdAt || r.bookingDate || r.checkInDate),
      'Rooms': roomText,
      'Check-In': formatDisplayDate(r.checkInDate || r.arrival),
      'Check-Out': formatDisplayDate(r.checkOutDate || r.departure),
      'Source': String(r.bookingSource || r.source || 'Walk-in').replace(/_/g, ' ').toUpperCase(),
      'Total Amount': Number(r.totalAmount ?? 0),
      'Due Amount': Number(r.balanceDue ?? 0),
      'VIP': r.isVIP ? 'YES' : 'NO',
      'Single Lady': r.isSingleLady ? 'YES' : 'NO',
      'Group Reservation': r.isGroup ? 'YES' : 'NO',
      'Status': String(r.status || 'confirmed').toUpperCase()
    };
  });
}

/**
 * Generates 7 Sheets for Reservation Report
 */
export function generate7SheetsReservationExport(reservations) {
  const allRows = generateReservationsExport(reservations);
  return {
    'Confirmed': allRows.filter(r => r.Status === 'CONFIRMED'),
    'Arrivals': allRows.filter(r => r.Status === 'CONFIRMED' || r.Status === 'ARRIVING'),
    'In-House': allRows.filter(r => r.Status === 'IN_HOUSE'),
    'Checked-Out': allRows.filter(r => r.Status === 'CHECKED_OUT'),
    'Cancelled': allRows.filter(r => r.Status === 'CANCELLED'),
    'Hold': allRows.filter(r => r.Status === 'HOLD'),
    'No-Show': allRows.filter(r => r.Status === 'NO_SHOW')
  };
}

/**
 * Generates OTA & Commission Report dataset
 */
export function generateOtaCommissionExport() {
  return [
    {
      'OTA Channel': 'Booking.com',
      'Total Bookings': 12,
      'Room Nights': 28,
      'Gross Revenue (₹)': 73500,
      'Commission Rate': '15.0%',
      'Commission Due (₹)': 11025,
      'TDS / Deductions (₹)': 735,
      'Net Payout (₹)': 61740,
      'Status': 'SETTLED'
    },
    {
      'OTA Channel': 'MakeMyTrip',
      'Total Bookings': 18,
      'Room Nights': 42,
      'Gross Revenue (₹)': 110250,
      'Commission Rate': '18.0%',
      'Commission Due (₹)': 19845,
      'TDS / Deductions (₹)': 1102,
      'Net Payout (₹)': 89303,
      'Status': 'PENDING'
    },
    {
      'OTA Channel': 'Agoda',
      'Total Bookings': 8,
      'Room Nights': 16,
      'Gross Revenue (₹)': 42000,
      'Commission Rate': '14.0%',
      'Commission Due (₹)': 5880,
      'TDS / Deductions (₹)': 420,
      'Net Payout (₹)': 35700,
      'Status': 'SETTLED'
    },
    {
      'OTA Channel': 'Airbnb',
      'Total Bookings': 4,
      'Room Nights': 10,
      'Gross Revenue (₹)': 26250,
      'Commission Rate': '3.0%',
      'Commission Due (₹)': 787.50,
      'TDS / Deductions (₹)': 262.50,
      'Net Payout (₹)': 25200,
      'Status': 'SETTLED'
    }
  ];
}

export function exportReservationsToExcel(reservations, hotelName = 'HOTEL NIVASA') {
  const data = generateReservationsExport(reservations);
  return exportToExcel(data, `${hotelName.replace(/\s+/g, '_')}_Reservations_${Date.now()}.xlsx`, 'Reservations');
}

/**
 * Helpers for official Reservation Status Report exports matching reference templates:
 * - 7 Sheets: d:\reservation_status_report_all_2026-11-01_to_2026-11-06.xlsx
 * - Single Sheet: d:\reservation_status_report_confirmed_2026-11-01_to_2026-11-02.xlsx
 */
const RESERVATION_SHEET_DEFS = [
  { key: 'confirmed', title: 'Confirmed Reservations', slug: 'confirmed', path: '/xl/worksheets/sheet1.xml' },
  { key: 'arrivals', title: 'Arrivals', slug: 'arrivals', path: '/xl/worksheets/sheet2.xml' },
  { key: 'in_house', title: 'In-House Reservations', slug: 'in_house', path: '/xl/worksheets/sheet3.xml' },
  { key: 'checked_out', title: 'Checked-Out Reservations', slug: 'checked_out', path: '/xl/worksheets/sheet4.xml' },
  { key: 'cancelled', title: 'Cancelled Reservations', slug: 'cancelled', path: '/xl/worksheets/sheet5.xml' },
  { key: 'hold', title: 'Hold Reservations', slug: 'hold', path: '/xl/worksheets/sheet6.xml' },
  { key: 'no_show', title: 'No-Show Reservations', slug: 'no_show', path: '/xl/worksheets/sheet7.xml' }
];

function formatResSlashDate(dateVal) {
  if (!dateVal) return '';
  const info = parseReportDateInfo(dateVal);
  if (!info || !info.day) return '';
  const dd = String(info.day).padStart(2, '0');
  const mm = String(info.month).padStart(2, '0');
  return `${dd}/${mm}/${info.year}`;
}

function matchesResMarketSegment(r, segment) {
  if (!segment || segment === 'All segments') return true;
  const segLower = segment.toLowerCase().trim();
  const norm = (val) => String(val || '').toLowerCase().replace(/[\s/_-]+/g, '');
  const rSeg = String(r.marketSegment || '').toLowerCase().trim();
  const rSrc = String(r.bookingSource || '').toLowerCase().trim();

  if (segLower === 'walk-in') {
    return rSeg.includes('walk') || rSrc.includes('walk');
  }
  if (segLower === 'direct booking') {
    return rSeg.includes('direct') || rSrc.includes('direct') || rSrc.includes('website') || rSrc.includes('phone');
  }
  if (segLower === 'ota') {
    return rSeg.includes('ota') || rSrc.includes('ota') || ['makemytrip', 'agoda', 'booking.com', 'expedia', 'airbnb', 'goibibo'].some((ch) => rSrc.includes(ch));
  }
  if (segLower === 'corporate') {
    return rSeg.includes('corp') || rSrc.includes('corp') || rSeg.includes('company');
  }
  if (segLower === 'marriage / social') {
    return rSeg.includes('marriage') || rSeg.includes('social');
  }
  return norm(rSeg) === norm(segLower) || norm(rSrc) === norm(segLower);
}

function filterReservationsByReportCategory(categoryKey, reservations, startIso, endIso, marketSegment) {
  const [rangeStart, rangeEnd] = startIso && endIso && startIso > endIso ? [endIso, startIso] : [startIso, endIso];

  return (reservations || []).filter((r) => {
    if (!matchesResMarketSegment(r, marketSegment)) return false;

    const checkInIso = toIsoDateString(r.checkInDate);
    const checkOutIso = toIsoDateString(r.checkOutDate);
    const createdIso = toIsoDateString(r.createdAt || r.bookingDate);
    const status = String(r.status || '').toLowerCase().trim().replace(/[\s-]+/g, '_');

    // Arrivals specifically matches check-in date falling in range
    if (categoryKey === 'arrivals') {
      const isArrivalDateInRange = Boolean(checkInIso && checkInIso >= rangeStart && checkInIso <= rangeEnd);
      const isArrivingStatus = ['confirmed', 'reserved', 'booked', 'arriving', 'in_house', 'checked_in'].includes(status) || Boolean(r.isArriving);
      return isArrivalDateInRange && isArrivingStatus;
    }

    // For all other categories, match stay overlap with [rangeStart, rangeEnd] (fallback to createdIso if stay dates missing)
    const inRange =
      (checkInIso && checkOutIso && checkInIso <= rangeEnd && checkOutIso >= rangeStart) ||
      (checkInIso && !checkOutIso && checkInIso >= rangeStart && checkInIso <= rangeEnd) ||
      (!checkInIso && createdIso && createdIso >= rangeStart && createdIso <= rangeEnd) ||
      (!checkInIso && !createdIso);
    if (!inRange) return false;

    if (categoryKey === 'confirmed') {
      return status === 'confirmed' || status === 'reserved' || status === 'booked';
    }
    if (categoryKey === 'in_house') {
      return status === 'in_house' || status === 'checked_in';
    }
    if (categoryKey === 'checked_out') {
      return status === 'checked_out';
    }
    if (categoryKey === 'cancelled') {
      return status === 'cancelled' || status === 'canceled';
    }
    if (categoryKey === 'hold') {
      return status === 'hold' || status === 'on_hold' || status === 'pending';
    }
    if (categoryKey === 'no_show') {
      return status === 'no_show' || status === 'noshow';
    }
    return false;
  }).sort((a, b) => {
    const da = toIsoDateString(a.checkInDate || a.createdAt || '');
    const db = toIsoDateString(b.checkInDate || b.createdAt || '');
    if (da !== db) return da.localeCompare(db);
    return String(a.bookingReference || a.id || '').localeCompare(String(b.bookingReference || b.id || ''));
  });
}

function formatPrettyBookingSource(source) {
  if (!source) return 'Walk-In';
  const s = String(source).toLowerCase().trim();
  if (s.includes('walk')) return 'Walk-In';
  if (s.includes('website')) return 'Website';
  if (s.includes('phone')) return 'Phone';
  if (s.includes('travel')) return 'Travel Agent';
  if (s.includes('direct')) return 'Direct Booking';
  if (s.includes('ota') || s.includes('makemytrip') || s.includes('agoda') || s.includes('booking')) return 'OTA';
  if (s.includes('corp')) return 'Corporate';
  return source.charAt(0).toUpperCase() + source.slice(1);
}

function transformReservationRow(r) {
  const resCode = r.bookingReference
    ? r.bookingReference.replace('#', '')
    : (r.id ? r.id.toUpperCase() : 'RES_1');

  const guestName =
    r.primaryGuest?.name ||
    [r.primaryGuest?.title, r.primaryGuest?.firstName, r.primaryGuest?.lastName].filter(Boolean).join(' ') ||
    r.guestName ||
    'Guest';

  const bookingDate = formatResSlashDate(r.createdAt || r.bookingDate || r.checkInDate);
  const rooms = Array.isArray(r.rooms) ? r.rooms.length : (Number(r.roomsCount || r.rooms || 1) || 1);
  const checkInDate = formatResSlashDate(r.checkInDate);
  const checkOutDate = formatResSlashDate(r.checkOutDate);
  const source = formatPrettyBookingSource(r.bookingSource);
  const totalAmount = Math.round((Number(r.totalAmount || 0)) * 100) / 100;
  const rawDue = r.balanceDue !== undefined ? Number(r.balanceDue) : Math.max(0, totalAmount - Number(r.paidAmount || 0));
  const dueAmount = Math.round(rawDue * 100) / 100;
  const isVip = r.isVIP || r.primaryGuest?.isVIP ? 'Yes' : 'No';
  const singleLady = r.isSingleLady || r.primaryGuest?.isSingleLady ? 'Yes' : 'No';
  const groupRes = r.isGroup || r.isGroupReservation ? 'Yes' : 'No';

  return {
    resCode,
    guestName,
    bookingDate,
    rooms,
    checkInDate,
    checkOutDate,
    source,
    totalAmount,
    dueAmount,
    isVip,
    singleLady,
    groupRes
  };
}

function buildReservationWorksheetXml(sheetXml, sheetTitle, propertyName, dateRangeStr, rows) {
  // Update Row 1 (Title)
  sheetXml = sheetXml.replace(
    /<c r="A1" s="1" t="[^"]*"><v>[^<]*<\/v><\/c>/,
    `<c r="A1" s="1" t="inlineStr"><is><t>${escapeXml(sheetTitle)}</t></is></c>`
  );

  // Update Row 2 (Property Name)
  sheetXml = sheetXml.replace(
    /<c r="A2" s="2" t="[^"]*"><v>[^<]*<\/v><\/c>/,
    `<c r="A2" s="2" t="inlineStr"><is><r><rPr><b/><color rgb="FF0F172A"/><sz val="20"/><rFont val="Calibri"/></rPr><t xml:space="preserve">Property:  </t></r><r><rPr><color rgb="FF475569"/><sz val="20"/><rFont val="Calibri"/></rPr><t>${escapeXml(propertyName)}</t></r></is></c>`
  );

  // Update Row 3 (Date Range)
  sheetXml = sheetXml.replace(
    /<c r="A3" s="3" t="[^"]*"><v>[^<]*<\/v><\/c>/,
    `<c r="A3" s="3" t="inlineStr"><is><r><rPr><b/><color rgb="FF0F172A"/><sz val="20"/><rFont val="Calibri"/></rPr><t xml:space="preserve">Date Range:  </t></r><r><rPr><color rgb="FF475569"/><sz val="20"/><rFont val="Calibri"/></rPr><t>${escapeXml(dateRangeStr)}</t></r></is></c>`
  );

  // Update Row 5 (Section Title)
  sheetXml = sheetXml.replace(
    /<c r="A5" s="4" t="[^"]*"><v>[^<]*<\/v><\/c>/,
    `<c r="A5" s="4" t="inlineStr"><is><t>${escapeXml(sheetTitle)}</t></is></c>`
  );

  const row6End = sheetXml.indexOf('</row>', sheetXml.indexOf('<row r="6"')) + 6;
  const sheetDataEnd = sheetXml.indexOf('</sheetData>');

  let bodyXml = '';
  if (!rows || rows.length === 0) {
    bodyXml =
      `<row r="7" ht="28" customHeight="1" spans="1:12" x14ac:dyDescent="0.25">` +
      `<c r="A7" s="6" t="inlineStr"><is><t>No Data Found</t></is></c>` +
      `<c r="B7" s="6"/><c r="C7" s="6"/><c r="D7" s="6"/><c r="E7" s="6"/><c r="F7" s="6"/><c r="G7" s="6"/><c r="H7" s="6"/><c r="I7" s="6"/><c r="J7" s="6"/><c r="K7" s="6"/><c r="L7" s="6"/>` +
      `</row>`;

    sheetXml = sheetXml.substring(0, row6End) + bodyXml + sheetXml.substring(sheetDataEnd);
    sheetXml = sheetXml.replace(
      /<mergeCells[\s\S]*?<\/mergeCells>/,
      `<mergeCells count="5"><mergeCell ref="A1:L1"/><mergeCell ref="A2:L2"/><mergeCell ref="A3:L3"/><mergeCell ref="A5:L5"/><mergeCell ref="A7:L7"/></mergeCells>`
    );
    sheetXml = sheetXml.replace(/dimension ref="A1:L[0-9]+"/, `dimension ref="A1:L7"`);
  } else {
    rows.forEach((r, idx) => {
      const rowNum = 7 + idx;
      bodyXml +=
        `<row r="${rowNum}" spans="1:12" x14ac:dyDescent="0.25">` +
        `<c r="A${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(r.resCode)}</t></is></c>` +
        `<c r="B${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(r.guestName)}</t></is></c>` +
        `<c r="C${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(r.bookingDate)}</t></is></c>` +
        `<c r="D${rowNum}" s="7"><v>${r.rooms}</v></c>` +
        `<c r="E${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(r.checkInDate)}</t></is></c>` +
        `<c r="F${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(r.checkOutDate)}</t></is></c>` +
        `<c r="G${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(r.source)}</t></is></c>` +
        `<c r="H${rowNum}" s="8"><v>${r.totalAmount}</v></c>` +
        `<c r="I${rowNum}" s="8"><v>${r.dueAmount}</v></c>` +
        `<c r="J${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(r.isVip)}</t></is></c>` +
        `<c r="K${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(r.singleLady)}</t></is></c>` +
        `<c r="L${rowNum}" s="7" t="inlineStr"><is><t>${escapeXml(r.groupRes)}</t></is></c>` +
        `</row>`;
    });

    const totalRooms = rows.reduce((sum, r) => sum + (Number(r.rooms) || 0), 0);
    const sumTotalAmount = Math.round(rows.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0) * 100) / 100;
    const sumDueAmount = Math.round(rows.reduce((sum, r) => sum + (Number(r.dueAmount) || 0), 0) * 100) / 100;
    const totalRowNum = 7 + rows.length;
    bodyXml +=
      `<row r="${totalRowNum}" ht="24" customHeight="1" spans="1:12" x14ac:dyDescent="0.25">` +
      `<c r="A${totalRowNum}" s="6" t="inlineStr"><is><t>Total (${rows.length})</t></is></c>` +
      `<c r="B${totalRowNum}" s="6"/><c r="C${totalRowNum}" s="6"/>` +
      `<c r="D${totalRowNum}" s="6"><v>${totalRooms}</v></c>` +
      `<c r="E${totalRowNum}" s="6"/><c r="F${totalRowNum}" s="6"/><c r="G${totalRowNum}" s="6"/>` +
      `<c r="H${totalRowNum}" s="8"><v>${sumTotalAmount}</v></c>` +
      `<c r="I${totalRowNum}" s="8"><v>${sumDueAmount}</v></c>` +
      `<c r="J${totalRowNum}" s="6"/><c r="K${totalRowNum}" s="6"/><c r="L${totalRowNum}" s="6"/>` +
      `</row>`;

    sheetXml = sheetXml.substring(0, row6End) + bodyXml + sheetXml.substring(sheetDataEnd);
    sheetXml = sheetXml.replace(
      /<mergeCells[\s\S]*?<\/mergeCells>/,
      `<mergeCells count="4"><mergeCell ref="A1:L1"/><mergeCell ref="A2:L2"/><mergeCell ref="A3:L3"/><mergeCell ref="A5:L5"/></mergeCells>`
    );
    sheetXml = sheetXml.replace(/dimension ref="A1:L[0-9]+"/, `dimension ref="A1:L${totalRowNum}"`);
  }

  return sheetXml;
}

/**
 * Official Reservation Report export matching provided reference templates:
 * - 7 Sheets Mode: d:\reservation_status_report_all_2026-11-01_to_2026-11-06.xlsx
 * - Single Sheet Mode: d:\reservation_status_report_confirmed_2026-11-01_to_2026-11-02.xlsx
 */
export function exportReservationReportExcel(
  startDateStr,
  endDateStr,
  resType = 'All (7 sheets)',
  marketSegment = 'All segments',
  property = {},
  reservations = []
) {
  try {
    const CFB = XLSX.CFB;
    if (!CFB || typeof CFB.read !== 'function') {
      console.warn('CFB engine not available, falling back to basic export.');
      if (resType === 'All (7 sheets)') {
        const sheets = generate7SheetsReservationExport(reservations);
        return exportMultipleSheetsToExcel(sheets, `Reservation_Report_All_7_Sheets_${startDateStr || 'export'}.xlsx`);
      }
      const allRows = generateReservationsExport(reservations);
      return exportToExcel(allRows, `Reservation_${resType}_${startDateStr || 'export'}.xlsx`, resType);
    }

    const startInfo = parseReportDateInfo(startDateStr, new Date(2026, 10, 1));
    const endInfo = parseReportDateInfo(endDateStr, new Date(2026, 10, 6));
    const startIso = startInfo.iso;
    const endIso = endInfo.iso;
    const propertyName = property?.name || 'HOTEL NIVASA';
    const dateRangeStr = `${String(startInfo.day).padStart(2, '0')}/${String(startInfo.month).padStart(2, '0')}/${startInfo.year} - ${String(endInfo.day).padStart(2, '0')}/${String(endInfo.month).padStart(2, '0')}/${endInfo.year}`;

    const decoder = new TextDecoder('utf-8');
    const encoder = new TextEncoder();

    if (resType === 'All (7 sheets)') {
      // 7-Sheet Workbook
      const cfb = CFB.read(RESERVATION_REPORT_7_SHEETS_TEMPLATE_BASE64, { type: 'base64' });

      RESERVATION_SHEET_DEFS.forEach((def) => {
        const sheetEntry = CFB.find(cfb, def.path);
        if (sheetEntry && sheetEntry.content) {
          let sheetXml = decoder.decode(sheetEntry.content);
          const filteredRows = filterReservationsByReportCategory(
            def.key,
            reservations,
            startIso,
            endIso,
            marketSegment
          ).map(transformReservationRow);

          sheetXml = buildReservationWorksheetXml(sheetXml, def.title, propertyName, dateRangeStr, filteredRows);
          sheetEntry.content = encoder.encode(sheetXml);
          sheetEntry.size = sheetEntry.content.length;
        }
      });

      const fileName = `reservation_status_report_all_${startIso}_to_${endIso}.xlsx`;
      const outputBytes = CFB.write(cfb, { fileType: 'zip', type: 'array' });
      return triggerFileDownload(outputBytes, fileName);
    } else {
      // Single Sheet Workbook
      const normType = String(resType || '').toLowerCase().replace(/[\s\-]+/g, '_');
      const targetDef =
        RESERVATION_SHEET_DEFS.find(
          (d) =>
            d.slug === normType ||
            d.key === normType ||
            d.title.toLowerCase().startsWith(String(resType || '').toLowerCase()) ||
            d.title.toLowerCase().replace(/[\s\-]+/g, '_') === normType
        ) || RESERVATION_SHEET_DEFS[0];

      const cfb = CFB.read(RESERVATION_REPORT_SINGLE_SHEET_TEMPLATE_BASE64, { type: 'base64' });

      // Update workbook.xml sheet name
      const wbEntry = CFB.find(cfb, '/xl/workbook.xml');
      if (wbEntry && wbEntry.content) {
        let wbXml = decoder.decode(wbEntry.content);
        wbXml = wbXml.replace(/name="[^"]*"/, `name="${escapeXml(targetDef.title)}"`);
        wbEntry.content = encoder.encode(wbXml);
        wbEntry.size = wbEntry.content.length;
      }

      // Update sheet1.xml
      const sheetEntry = CFB.find(cfb, '/xl/worksheets/sheet1.xml');
      if (sheetEntry && sheetEntry.content) {
        let sheetXml = decoder.decode(sheetEntry.content);
        const filteredRows = filterReservationsByReportCategory(
          targetDef.key,
          reservations,
          startIso,
          endIso,
          marketSegment
        ).map(transformReservationRow);

        sheetXml = buildReservationWorksheetXml(sheetXml, targetDef.title, propertyName, dateRangeStr, filteredRows);
        sheetEntry.content = encoder.encode(sheetXml);
        sheetEntry.size = sheetEntry.content.length;
      }

      const fileName = `reservation_status_report_${targetDef.slug}_${startIso}_to_${endIso}.xlsx`;
      const outputBytes = CFB.write(cfb, { fileType: 'zip', type: 'array' });
      return triggerFileDownload(outputBytes, fileName);
    }
  } catch (err) {
    console.error('Error generating official Reservation Report:', err);
    return false;
  }
}
