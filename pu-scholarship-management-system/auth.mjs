import crypto from 'crypto';

const KEYLEN = 64;

// --- Password hashing (scrypt) ---
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, KEYLEN, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$16384$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt') return false;
  const [, n, salt, hash] = parts;
  let test;
  try {
    test = crypto.scryptSync(String(password), salt, KEYLEN, { N: Number(n) || 16384, r: 8, p: 1 });
  } catch {
    return false;
  }
  const expected = Buffer.from(hash, 'hex');
  return expected.length === test.length && crypto.timingSafeEqual(expected, test);
}

export function isHashed(stored) {
  return typeof stored === 'string' && stored.startsWith('scrypt$');
}

// --- Signed session tokens (HMAC-SHA256) ---
export function signToken(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token, secret) {
  if (!token || typeof token !== 'string' || token.indexOf('.') === -1) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expect = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function newSecret() {
  return crypto.randomBytes(32).toString('hex');
}

export function randomCode() {
  return String(crypto.randomInt(100000, 1000000));
}

// --- Login rate limiting (in-memory) ---
// Policy: 3 wrong passwords within 15 minutes locks sign-in for the rest of
// the window. The lock is per client IP + identifier, so one person mistyping
// their own password cannot lock out other users.
const failures = new Map();
export const LOCK_LIMIT = 3;
export const LOCK_WINDOW_MS = 15 * 60 * 1000;

function prune(key, windowMs) {
  const now = Date.now();
  const arr = (failures.get(key) || []).filter((t) => now - t < windowMs);
  failures.set(key, arr);
  return arr;
}

export function isBlocked(key, limit = LOCK_LIMIT, windowMs = LOCK_WINDOW_MS) {
  return prune(key, windowMs).length >= limit;
}

/** Records a failed attempt and returns the failure count within the window. */
export function recordFailure(key, windowMs = LOCK_WINDOW_MS) {
  const arr = prune(key, windowMs);
  arr.push(Date.now());
  failures.set(key, arr);
  return arr.length;
}

/** Seconds until the key drops below the limit (0 when not blocked). */
export function retryAfterSeconds(key, limit = LOCK_LIMIT, windowMs = LOCK_WINDOW_MS) {
  const arr = prune(key, windowMs);
  if (arr.length < limit) return 0;
  const oldest = arr[arr.length - limit];
  return Math.max(1, Math.ceil((oldest + windowMs - Date.now()) / 1000));
}

export function clearFailures(key) {
  failures.delete(key);
}
