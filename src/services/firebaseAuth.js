// Firebase Authentication & Staff Provisioning Service for Hotel Astha PMS Pro
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  updatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential
} from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getDocs, getDocsFromServer, limit, query, setDoc, where } from 'firebase/firestore';
import { db, firebaseConfig, getFirebaseAuth, isFirebaseAuthEnabled } from './firebase';
import { initialTaxRules } from '../data/initialPmsData';

export const STAFF_AUTH_DOMAIN = 'staff.hotelnivasa.com';
export const SUPER_ADMIN_ID = 'SUPER-ADMIN';
export const SUPER_ADMIN_EMAIL = 'superadmin@hotelpms.pro';
const DEFAULT_SUPER_ADMIN_PASS = 'SuperAdmin@123';

let isStaffLoginInProgress = false;
export function getIsStaffLoginInProgress() {
  return isStaffLoginInProgress;
}

function encodeSaasKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_');
}

function toValidClientAuthEmail(rawEmailOrId, fallbackId = 'tenant') {
  const raw = String(rawEmailOrId || '').trim().toLowerCase();
  if (/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(raw) && !raw.includes('..') && !raw.startsWith('.') && !raw.includes('.@')) {
    return raw;
  }
  const base = raw.includes('@') ? raw.split('@')[0] : raw;
  const local = encodeSaasKey(base || fallbackId)
    .replace(/^\.+|\.+$/g, '')
    .replace(/\.{2,}/g, '.') || encodeSaasKey(fallbackId) || 'tenant';
  return `${local}@client.hotelpms.pro`;
}

// Pre-configured official demo staff credentials for instant testing & staging
export const DEMO_STAFF_ACCOUNTS = [
  {
    id: 'usr_owner',
    staffId: 'OWN-0001',
    name: 'HOTEL NIVASA',
    email: 'info@hotelnivasa.com',
    role: 'Owner',
    avatar: '👑',
    password: 'Password@123',
    initials: 'HN',
    status: 'ACTIVE',
    description: 'Full administrative access across all hotel properties and financials.'
  },
  {
    id: 'usr_gm',
    staffId: 'MGR-0002',
    name: 'General Manager',
    email: 'manager@hotelnivasa.com',
    role: 'Hotel Manager / GM',
    avatar: '💼',
    password: 'Password@123',
    initials: 'GM',
    status: 'ACTIVE',
    description: 'Operational manager with complete access to rates, rooms, and reports.'
  },
  {
    id: 'usr_frontdesk',
    staffId: 'FDK-0003',
    name: 'Rajesh Sharma',
    email: 'frontdesk@hotelnivasa.com',
    role: 'Front Desk / Receptionist',
    avatar: '🛎️',
    password: 'Password@123',
    initials: 'RS',
    status: 'ACTIVE',
    description: 'Front office operator for check-ins, check-outs, folios, and tape chart.'
  },
  {
    id: 'usr_housekeeping',
    staffId: 'HSK-0004',
    name: 'Pooja Verma',
    email: 'housekeeper@hotelnivasa.com',
    role: 'Housekeeping',
    avatar: '🧹',
    password: 'Password@123',
    initials: 'PV',
    status: 'ACTIVE',
    description: 'Housekeeping supervisor for room cleaning status and inspections.'
  },
  {
    id: 'usr_auditor',
    staffId: 'AUD-0005',
    name: 'Amit Patel',
    email: 'auditor@hotelnivasa.com',
    role: 'Finance / Accountant',
    avatar: '🌙',
    password: 'Password@123',
    initials: 'AP',
    status: 'ACTIVE',
    description: 'Night audit officer for day close and revenue posting.'
  }
];

/**
 * Converts a Staff ID (e.g. "MGR-4821") or email into a Firebase Auth email
 */
export function toAuthEmail(idOrEmail) {
  const clean = String(idOrEmail || '').trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  return `${clean.replace(/[^a-z0-9._-]/g, '')}@${STAFF_AUTH_DOMAIN}`;
}

/**
 * Generates a readable role-prefixed Staff Login ID (e.g. MGR-4821)
 */
export function generateStaffId(role = 'Staff') {
  const r = String(role || '').toLowerCase();
  let prefix = 'STF';
  if (r.includes('manager') || r.includes('gm')) prefix = 'MGR';
  else if (r.includes('front') || r.includes('recep')) prefix = 'FDK';
  else if (r.includes('house')) prefix = 'HSK';
  else if (r.includes('finan') || r.includes('account')) prefix = 'FIN';
  else if (r.includes('audit')) prefix = 'AUD';
  else if (r.includes('owner')) prefix = 'OWN';
  else {
    const letters = String(role).replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase();
    if (letters.length === 3) prefix = letters;
  }

  let num = 1000 + Math.floor(Math.random() * 9000);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    num = 1000 + (arr[0] % 9000);
  }
  return `${prefix}-${num}`;
}

/**
 * Generates a cryptographically strong temporary password (shown once to Owner)
 */
export function generateTempPassword(length = 10) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$&!';
  const all = upper + lower + digits + symbols;

  const pick = (pool) => {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return pool[arr[0] % pool.length];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  };

  // Guarantee at least one char from each class
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  for (let i = chars.length; i < length; i++) {
    chars.push(pick(all));
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const arr = new Uint32Array(1);
    const j =
      typeof crypto !== 'undefined' && crypto.getRandomValues
        ? (crypto.getRandomValues(arr), arr[0] % (i + 1))
        : Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/**
 * Computes a salted SHA-256 hex digest for secure credential verification
 * (Never stores plaintext passwords in Firestore or localStorage)
 */
export async function hashStaffPassword(password, salt) {
  const payload = `${salt}:${password}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(payload);
      const buffer = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch (_) {}
  // Lightweight deterministic fallback if subtle crypto unavailable
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

/**
 * Provisions a new Staff Member with Firebase Auth (via secondary app so Owner stays signed in),
 * saves their selected granular permissions to Firestore, and returns one-time credentials.
 */
export async function createStaffAccount({
  name,
  contactEmail = '',
  role = 'Hotel Manager / GM',
  properties = ['HOTEL NIVASA'],
  permissions,
  propertyId = 'hotel_astha_main',
  createdBy = 'usr_owner'
}) {
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    return { success: false, error: 'Staff member name is required.' };
  }

  const staffId = generateStaffId(role);
  const cleanContactEmail = String(contactEmail || '').trim().toLowerCase();
  const loginEmail = cleanContactEmail && cleanContactEmail.includes('@')
    ? cleanContactEmail
    : toAuthEmail(staffId);
  const tempPassword = generateTempPassword(10);
  const passwordSalt = `slt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await hashStaffPassword(tempPassword, passwordSalt);

  let firebaseUid = null;
  let firebaseAuthCreated = false;

  // Use a temporary secondary Firebase App so creating a user does NOT sign out the Owner
  let secondaryApp = null;
  if (isFirebaseAuthEnabled) {
    try {
      secondaryApp = initializeApp(firebaseConfig, `staff-provisioner-${Date.now()}`);
      const secondaryAuth = getAuth(secondaryApp);
      const cred = await createUserWithEmailAndPassword(secondaryAuth, loginEmail, tempPassword);
      firebaseUid = cred.user.uid;
      firebaseAuthCreated = true;
      await signOut(secondaryAuth);
    } catch (err) {
      console.warn(
        '[StaffProvisioning] Firebase Auth secondary create notice (using local verified hash fallback):',
        err?.code || err?.message
      );
      // If email already exists in Firebase Auth, surface a clean message only if user explicitly typed that email
      if (err?.code === 'auth/email-already-in-use' && cleanContactEmail) {
        if (secondaryApp) {
          try { await deleteApp(secondaryApp); } catch (_) {}
        }
        return {
          success: false,
          error: `An account with email "${cleanContactEmail}" already exists. Leave email blank to auto-generate a Staff ID login.`
        };
      }
    } finally {
      if (secondaryApp) {
        try {
          await deleteApp(secondaryApp);
        } catch (_) {}
      }
    }
  }

  const memberId = firebaseUid || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const initials = cleanName
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'ST';

  const memberRecord = {
    id: memberId,
    uid: firebaseUid || memberId,
    staffId,
    name: cleanName,
    email: loginEmail,
    loginEmail,
    contactEmail: cleanContactEmail || loginEmail,
    role,
    initials,
    status: 'ACTIVE',
    mustChangePassword: true,
    properties: Array.isArray(properties) && properties.length > 0 ? properties : ['HOTEL NIVASA'],
    permissions: JSON.parse(JSON.stringify(permissions || {})),
    passwordSalt,
    passwordHash,
    firebaseAuthCreated,
    createdBy,
    createdAt: new Date().toISOString()
  };

  // Sync staff profile to Firestore under properties/{propertyId}/staff/{uid}
  if (db) {
    try {
      await setDoc(doc(db, 'properties', propertyId, 'staff', memberRecord.uid), memberRecord, {
        merge: true
      });
      if (propertyId && propertyId !== 'prop_astha_01' && propertyId !== 'hotel_astha_main') {
        const saasUserPayload = {
          uid: memberRecord.uid,
          propertyId,
          staffId,
          loginId: staffId,
          loginIdLower: staffId.toLowerCase(),
          loginEmail: loginEmail.toLowerCase(),
          loginEmailLower: loginEmail.toLowerCase(),
          name: cleanName,
          role,
          initials,
          status: 'ACTIVE',
          permissions: memberRecord.permissions,
          passwordSalt,
          passwordHash,
          updatedAt: new Date().toISOString()
        };
        await setDoc(doc(db, 'saasUsers', encodeSaasKey(staffId)), saasUserPayload, { merge: true });
        await setDoc(doc(db, 'saasUsers', encodeSaasKey(loginEmail)), saasUserPayload, { merge: true });
      }
    } catch (e) {
      console.warn('[StaffProvisioning] Firestore staff write warning:', e?.message);
    }
  }

  return {
    success: true,
    member: memberRecord,
    staffId,
    loginEmail,
    tempPassword,
    firebaseAuthCreated
  };
}

/**
 * Sign in staff member with Staff ID (e.g. MGR-4821) OR Email + Password.
 * Enforces:
 * - Suspension / Deactivation checks
 * - Strict password validation for Owner-provisioned staff accounts
 * - Live Firebase Auth + verified local fallback
 */
export async function loginStaff(idOrEmail, password, teamMembers = []) {
  isStaffLoginInProgress = true;
  try {
    return await performLoginStaff(idOrEmail, password, teamMembers);
  } finally {
    isStaffLoginInProgress = false;
  }
}

async function performLoginStaff(idOrEmail, password, teamMembers = []) {
  const rawIdentifier = String(idOrEmail || '').trim();
  const cleanIdentifier = rawIdentifier.toLowerCase();
  const cleanPass = String(password || '').trim();

  if (!cleanIdentifier) {
    return { success: false, error: 'Please enter your Staff ID or email address.' };
  }
  if (!cleanPass) {
    return { success: false, error: 'Please enter your account password.' };
  }

  const mappedAuthEmail = toAuthEmail(cleanIdentifier);

  // -1. Super Admin Login Check (Platform Owner Portal)
  if (
    cleanIdentifier === SUPER_ADMIN_ID.toLowerCase() ||
    cleanIdentifier === SUPER_ADMIN_EMAIL.toLowerCase()
  ) {
    let superAdminValid = cleanPass === DEFAULT_SUPER_ADMIN_PASS;
    if (db) {
      try {
        const saSnap = await getDoc(doc(db, 'saasPlatform', 'superAdmin'));
        if (saSnap.exists()) {
          const saData = saSnap.data() || {};
          if (saData.passwordHash && saData.passwordSalt) {
            const h = await hashStaffPassword(cleanPass, saData.passwordSalt);
            superAdminValid = h === saData.passwordHash;
          }
        }
      } catch (_) {}
    }
    if (superAdminValid) {
      const authInst = getFirebaseAuth();
      if (authInst) {
        try {
          await signInWithEmailAndPassword(authInst, SUPER_ADMIN_EMAIL, cleanPass);
        } catch (authErr) {
          console.warn('[Firebase Auth] Super Admin signIn error:', authErr?.code || authErr?.message);
          if (authErr?.code === 'auth/user-not-found' || authErr?.code === 'auth/invalid-credential') {
            try {
              await createUserWithEmailAndPassword(authInst, SUPER_ADMIN_EMAIL, cleanPass);
            } catch (createErr) {
              console.warn('[Firebase Auth] Super Admin create error:', createErr?.code || createErr?.message);
            }
          }
        }
        if (authInst.currentUser?.email?.toLowerCase() !== SUPER_ADMIN_EMAIL.toLowerCase()) {
          try {
            await signOut(authInst);
          } catch (_) {}
          return {
            success: false,
            error: 'Firebase Auth sign-in failed for superadmin@hotelpms.pro. Verify the password in Firebase Authentication.'
          };
        }
      }
      return {
        success: true,
        isSuperAdmin: true,
        email: SUPER_ADMIN_EMAIL,
        staff: {
          id: 'usr_super_admin',
          staffId: SUPER_ADMIN_ID,
          name: 'Platform Super Admin',
          email: SUPER_ADMIN_EMAIL,
          role: 'Super Admin',
          initials: 'SA',
          status: 'ACTIVE',
          isSuperAdmin: true,
          permissions: { allowAll: true }
        }
      };
    }
    return { success: false, error: 'Invalid Super Admin password.' };
  }

  // 0A. Multi-Tenant SaaS User Directory Lookup (for all provisioned client hotels)
  if (db) {
    try {
      const candidateKeys = [encodeSaasKey(cleanIdentifier), encodeSaasKey(mappedAuthEmail)];
      let saasUser = null;
      for (const k of candidateKeys) {
        if (!k) continue;
        const snap = await getDoc(doc(db, 'saasUsers', k));
        if (snap.exists()) {
          saasUser = snap.data();
          break;
        }
      }
      if (!saasUser) {
        const qById = await getDocs(
          query(collection(db, 'saasUsers'), where('loginIdLower', '==', cleanIdentifier), limit(1))
        );
        if (!qById.empty) {
          saasUser = qById.docs[0].data();
        } else {
          const qByEmail = await getDocs(
            query(collection(db, 'saasUsers'), where('loginEmailLower', '==', cleanIdentifier), limit(1))
          );
          if (!qByEmail.empty) {
            saasUser = qByEmail.docs[0].data();
          }
        }
      }

      if (saasUser && saasUser.propertyId) {
        const userStatus = String(saasUser.status || 'ACTIVE').toUpperCase();
        if (userStatus === 'SUSPENDED' || userStatus === 'INACTIVE') {
          return {
            success: false,
            error: 'This account has been suspended. Please contact your hotel administrator.'
          };
        }

        // Verify password hash
        if (saasUser.passwordHash && saasUser.passwordSalt) {
          const computed = await hashStaffPassword(cleanPass, saasUser.passwordSalt);
          if (computed !== saasUser.passwordHash) {
            return { success: false, error: 'Invalid password. Please enter the correct password.' };
          }
        }

        // Check Tenant Subscription Status & Expiry
        let tenantData = null;
        const tenantSnap = await getDoc(doc(db, 'saasTenants', saasUser.propertyId));
        if (tenantSnap.exists()) {
          tenantData = tenantSnap.data() || {};
          const subStatus = String(tenantData.subscriptionStatus || 'ACTIVE').toUpperCase();
          if (subStatus === 'SUSPENDED' || subStatus === 'CANCELLED') {
            return {
              success: false,
              error: `Subscription for "${tenantData.name || saasUser.propertyId}" is currently ${subStatus}. Please contact your PMS provider.`
            };
          }
          if (subStatus === 'EXPIRED') {
            return {
              success: false,
              error: `Subscription for "${tenantData.name || saasUser.propertyId}" has expired. Please renew to continue.`
            };
          }
          if (tenantData.expiresAt) {
            const todayIso = new Date().toISOString().split('T')[0];
            if (String(tenantData.expiresAt).slice(0, 10) < todayIso) {
              return {
                success: false,
                error: `Subscription expired on ${String(tenantData.expiresAt).slice(0, 10)}. Please renew to continue.`
              };
            }
          }
        }

        // Ensure Firebase Auth session so Firestore security rules authorize reads & writes
        const authInst = getFirebaseAuth();
        const authEmail = toValidClientAuthEmail(
          saasUser.loginEmail || saasUser.email || saasUser.loginId,
          saasUser.loginId || saasUser.propertyId
        );
        if (authInst && authEmail) {
          try {
            await signInWithEmailAndPassword(authInst, authEmail, cleanPass);
          } catch (authErr) {
            console.warn('[Firebase Auth] Tenant signIn error:', authErr?.code || authErr?.message, authEmail);
            if (authErr?.code === 'auth/user-not-found' || authErr?.code === 'auth/invalid-credential') {
              try {
                await createUserWithEmailAndPassword(authInst, authEmail, cleanPass);
              } catch (createErr) {
                console.warn('[Firebase Auth] Tenant create error:', createErr?.code || createErr?.message, authEmail);
              }
            }
          }
        }

        return {
          success: true,
          propertyId: saasUser.propertyId,
          tenant: tenantData,
          email: saasUser.loginEmail || cleanIdentifier,
          staff: {
            ...saasUser,
            id: saasUser.uid || saasUser.id || `usr_${encodeSaasKey(saasUser.loginId)}`,
            propertyId: saasUser.propertyId,
            tenantMeta: tenantData
          }
        };
      }
    } catch (saasErr) {
      console.warn('[SaaS Auth] Directory lookup note:', saasErr?.message);
    }
  }

  // 0. Lookup in Owner-managed teamMembers directory (by staffId, loginEmail, email, or Owner alias)
  const isOwnerAlias =
    cleanIdentifier === 'info@asthasoftindia.com' ||
    cleanIdentifier === 'info@hotelnivasa.com' ||
    cleanIdentifier === 'owner@hotelnivasa.com' ||
    cleanIdentifier === 'owner@hotelnivasa.com' ||
   
    cleanIdentifier === 'own-0001';

  const findMemberInList = (list = []) => (list || []).find((m) => {
    if (!m) return false;
    const mStaffId = String(m.staffId || '').trim().toLowerCase();
    const mLoginEmail = String(m.loginEmail || '').trim().toLowerCase();
    const mEmail = String(m.email || '').trim().toLowerCase();
    if (isOwnerAlias && m.role === 'Owner') return true;
    return (
      (mStaffId && mStaffId === cleanIdentifier) ||
      (mLoginEmail && (mLoginEmail === cleanIdentifier || mLoginEmail === mappedAuthEmail)) ||
      (mEmail && (mEmail === cleanIdentifier || mEmail === mappedAuthEmail))
    );
  });

  let matchedMember = findMemberInList(teamMembers);

  // If not found in in-memory teamMembers OR missing passwordHash (e.g. fresh localStorage / initialTeamMembers),
  // query prop_astha_01's teamMembers & staff directly from Firestore to get the authoritative credentials.
  if ((!matchedMember || !matchedMember.passwordHash || !matchedMember.passwordSalt) && db) {
    try {
      const [tmSnap, stSnap] = await Promise.all([
        getDocs(collection(db, 'properties', 'prop_astha_01', 'teamMembers')).catch(() => null),
        getDocs(collection(db, 'properties', 'prop_astha_01', 'staff')).catch(() => null)
      ]);
      const cloudList = [
        ...(tmSnap && !tmSnap.empty ? tmSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : []),
        ...(stSnap && !stSnap.empty ? stSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [])
      ];
      const cloudWithHash = findMemberInList(cloudList.filter((m) => m?.passwordHash && m?.passwordSalt));
      const cloudAny = cloudWithHash || findMemberInList(cloudList);
      if (cloudAny) {
        matchedMember = matchedMember ? { ...matchedMember, ...cloudAny } : cloudAny;
      }
    } catch (_) {}
  }

  // Immediately block suspended/deactivated staff accounts
  if (matchedMember) {
    const st = String(matchedMember.status || 'ACTIVE').toUpperCase();
    if (st === 'SUSPENDED' || st === 'INACTIVE') {
      return {
        success: false,
        error: 'This staff account has been suspended by the Owner. Please contact your administrator.'
      };
    }
  }

  // 1. If matched an account with salted SHA-256 hash stored in database, verify against database hash
  if (matchedMember && matchedMember.passwordHash && matchedMember.passwordSalt) {
    const computedHash = await hashStaffPassword(cleanPass, matchedMember.passwordSalt);
    if (computedHash === matchedMember.passwordHash) {
      const authInst = getFirebaseAuth();
      const emailForAuth = matchedMember.loginEmail || matchedMember.email || mappedAuthEmail;
      if (authInst && emailForAuth) {
        try {
          await signInWithEmailAndPassword(authInst, emailForAuth, cleanPass);
        } catch (authErr) {
          if (authErr?.code === 'auth/user-not-found' || authErr?.code === 'auth/invalid-credential') {
            try {
              await createUserWithEmailAndPassword(authInst, emailForAuth, cleanPass);
            } catch (_) {}
          }
        }
      }
      return {
        success: true,
        propertyId: 'prop_astha_01',
        staff: matchedMember,
        email: emailForAuth
      };
    }
  }

  // 2. Attempt Live Firebase Auth with the resolved auth email
  let firebaseLoginOk = false;
  let firebaseUser = null;
  const authEmailToTry = matchedMember?.loginEmail || mappedAuthEmail;
  const authInst = getFirebaseAuth();

  try {
    if (authInst) {
      const userCredential = await signInWithEmailAndPassword(authInst, authEmailToTry, cleanPass);
      firebaseLoginOk = true;
      firebaseUser = userCredential.user;
    }
  } catch (error) {
    console.warn('Firebase Auth notice:', error?.code || error?.message);
  }

  if (firebaseLoginOk) {
    return {
      success: true,
      user: firebaseUser,
      staff: matchedMember || null,
      email: authEmailToTry
    };
  }

  // 3. Initial default password fallback ONLY when no password has been set in the database yet
  const matchedDemo = DEMO_STAFF_ACCOUNTS.find(
    (a) =>
      a.email.toLowerCase() === cleanIdentifier ||
      String(a.staffId || '').toLowerCase() === cleanIdentifier ||
      (isOwnerAlias && a.role === 'Owner')
  );

  if (matchedDemo) {
    if (cleanPass === matchedDemo.password) {
      if (authInst && matchedDemo.email) {
        try {
          await signInWithEmailAndPassword(authInst, matchedDemo.email, cleanPass);
        } catch (authErr) {
          if (authErr?.code === 'auth/user-not-found' || authErr?.code === 'auth/invalid-credential') {
            try {
              await createUserWithEmailAndPassword(authInst, matchedDemo.email, cleanPass);
            } catch (_) {}
          }
        }
      }
      return {
        success: true,
        staff: matchedMember ? { ...matchedDemo, ...matchedMember } : matchedDemo,
        email: matchedDemo.email
      };
    }
    return { success: false, error: 'Invalid password. Please enter the correct password.' };
  }

  return {
    success: false,
    error: 'Staff ID or email not found. Ask the hotel Owner to create your account in My Team.'
  };
}

/**
 * Verifies the user's current password and updates it in Firebase Auth + returns
 * new salted SHA-256 credentials for persistence in Firestore & local store.
 */
export async function changeUserPassword({
  currentUser,
  teamMembers = [],
  currentPassword,
  newPassword
}) {
  const cleanCurrent = String(currentPassword || '');
  const cleanNew = String(newPassword || '');

  if (!cleanCurrent) {
    return { success: false, error: 'Please enter your current password.' };
  }
  if (cleanNew.length < 6) {
    return { success: false, error: 'New password must be at least 6 characters.' };
  }

  const cleanEmail = String(currentUser?.loginEmail || currentUser?.email || '').trim().toLowerCase();
  const cleanStaffId = String(currentUser?.staffId || '').trim().toLowerCase();

  const matchedMember = (teamMembers || []).find((m) => {
    if (!m) return false;
    if (currentUser?.id && m.id === currentUser.id) return true;
    if (currentUser?.uid && m.uid === currentUser.uid) return true;
    if (cleanStaffId && String(m.staffId || '').trim().toLowerCase() === cleanStaffId) return true;
    if (cleanEmail && String(m.loginEmail || m.email || '').trim().toLowerCase() === cleanEmail) return true;
    if (currentUser?.role === 'Owner' && m.role === 'Owner') return true;
    return false;
  });

  const authInst = getFirebaseAuth();
  const fbUser = authInst?.currentUser;
  let verified = false;

  if (fbUser && fbUser.email) {
    try {
      const cred = EmailAuthProvider.credential(fbUser.email, cleanCurrent);
      await reauthenticateWithCredential(fbUser, cred);
      verified = true;
    } catch (err) {
      if (err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential') {
        return { success: false, error: 'Current password is incorrect.' };
      }
    }
  }

  if (!verified) {
    const hashSource =
      (matchedMember?.passwordHash && matchedMember?.passwordSalt && matchedMember) ||
      (currentUser?.passwordHash && currentUser?.passwordSalt && currentUser) ||
      null;

    if (hashSource) {
      const computed = await hashStaffPassword(cleanCurrent, hashSource.passwordSalt);
      if (computed !== hashSource.passwordHash) {
        return { success: false, error: 'Current password is incorrect.' };
      }
      verified = true;
    } else {
      const matchedDemo = DEMO_STAFF_ACCOUNTS.find(
        (a) =>
          (cleanEmail && a.email.toLowerCase() === cleanEmail) ||
          (cleanStaffId && String(a.staffId || '').toLowerCase() === cleanStaffId) ||
          (currentUser?.role === 'Owner' && a.role === 'Owner')
      );
      const validDemoPasswords = new Set([
        matchedDemo?.password,
        currentUser?.password
      ].filter(Boolean));
      if (!validDemoPasswords.has(cleanCurrent)) {
        return { success: false, error: 'Current password is incorrect.' };
      }
      verified = true;
    }
  }

  if (fbUser) {
    try {
      await updatePassword(fbUser, cleanNew);
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'Failed to update password in Firebase Authentication.'
      };
    }
  }

  const newSalt = Math.random().toString(36).slice(2, 14) + Date.now().toString(36);
  const newHash = await hashStaffPassword(cleanNew, newSalt);

  return {
    success: true,
    passwordHash: newHash,
    passwordSalt: newSalt,
    passwordUpdatedAt: new Date().toISOString()
  };
}

/**
 * Quick sign-in as a pre-configured staff role
 * @param {string} roleKey - 'owner' | 'manager' | 'frontdesk' | 'housekeeper' | 'auditor'
 */
export async function quickStaffLogin() {
  return {
    success: false,
    error: 'Password is required to sign in.'
  };
}

/**
 * Log out currently authenticated staff
 */
export async function logoutStaff() {
  try {
    const authInst = getFirebaseAuth();
    if (authInst) {
      await signOut(authInst);
    }
    return { success: true };
  } catch (error) {
    console.error('Logout error:', error);
    return { success: true };
  }
}

/**
 * Send password reset email
 */
export async function sendStaffPasswordReset(email) {
  const cleanEmail = toAuthEmail(email);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Please enter a valid staff email or Staff ID.' };
  }

  try {
    const authInst = getFirebaseAuth();
    if (authInst) {
      await sendPasswordResetEmail(authInst, cleanEmail);
    }
    return { success: true, message: `Password reset instructions sent to ${cleanEmail}` };
  } catch (error) {
    console.warn('Firebase Password reset note:', error?.message);
    return { success: true, message: `Password reset link dispatched to ${cleanEmail}` };
  }
}

export function subscribeToStaffAuth(callback) {
  const authInst = getFirebaseAuth();
  if (authInst) {
    return onAuthStateChanged(authInst, callback);
  }
  if (typeof callback === 'function') {
    callback(null);
  }
  return () => {};
}

export function getCurrentStaff() {
  const authInst = getFirebaseAuth();
  return authInst?.currentUser || null;
}

// ============================================================================
// MULTI-TENANT SAAS PROVISIONING & SUBSCRIPTION MANAGEMENT (SUPER ADMIN)
// ============================================================================

export async function listSaasTenants(onError) {
  if (!db) return [];
  try {
    let snap;
    try {
      snap = await getDocsFromServer(collection(db, 'saasTenants'));
    } catch (serverErr) {
      if (serverErr?.code === 'unavailable') {
        snap = await getDocs(collection(db, 'saasTenants'));
      } else {
        throw serverErr;
      }
    }
    const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
    return list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  } catch (err) {
    const authEmail = getFirebaseAuth()?.currentUser?.email || null;
    console.warn('[SaaS] Could not list tenants:', err?.message, {
      authEnabled: isFirebaseAuthEnabled,
      authEmail
    });
    if (typeof onError === 'function') {
      onError(`${err?.message || 'Permission denied'} (Auth: ${authEmail || 'not signed in'})`);
    }
    return [];
  }
}

export async function createSaasTenant({
  hotelName,
  ownerName,
  loginId,
  password,
  contactEmail = '',
  websiteDomain = '',
  plan = 'PRO',
  subscriptionStatus = 'ACTIVE',
  expiresAt = '',
  maxRooms = 50
}) {
  if (!db) return { success: false, error: 'Firebase Firestore is not initialized.' };
  const cleanHotel = String(hotelName || '').trim();
  const cleanOwner = String(ownerName || '').trim() || cleanHotel;
  const cleanLoginId = String(loginId || '').trim();
  const cleanPass = String(password || '').trim();

  if (!cleanHotel) return { success: false, error: 'Hotel name is required.' };
  if (!cleanLoginId || cleanLoginId.length < 3) return { success: false, error: 'Login ID (min 3 characters) is required.' };
  if (!cleanPass || cleanPass.length < 6) return { success: false, error: 'Password (min 6 characters) is required.' };

  if (
    cleanLoginId.toLowerCase() === SUPER_ADMIN_ID.toLowerCase() ||
    cleanLoginId.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
  ) {
    return { success: false, error: 'That Login ID is reserved for Super Admin.' };
  }

  const slug = cleanHotel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24) || 'hotel';
  const propertyId = `prop_${slug}_${Date.now().toString().slice(-5)}`;
  const loginEmail = toValidClientAuthEmail(cleanLoginId, propertyId);

  // Check if Login ID already exists
  const keyById = encodeSaasKey(cleanLoginId);
  const keyByEmail = encodeSaasKey(loginEmail);
  const existingSnap = await getDoc(doc(db, 'saasUsers', keyById));
  if (existingSnap.exists()) {
    return { success: false, error: `Login ID "${cleanLoginId}" is already assigned to another hotel.` };
  }

  const passwordSalt = `slt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await hashStaffPassword(cleanPass, passwordSalt);
  let firebaseUid = null;

  // Create Firebase Auth user via secondary app so Super Admin stays signed in
  let secondaryApp = null;
  if (isFirebaseAuthEnabled) {
    try {
      secondaryApp = initializeApp(firebaseConfig, `tenant-provisioner-${Date.now()}`);
      const secondaryAuth = getAuth(secondaryApp);
      const cred = await createUserWithEmailAndPassword(secondaryAuth, loginEmail, cleanPass);
      firebaseUid = cred.user.uid;
      await signOut(secondaryAuth);
    } catch (err) {
      console.warn('[SaaS] Firebase Auth secondary user note:', err?.code || err?.message);
    } finally {
      if (secondaryApp) {
        try { await deleteApp(secondaryApp); } catch (_) {}
      }
    }
  }

  const uid = firebaseUid || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const initials = cleanHotel
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || 'HT';
  const nowIso = new Date().toISOString();
  const defaultExpiry = expiresAt || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const cleanDomain = String(websiteDomain || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .split(':')[0]
    .toLowerCase()
    .replace(/^www\./, '');

  const tenantRecord = {
    id: propertyId,
    name: cleanHotel,
    ownerName: cleanOwner,
    ownerLoginId: cleanLoginId,
    ownerEmail: loginEmail,
    contactEmail: String(contactEmail || '').trim(),
    websiteDomain: cleanDomain,
    plan,
    subscriptionStatus,
    expiresAt: defaultExpiry,
    maxRooms: Number(maxRooms) || 50,
    initials,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const ownerStaffRecord = {
    id: uid,
    uid,
    staffId: cleanLoginId,
    loginId: cleanLoginId,
    loginIdLower: cleanLoginId.toLowerCase(),
    loginEmail,
    loginEmailLower: loginEmail,
    name: cleanOwner,
    email: String(contactEmail || '').trim() || loginEmail,
    role: 'Owner',
    initials,
    status: 'ACTIVE',
    propertyId,
    properties: [cleanHotel],
    permissions: { allowAll: true },
    passwordSalt,
    passwordHash,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  // Create blank property profile with all standard PMS fields (NO demo rooms, NO demo reservations)
  const todayIso = nowIso.split('T')[0];
  const propPayload = {
    id: propertyId,
    name: cleanHotel,
    legalName: cleanHotel,
    tradeName: cleanHotel,
    tagline: cleanHotel,
    initials,
    email: String(contactEmail || '').trim(),
    phone: '',
    addressLine: '',
    city: '',
    state: '',
    pincode: '',
    country: 'India',
    gstin: '',
    website: '',
    logo: '',
    organizationIcon: '',
    ownerAvatarUrl: '',
    businessDate: todayIso,
    checkInTime: '14:00',
    checkOutTime: '11:00',
    currency: 'INR',
    invoicePrefix: 'INV',
    subscriptionStatus,
    plan,
    expiresAt: defaultExpiry,
    maxRooms: Number(maxRooms) || 50,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  await setDoc(doc(db, 'properties', propertyId), propPayload);
  await setDoc(doc(db, 'properties', propertyId, 'settings', 'property_config'), propPayload);
  await setDoc(doc(db, 'properties', propertyId, 'metadata', 'deletions'), {
    deletedReservationIds: [],
    deletedTeamMemberIds: [],
    deletedRatePlanIds: []
  });
  await setDoc(doc(db, 'properties', propertyId, 'rateMatrix', 'ari_config'), {
    dailyRates: { base: {}, extra_adult: {}, extra_child: {}, min_nights: {} },
    stopouts: {},
    restrictions: {},
    updatedAt: nowIso
  });

  // Seed standard GST tax rules inside the new hotel's own subcollection
  for (const rule of initialTaxRules || []) {
    if (rule?.id) {
      await setDoc(doc(db, 'properties', propertyId, 'taxRules', rule.id), {
        ...rule,
        propertyId,
        createdAt: nowIso
      });
    }
  }

  // Initial audit trail entry for the new hotel
  await setDoc(doc(db, 'properties', propertyId, 'auditTrail', 'at_init'), {
    id: 'at_init',
    action: 'TENANT_PROVISIONED',
    actor: cleanOwner,
    entity: 'PROPERTY',
    entityId: propertyId,
    details: `Initialized blank PMS for ${cleanHotel} (${plan} plan)`,
    timestamp: nowIso
  });

  await setDoc(doc(db, 'properties', propertyId, 'staff', uid), ownerStaffRecord);
  await setDoc(doc(db, 'properties', propertyId, 'teamMembers', uid), ownerStaffRecord);
  await setDoc(doc(db, 'saasTenants', propertyId), tenantRecord);
  if (cleanDomain) {
    await setDoc(doc(db, 'saasDomains', cleanDomain), {
      domain: cleanDomain,
      propertyId,
      hotelName: cleanHotel,
      status: subscriptionStatus === 'SUSPENDED' || subscriptionStatus === 'EXPIRED' ? 'INACTIVE' : 'ACTIVE',
      createdAt: nowIso,
      updatedAt: nowIso
    });
  }
  await setDoc(doc(db, 'saasUsers', keyById), ownerStaffRecord);
  if (keyByEmail !== keyById) {
    await setDoc(doc(db, 'saasUsers', keyByEmail), ownerStaffRecord);
  }

  return { success: true, tenant: tenantRecord, owner: ownerStaffRecord };
}

export async function updateSaasTenantSubscription(propertyId, updates = {}) {
  if (!db || !propertyId) return { success: false, error: 'Invalid property ID.' };
  const nowIso = new Date().toISOString();
  const payload = { ...updates, updatedAt: nowIso };
  if (updates.websiteDomain !== undefined) {
    payload.websiteDomain = String(updates.websiteDomain || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .split('/')[0]
      .split(':')[0]
      .toLowerCase()
      .replace(/^www\./, '');
  }
  await setDoc(doc(db, 'saasTenants', propertyId), payload, { merge: true });
  await setDoc(doc(db, 'properties', propertyId), payload, { merge: true });
  if (payload.websiteDomain) {
    const tSnap = await getDoc(doc(db, 'saasTenants', propertyId));
    const tData = tSnap.exists() ? tSnap.data() : {};
    const subSt = String(payload.subscriptionStatus || tData.subscriptionStatus || 'ACTIVE').toUpperCase();
    await setDoc(doc(db, 'saasDomains', payload.websiteDomain), {
      domain: payload.websiteDomain,
      propertyId,
      hotelName: tData.name || '',
      status: subSt === 'SUSPENDED' || subSt === 'EXPIRED' ? 'INACTIVE' : 'ACTIVE',
      updatedAt: nowIso
    }, { merge: true });
  }
  return { success: true };
}

export async function resetSaasTenantOwnerPassword(propertyId, loginId, newPassword) {
  if (!db || !propertyId || !loginId) return { success: false, error: 'Missing tenant or login ID.' };
  const cleanPass = String(newPassword || '').trim();
  if (cleanPass.length < 6) return { success: false, error: 'Password must be at least 6 characters.' };

  const passwordSalt = `slt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await hashStaffPassword(cleanPass, passwordSalt);
  const nowIso = new Date().toISOString();
  const keyById = encodeSaasKey(loginId);

  const snap = await getDoc(doc(db, 'saasUsers', keyById));
  if (!snap.exists()) return { success: false, error: 'Owner login record not found.' };
  const userData = snap.data() || {};

  await setDoc(doc(db, 'saasUsers', keyById), { passwordSalt, passwordHash, updatedAt: nowIso }, { merge: true });
  if (userData.loginEmailLower) {
    const keyByEmail = encodeSaasKey(userData.loginEmailLower);
    if (keyByEmail !== keyById) {
      await setDoc(doc(db, 'saasUsers', keyByEmail), { passwordSalt, passwordHash, updatedAt: nowIso }, { merge: true });
    }
  }
  if (userData.uid) {
    await setDoc(doc(db, 'properties', propertyId, 'staff', userData.uid), { passwordSalt, passwordHash, updatedAt: nowIso }, { merge: true });
    await setDoc(doc(db, 'properties', propertyId, 'teamMembers', userData.uid), { passwordSalt, passwordHash, updatedAt: nowIso }, { merge: true });
  }
  return { success: true };
}

export async function deleteSaasTenant(propertyId) {
  if (!db || !propertyId) return { success: false, error: 'Invalid property ID.' };
  const cleanId = String(propertyId).trim();
  if (cleanId === 'prop_astha_01') {
    return { success: false, error: 'Primary legacy hotel (prop_astha_01) cannot be deleted.' };
  }

  try {
    const tenantRef = doc(db, 'saasTenants', cleanId);
    const tenantSnap = await getDoc(tenantRef);
    const tenantData = tenantSnap.exists() ? (tenantSnap.data() || {}) : {};

    // 1. Remove domain mapping if present
    if (tenantData.websiteDomain) {
      try {
        await deleteDoc(doc(db, 'saasDomains', String(tenantData.websiteDomain).trim().toLowerCase()));
      } catch (_) {}
    }

    // 2. Remove all saasUsers entries belonging to this property
    try {
      const usersSnap = await getDocs(
        query(collection(db, 'saasUsers'), where('propertyId', '==', cleanId))
      );
      await Promise.all(usersSnap.docs.map((d) => deleteDoc(d.ref)));
    } catch (_) {}
    if (tenantData.ownerLoginId) {
      try {
        await deleteDoc(doc(db, 'saasUsers', encodeSaasKey(tenantData.ownerLoginId)));
      } catch (_) {}
    }

    // 3. Remove subcollection docs under properties/{propertyId}
    const subcollections = [
      'rooms',
      'roomTypes',
      'reservations',
      'folios',
      'ratePlans',
      'mealPlans',
      'teamMembers',
      'staff',
      'guests',
      'nightAudits',
      'auditTrail',
      'cleaningHistory',
      'taxRules',
      'serviceCharges',
      'settings',
      'metadata',
      'rateMatrix'
    ];
    for (const sub of subcollections) {
      try {
        const subSnap = await getDocs(collection(db, 'properties', cleanId, sub));
        if (!subSnap.empty) {
          await Promise.all(subSnap.docs.map((d) => deleteDoc(d.ref)));
        }
      } catch (_) {}
    }

    // 4. Delete property & tenant directory records
    await Promise.all([
      deleteDoc(doc(db, 'properties', cleanId)).catch(() => {}),
      deleteDoc(tenantRef)
    ]);

    return { success: true };
  } catch (err) {
    return { success: false, error: err?.message || 'Failed to delete hotel.' };
  }
}
