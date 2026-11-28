const { validEmail } = require('../lib/validation');

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const LOGIN_MAX_ENTRIES = 10000;
const LOGIN_MAX_ENTRIES_PER_IP = 100;
const LOGIN_CLEANUP_EVERY = 64;
const LOGIN_CLEANUP_BATCH = 64;
const INVALID_EMAIL_KEY = '<invalid-email>';
const OVERFLOW_EMAIL_KEY = '<ip-overflow>';

function positiveOption(value, fallback) {
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function normalizedIp(value) {
  if (typeof value !== 'string' || !value.trim()) return 'unknown';
  return value.trim().slice(0, 128);
}

function normalizedEmail(value) {
  return validEmail(value) || INVALID_EMAIL_KEY;
}

function createLoginRateLimit({
  windowMs = LOGIN_WINDOW_MS,
  maxFailures = LOGIN_MAX_FAILURES,
  maxEntries = LOGIN_MAX_ENTRIES,
  maxEntriesPerIp = LOGIN_MAX_ENTRIES_PER_IP,
  cleanupEvery = LOGIN_CLEANUP_EVERY,
  cleanupBatch = LOGIN_CLEANUP_BATCH,
} = {}) {
  windowMs = positiveOption(windowMs, LOGIN_WINDOW_MS);
  maxFailures = positiveOption(maxFailures, LOGIN_MAX_FAILURES);
  maxEntries = positiveOption(maxEntries, LOGIN_MAX_ENTRIES);
  maxEntriesPerIp = Math.min(maxEntries, positiveOption(maxEntriesPerIp, LOGIN_MAX_ENTRIES_PER_IP));
  cleanupEvery = positiveOption(cleanupEvery, LOGIN_CLEANUP_EVERY);
  cleanupBatch = positiveOption(cleanupBatch, LOGIN_CLEANUP_BATCH);
  const attempts = new Map();
  const entriesByIp = new Map();
  let cleanupIterator = attempts.entries();
  let operationsSinceCleanup = 0;

  function removeAttempt(key) {
    const state = attempts.get(key);
    if (!state) return;
    attempts.delete(key);
    const keys = entriesByIp.get(state.ip);
    if (!keys) return;
    keys.delete(key);
    if (!keys.size) entriesByIp.delete(state.ip);
  }

  function cleanup(now, force = false) {
    operationsSinceCleanup += 1;
    if (!force && operationsSinceCleanup < cleanupEvery) return;
    operationsSinceCleanup = 0;
    let checked = 0;
    while (checked < cleanupBatch && attempts.size) {
      const current = cleanupIterator.next();
      if (current.done) {
        cleanupIterator = attempts.entries();
        continue;
      }
      const [key, value] = current.value;
      if (value.resetAt <= now) removeAttempt(key);
      checked += 1;
    }
  }

  function addAttempt(key, ip, now) {
    if (attempts.size >= maxEntries) return false;
    const keys = entriesByIp.get(ip);
    if (keys && keys.size >= maxEntriesPerIp) return false;
    attempts.set(key, { failures: 1, resetAt: now + windowMs, ip });
    if (keys) {
      keys.add(key);
    } else {
      entriesByIp.set(ip, new Set([key]));
    }
    return true;
  }

  function selectKey(req, now) {
    const ip = normalizedIp(req.ip);
    const emailKey = normalizedEmail(req.body?.email);
    const requestedKey = `${ip}|${emailKey}`;
    const requestedState = attempts.get(requestedKey);
    if (requestedState && requestedState.resetAt <= now) removeAttempt(requestedKey);
    if (attempts.has(requestedKey)) return { key: requestedKey, ip };

    const overflowKey = `${ip}|${OVERFLOW_EMAIL_KEY}`;
    const overflowState = attempts.get(overflowKey);
    if (overflowState && overflowState.resetAt <= now) removeAttempt(overflowKey);
    if (attempts.has(overflowKey)) return { key: overflowKey, ip };

    const keys = entriesByIp.get(ip);
    const ipEntryCount = keys ? keys.size : 0;
    const reserveOverflow = Math.max(0, maxEntriesPerIp - 1);
    const useOverflow = ipEntryCount >= reserveOverflow;
    if (attempts.size >= maxEntries) return null;
    return { key: useOverflow ? overflowKey : requestedKey, ip };
  }

  function middleware(req, res, next) {
    const now = Date.now();
    cleanup(now);
    let selection = selectKey(req, now);
    if (!selection && attempts.size >= maxEntries) {
      cleanup(now, true);
      selection = selectKey(req, now);
    }
    if (!selection) {
      res.set('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ error: 'Muitas tentativas de login. Tente novamente mais tarde.' });
    }

    let key = selection.key;
    const state = attempts.get(key);
    if (state && state.resetAt > now && state.failures >= maxFailures) {
      const retryAfter = Math.ceil((state.resetAt - now) / 1000);
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ error: 'Muitas tentativas de login. Tente novamente mais tarde.' });
    }

    req.loginAttemptKey = key;
    req.markLoginFailure = () => {
      const failureTime = Date.now();
      const current = attempts.get(key);
      if (current && current.resetAt > failureTime) {
        current.failures += 1;
        return;
      }
      if (current) removeAttempt(key);
      if (addAttempt(key, selection.ip, failureTime)) return;
      cleanup(failureTime, true);
      const fallback = selectKey(req, failureTime);
      if (!fallback) return;
      key = fallback.key;
      req.loginAttemptKey = key;
      const fallbackState = attempts.get(key);
      if (fallbackState && fallbackState.resetAt > failureTime) {
        fallbackState.failures += 1;
        return;
      }
      if (fallbackState) removeAttempt(key);
      if (!addAttempt(key, fallback.ip, failureTime)) {
        cleanup(failureTime, true);
        addAttempt(key, fallback.ip, failureTime);
      }
    };
    req.clearLoginFailures = () => removeAttempt(key);
    next();
  }

  middleware.reset = () => {
    attempts.clear();
    entriesByIp.clear();
    cleanupIterator = attempts.entries();
    operationsSinceCleanup = 0;
  };
  return middleware;
}

function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com; img-src 'self' data: https:; connect-src 'self'; frame-src 'self'"
  );
  next();
}

function corsOrigin(allowedOrigins) {
  return (origin, callback) => {
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  };
}

module.exports = { createLoginRateLimit, securityHeaders, corsOrigin };
