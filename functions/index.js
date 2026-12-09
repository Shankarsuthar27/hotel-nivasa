// Firebase Cloud Functions for Hotel PMS Pro
// Automated Midnight Night Audit & Tariff Posting

const functions = require("firebase-functions");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.firestore();

/**
 * Scheduled Night Audit Cron Job
 * Executes automatically every day at 00:00 (Midnight IST / UTC+5:30)
 */
exports.scheduledNightAudit = functions.pubsub
  .schedule("0 0 * * *")
  .timeZone("Asia/Kolkata")
  .onRun(async (context) => {
    console.log("[NightAudit] Starting automated midnight tariff posting...");

    const propertiesSnap = await db.collection("properties").get();

    for (const propDoc of propertiesSnap.docs) {
      const propertyId = propDoc.id;
      const propertyData = propDoc.data();
      const curDate = propertyData.businessDate || new Date().toISOString().split("T")[0];

      console.log(`[NightAudit] Processing property: ${propertyId} for operational date: ${curDate}`);

      // Query active in-house reservations
      const inHouseSnap = await db
        .collection("properties")
        .doc(propertyId)
        .collection("reservations")
        .where("status", "==", "in_house")
        .get();

      let totalPostedRevenue = 0;
      let totalTax = 0;
      const chargesLog = [];

      for (const resDoc of inHouseSnap.docs) {
        const res = resDoc.data();
        const baseRate = Number(res.baseRatePerNight) || 2500;
        
        // Indian GST Slab: 12% if < ₹7500, 18% if >= ₹7500
        const isHighTariff = baseRate >= 7500;
        const gstRate = isHighTariff ? 0.18 : 0.12;
        const taxAmount = Math.round(baseRate * gstRate);

        totalPostedRevenue += baseRate;
        totalTax += taxAmount;

        const folioRef = db
          .collection("properties")
          .doc(propertyId)
          .collection("folios")
          .doc(res.folioId);

        const folioSnap = await folioRef.get();
        if (folioSnap.exists) {
          const folioData = folioSnap.data();
          const txList = folioData.transactions || [];

          const newNightlyTx = {
            id: `tx_audit_${Date.now()}_${resDoc.id}`,
            date: curDate,
            category: "Room (Room Rent / Accommodation)",
            type: "ROOM_CHARGE",
            desc: `Automated Night Audit Tariff - Room ${res.roomNumber}`,
            voucherNumber: `AUD-${curDate.replace(/-/g, "")}`,
            amount: baseRate,
            tax: taxAmount,
            direction: "DEBIT",
            isVoided: false,
            postedAt: new Date().toISOString()
          };

          txList.push(newNightlyTx);

          await folioRef.update({
            transactions: txList,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          });

          // Update reservation balanceDue and totalAmount
          await resDoc.ref.update({
            totalAmount: admin.firestore.FieldValue.increment(baseRate + taxAmount),
            taxAmount: admin.firestore.FieldValue.increment(taxAmount),
            balanceDue: admin.firestore.FieldValue.increment(baseRate + taxAmount)
          });

          chargesLog.push({
            roomId: res.roomId,
            roomNumber: res.roomNumber,
            guestName: res.primaryGuest?.name,
            amount: baseRate,
            tax: taxAmount
          });
        }
      }

      // Advance property business date by 1 day
      const nextDateObj = new Date(curDate);
      nextDateObj.setDate(nextDateObj.getDate() + 1);
      const nextDate = nextDateObj.toISOString().split("T")[0];

      await propDoc.ref.update({
        businessDate: nextDate,
        lastNightAuditAt: admin.firestore.FieldValue.serverTimestamp()
      });

      // Record Night Audit summary log
      await db
        .collection("properties")
        .doc(propertyId)
        .collection("nightAudits")
        .doc(`na_${curDate.replace(/-/g, "")}`)
        .set({
          auditDate: curDate,
          totalRevenue: totalPostedRevenue,
          totalTax: totalTax,
          occupiedRooms: inHouseSnap.size,
          chargesPostedCount: chargesLog.length,
          chargesLog,
          status: "COMPLETED",
          performedBy: "Automated Firebase Cloud Function",
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

      console.log(`[NightAudit] Completed for ${propertyId}: Posted ₹${totalPostedRevenue} across ${chargesLog.length} folios.`);
    }

    return null;
  });

/**
 * Resolve propertyId from explicit propertyId OR from website Origin/domain via saasDomains/{domain}.
 */
async function resolveTenantPropertyId(req) {
  const explicitId = String(
    req.query?.propertyId || req.body?.propertyId || ""
  ).trim();
  if (explicitId) return explicitId;

  const rawDomain = String(
    req.query?.domain ||
    req.body?.domain ||
    req.headers?.origin ||
    req.headers?.referer ||
    ""
  ).trim();
  if (!rawDomain) return "";

  const host = rawDomain
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split(":")[0]
    .toLowerCase()
    .replace(/^www\./, "");

  if (!host || host === "localhost" || host === "127.0.0.1") return "";

  const domainSnap = await db.collection("saasDomains").doc(host).get();
  if (domainSnap.exists) {
    const data = domainSnap.data() || {};
    if (data.status === "ACTIVE" && data.propertyId) {
      return String(data.propertyId).trim();
    }
  }
  return "";
}

/**
 * Public Website Booking Endpoint (GET hotel info + POST create reservation)
 * Strictly writes ONLY to properties/{propertyId}/reservations, folios, and auditTrail.
 */
exports.websiteBooking = functions.https.onRequest(async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, x-hotel-key");

  if (req.method === "OPTIONS") {
    return res.status(204).send("");
  }

  try {
    const propertyId = await resolveTenantPropertyId(req);
    if (!propertyId) {
      return res.status(400).json({
        success: false,
        error: "Hotel propertyId or registered website domain is required."
      });
    }

    // Verify subscription is active for SaaS tenants
    const tenantSnap = await db.collection("saasTenants").doc(propertyId).get();
    if (tenantSnap.exists) {
      const tenant = tenantSnap.data() || {};
      const subStatus = String(tenant.subscriptionStatus || "ACTIVE").toUpperCase();
      if (subStatus === "SUSPENDED" || subStatus === "CANCELLED" || subStatus === "EXPIRED") {
        return res.status(403).json({
          success: false,
          error: "Online booking is currently unavailable for this property."
        });
      }
      if (tenant.expiresAt) {
        const todayIso = new Date().toISOString().split("T")[0];
        if (String(tenant.expiresAt).slice(0, 10) < todayIso) {
          return res.status(403).json({
            success: false,
            error: "Online booking is currently unavailable for this property."
          });
        }
      }
    }

    const propRef = db.collection("properties").doc(propertyId);
    const propSnap = await propRef.get();
    if (!propSnap.exists) {
      return res.status(404).json({ success: false, error: "Hotel property not found." });
    }
    const propData = propSnap.data() || {};

    // GET: Return public hotel details and active room types + rates
    if (req.method === "GET") {
      const [rtSnap, rpSnap] = await Promise.all([
        propRef.collection("roomTypes").get(),
        propRef.collection("ratePlans").get()
      ]);

      const ratePlans = rpSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
      const roomTypes = rtSnap.docs
        .map((d) => {
          const rt = { id: d.id, ...(d.data() || {}) };
          // Resolve lowest/default nightly rate from ratePlans if available
          let defaultRate = Number(rt.baseRate || rt.rate || 0);
          let defaultPlanCode = "BASIC";
          let defaultPlanName = "Room Only";
          for (const rp of ratePlans) {
            const rtRates = rp.roomTypeRates?.[rt.id];
            if (rtRates && rtRates.isActive !== false && Number(rtRates.baseRate) > 0) {
              defaultRate = Number(rtRates.baseRate);
              defaultPlanCode = rp.code || rp.name || "BASIC";
              defaultPlanName = rp.name || rp.code || "Standard";
              break;
            }
          }
          return {
            id: rt.id,
            name: rt.name || "Room",
            code: rt.code || "",
            baseAdults: Number(rt.baseAdults) || 2,
            maxAdults: Number(rt.maxAdults) || 3,
            maxChildren: Number(rt.maxChildren) || 2,
            defaultRate: defaultRate || 2500,
            defaultPlanCode,
            defaultPlanName
          };
        })
        .filter((rt) => rt.name);

      return res.status(200).json({
        success: true,
        property: {
          id: propertyId,
          name: propData.name || propData.legalName || "Hotel",
          addressLine: propData.addressLine || "",
          city: propData.city || "",
          state: propData.state || "",
          phone: propData.phone || "",
          email: propData.email || "",
          logo: propData.logo || propData.organizationIcon || "",
          checkInTime: propData.checkInTime || "14:00",
          checkOutTime: propData.checkOutTime || "11:00",
          currency: propData.currency || "INR"
        },
        roomTypes
      });
    }

    // POST: Create a new website reservation strictly inside properties/{propertyId}
    if (req.method === "POST") {
      const body = req.body || {};
      const guestName = String(body.guestName || "").trim();
      const guestPhone = String(body.guestPhone || "").trim();
      const guestEmail = String(body.guestEmail || "").trim();
      const checkInDate = String(body.checkInDate || "").slice(0, 10);
      const checkOutDate = String(body.checkOutDate || "").slice(0, 10);
      const roomTypeId = String(body.roomTypeId || "").trim();
      const roomsCount = Math.max(1, Math.min(10, Number(body.roomsCount) || 1));
      const adults = Math.max(1, Number(body.adults) || 2);
      const children = Math.max(0, Number(body.children) || 0);
      const specialRequests = String(body.specialRequests || "").trim();

      if (!guestName || !guestPhone || !checkInDate || !checkOutDate) {
        return res.status(400).json({
          success: false,
          error: "Guest name, phone, check-in date, and check-out date are required."
        });
      }

      const d1 = new Date(`${checkInDate}T00:00:00`);
      const d2 = new Date(`${checkOutDate}T00:00:00`);
      const nights = Math.max(1, Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)));

      // Resolve room type & rate
      let roomTypeName = String(body.roomTypeName || "Standard Room").trim();
      let nightlyRate = Number(body.ratePerNight) || 2500;
      let ratePlanCode = String(body.ratePlanCode || "BASIC");
      let ratePlanName = String(body.ratePlanName || "Standard");

      if (roomTypeId) {
        const rtSnap = await propRef.collection("roomTypes").doc(roomTypeId).get();
        if (rtSnap.exists) {
          const rtData = rtSnap.data() || {};
          roomTypeName = rtData.name || roomTypeName;
          const rpSnap = await propRef.collection("ratePlans").get();
          for (const rpDoc of rpSnap.docs) {
            const rp = rpDoc.data() || {};
            const rtRates = rp.roomTypeRates?.[roomTypeId];
            if (rtRates && rtRates.isActive !== false && Number(rtRates.baseRate) > 0) {
              nightlyRate = Number(rtRates.baseRate);
              ratePlanCode = rp.code || ratePlanCode;
              ratePlanName = rp.name || ratePlanName;
              break;
            }
          }
        }
      }

      const gstPercent = nightlyRate >= 7500 ? 18 : 5;
      const roomChargesTotal = nightlyRate * nights * roomsCount;
      const taxAmount = Math.round((roomChargesTotal * gstPercent) / 100);
      const totalAmount = roomChargesTotal + taxAmount;

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const shortCode = String(nowMs).slice(-4);
      const resId = `res_web_${nowMs}`;
      const folioId = `fol_web_${nowMs}`;
      const bookingReference = `#WEB_${shortCode}`;

      const nameParts = guestName.split(/\s+/).filter(Boolean);
      const firstName = nameParts[0] || guestName;
      const lastName = nameParts.slice(1).join(" ") || "";

      const allocatedRooms = Array.from({ length: roomsCount }, (_, idx) => ({
        id: idx + 1,
        roomTypeId,
        roomTypeName,
        ratePlanCode,
        ratePlanName,
        roomId: "",
        roomNumber: "",
        adults: idx === 0 ? adults : 1,
        children: idx === 0 ? children : 0,
        rate: nightlyRate,
        isTaxInclusive: false,
        status: "confirmed"
      }));

      const reservationDoc = {
        id: resId,
        propertyId,
        bookingReference,
        status: "confirmed",
        bookingSource: "website",
        checkInDate,
        checkOutDate,
        checkInTime: propData.checkInTime || "14:00",
        checkOutTime: propData.checkOutTime || "11:00",
        nights,
        roomsCount,
        isGroup: roomsCount > 1,
        roomId: "",
        roomNumber: "",
        roomTypeId,
        roomTypeName,
        ratePlanCode,
        ratePlanName,
        baseRatePerNight: nightlyRate,
        totalRoomCharges: roomChargesTotal,
        taxAmount,
        totalAmount,
        paidAmount: 0,
        balanceDue: totalAmount,
        adults,
        children,
        specialRequests,
        allocatedRooms,
        configuredRooms: allocatedRooms,
        folioId,
        primaryGuest: {
          title: "",
          firstName,
          lastName,
          name: guestName,
          phone: guestPhone,
          email: guestEmail,
          nationality: "India"
        },
        bookingDate: nowIso.split("T")[0],
        createdAt: nowIso,
        updatedAt: nowIso,
        auditLogs: [
          {
            id: `at_web_${nowMs}`,
            timestamp: nowIso.replace("T", " ").slice(0, 19),
            createdAtMs: nowMs,
            actor: "Website Booking",
            userName: "Website Booking",
            action: "CREATE_RESERVATION",
            entity: "RESERVATION",
            entityId: bookingReference,
            bookingReference,
            details: `Online booking received from website for ${guestName} (${roomsCount} ${roomsCount === 1 ? "Room" : "Rooms"}, ${nights} ${nights === 1 ? "Night" : "Nights"}). Total: ₹${totalAmount}`,
            meta: { actionType: "RESERVATION_CREATED", source: "website" }
          }
        ]
      };

      const folioDoc = {
        id: folioId,
        folioNumber: `FOL_WEB_${shortCode}`,
        propertyId,
        reservationId: resId,
        bookingReference,
        guestName,
        roomNumber: "",
        status: "OPEN",
        totalCharges: totalAmount,
        totalPayments: 0,
        balanceDue: totalAmount,
        transactions: [
          {
            id: `tx_web_${nowMs}`,
            date: checkInDate,
            category: "Room (Room Rent / Accommodation)",
            type: "ROOM_CHARGE",
            desc: `Website Booking Room Tariff (${roomTypeName} × ${roomsCount} × ${nights}N)`,
            voucherNumber: bookingReference.replace("#", ""),
            amount: roomChargesTotal,
            tax: taxAmount,
            direction: "DEBIT",
            isVoided: false,
            postedAt: nowIso
          }
        ],
        createdAt: nowIso,
        updatedAt: nowIso
      };

      await Promise.all([
        propRef.collection("reservations").doc(resId).set(reservationDoc),
        propRef.collection("folios").doc(folioId).set(folioDoc),
        propRef.collection("auditTrail").doc(`at_web_${nowMs}`).set(reservationDoc.auditLogs[0])
      ]);

      return res.status(201).json({
        success: true,
        propertyId,
        hotelName: propData.name || "Hotel",
        bookingReference,
        reservationId: resId,
        nights,
        totalAmount
      });
    }

    return res.status(405).json({ success: false, error: "Method not allowed" });
  } catch (err) {
    console.error("[websiteBooking] Error:", err);
    return res.status(500).json({ success: false, error: err?.message || "Internal server error" });
  }
});
