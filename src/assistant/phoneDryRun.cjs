const MINUTE_MS = 60_000;
const MAX_APPROVAL_MS = 15 * MINUTE_MS;
const OWNER_REF = /^fixture-owner:[a-z][a-z0-9-]{0,39}$/;
const EVENT_REF = /^fixture-event:[a-z][a-z0-9-]{0,39}$/;
const PURPOSES = new Set(['test-ring', 'reminder', 'urgent-briefing']);
const FAKE_OUTCOMES = new Set(['recorded', 'unavailable', 'uncertain']);

function receipt(result) {
  return Object.freeze({ kind: 'simulated-owner-phone-dry-run', realCallPlaced: false, result });
}

function minuteOfDay(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new TypeError('Use HH:MM for quiet hours.');
  }
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

function buildQuietHours(quietHours) {
  if (quietHours == null) return () => false;
  const { start, end, timeZone } = quietHours;
  const startMinute = minuteOfDay(start);
  const endMinute = minuteOfDay(end);
  if (startMinute === endMinute) throw new TypeError('Quiet hours must have distinct start and end times.');
  if (typeof timeZone !== 'string' || timeZone.trim() === '') throw new TypeError('Specify a quiet-hours time zone.');
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en', {
      timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', numberingSystem: 'latn'
    });
  } catch {
    throw new TypeError('Invalid quiet-hours time zone.');
  }
  return now => {
    const parts = formatter.formatToParts(now);
    const wallMinute = Number(parts.find(part => part.type === 'hour').value) * 60
      + Number(parts.find(part => part.type === 'minute').value);
    return startMinute < endMinute
      ? wallMinute >= startMinute && wallMinute < endMinute
      : wallMinute >= startMinute || wallMinute < endMinute;
  };
}

// Isolated fixture harness. The configured owner is a model of verification, not a real identity.
function createPhoneDryRun({
  enabled = false, verifiedOwnerRef, now = Date.now, quietHours, fakeOutcome = 'recorded'
} = {}) {
  if (verifiedOwnerRef !== undefined && (typeof verifiedOwnerRef !== 'string' || !OWNER_REF.test(verifiedOwnerRef))) {
    throw new TypeError('Expected an owner fixture reference.');
  }
  if (typeof now !== 'function' || !FAKE_OUTCOMES.has(fakeOutcome)) {
    throw new TypeError('Invalid simulation options.');
  }
  const inQuietHours = buildQuietHours(quietHours);
  const approvals = new WeakMap();
  const attempts = new Map();
  let paused = false;

  function scopedRequest({ ownerRef, purpose, eventRef }) {
    if (enabled !== true) return 'disabled';
    if (!verifiedOwnerRef || ownerRef !== verifiedOwnerRef) return 'owner-not-verified';
    if (!PURPOSES.has(purpose) || typeof eventRef !== 'string' || !EVENT_REF.test(eventRef)) return 'invalid-scope';
    return null;
  }

  function approve({ ownerRef, purpose, eventRef, expiresAt } = {}) {
    if (scopedRequest({ ownerRef, purpose, eventRef }) || paused || attempts.has(eventRef)) return null;
    const time = now();
    if (!validTime(time) || !validTime(expiresAt) || expiresAt <= time || expiresAt - time > MAX_APPROVAL_MS) return null;
    const approval = Object.freeze({});
    approvals.set(approval, { purpose, eventRef, expiresAt, approvedAt: time, revoked: false, expired: false });
    return approval;
  }

  function revoke(approval) {
    const grant = approvals.get(approval);
    if (!grant || grant.revoked || attempts.has(grant.eventRef)) return false;
    grant.revoked = true;
    return true;
  }

  function attempt({ ownerRef, purpose, eventRef, approval } = {}) {
    const blocked = scopedRequest({ ownerRef, purpose, eventRef });
    if (blocked) return receipt(blocked);
    const grant = approvals.get(approval);
    if (!grant) return receipt('approval-required');
    if (grant.purpose !== purpose || grant.eventRef !== eventRef) return receipt('approval-scope-mismatch');
    if (grant.revoked) return receipt('approval-revoked');

    const time = now();
    const previous = attempts.get(eventRef);
    if (previous) {
      return previous.purpose === purpose ? previous.receipt : receipt('event-already-processed');
    }
    if (!validTime(time) || time < grant.approvedAt) return receipt('invalid-clock');
    if (grant.expired || time >= grant.expiresAt) {
      grant.expired = true;
      return receipt('approval-expired');
    }
    if (paused) return receipt('paused');
    if (inQuietHours(time)) return receipt('quiet-hours');

    // One synchronous fake dispatch for the occurrence. Even uncertainty is terminal.
    const simulated = receipt(`fake-provider-${fakeOutcome}`);
    attempts.set(eventRef, { purpose, receipt: simulated });
    return simulated;
  }

  return Object.freeze({
    approve,
    revoke,
    attempt,
    setPaused(value) {
      if (typeof value !== 'boolean') throw new TypeError('Pause state must be a boolean.');
      paused = value;
    },
    providerAttempts: () => attempts.size
  });
}

function validTime(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
}

module.exports = { createPhoneDryRun };
