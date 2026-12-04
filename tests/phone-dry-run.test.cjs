const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createPhoneDryRun } = require('../src/assistant/phoneDryRun.cjs');

const DAY = Date.parse('2026-12-04T12:00:00Z');
const MINUTE = 60_000;
const ownerRef = 'fixture-owner:primary';
const scope = Object.freeze({ ownerRef, purpose: 'test-ring', eventRef: 'fixture-event:repeat-me' });

function harness(overrides = {}) {
  let time = DAY;
  const phone = createPhoneDryRun({ enabled: true, verifiedOwnerRef: ownerRef, now: () => time, ...overrides });
  return {
    phone,
    at: value => { time = value; },
    approve: (request = scope, expiresAt = time + MINUTE) => phone.approve({ ...request, expiresAt })
  };
}

test('simulation is off by default and cannot use a missing or different owner fixture', () => {
  const disabled = harness({ enabled: undefined });
  assert.equal(disabled.approve(), null);
  assert.equal(disabled.phone.attempt(scope).result, 'disabled');
  const unverified = harness({ verifiedOwnerRef: undefined });
  assert.equal(unverified.approve(), null);
  assert.equal(unverified.phone.attempt(scope).result, 'owner-not-verified');
  const { phone, approve } = harness();
  const wrong = { ...scope, ownerRef: 'fixture-owner:secondary' };
  assert.equal(approve(wrong), null);
  assert.equal(phone.attempt(wrong).result, 'owner-not-verified');
  assert.equal(phone.providerAttempts(), 0);
  assert.throws(() => createPhoneDryRun({ verifiedOwnerRef: 'non-fixture' }), /owner fixture/);
});

test('approvals are opaque, one-shot, purpose and event scoped, and expire at the cutoff', () => {
  const { phone, at, approve } = harness();
  const approval = approve();
  assert.equal(JSON.stringify(approval), '{}');
  assert.equal(phone.attempt({ ...scope, approval: {} }).result, 'approval-required');
  assert.equal(phone.attempt({ ...scope, purpose: 'urgent-briefing', approval }).result, 'approval-scope-mismatch');
  assert.equal(phone.attempt({ ...scope, eventRef: 'fixture-event:other', approval }).result, 'approval-scope-mismatch');
  assert.equal(phone.attempt({ ...scope, purpose: 'private text outside fixture purposes', approval }).result, 'invalid-scope');
  assert.equal(phone.providerAttempts(), 0);
  at(DAY + MINUTE);
  assert.equal(phone.attempt({ ...scope, approval }).result, 'approval-expired');
  assert.equal(approve(scope, DAY + MINUTE), null);
  assert.equal(approve(scope, DAY + 60 * MINUTE), null);
});

test('same occurrence is not simulated twice, even with a second approval or later pause', () => {
  const { phone, approve } = harness();
  const approval = approve();
  const second = approve();
  const first = phone.attempt({ ...scope, approval });
  assert.deepEqual(first, {
    kind: 'simulated-owner-phone-dry-run', realCallPlaced: false, result: 'fake-provider-recorded'
  });
  assert.ok(Object.isFrozen(first));
  phone.setPaused(true);
  assert.equal(phone.attempt({ ...scope, approval }), first);
  assert.equal(phone.attempt({ ...scope, approval: second }), first);
  assert.equal(phone.attempt(scope).result, 'approval-required');
  phone.setPaused(false);
  assert.equal(approve(), null);
  const changedPurpose = { ...scope, purpose: 'urgent-briefing' };
  assert.equal(approve(changedPurpose), null);
  assert.equal(phone.providerAttempts(), 1);
  assert.doesNotMatch(JSON.stringify(first), /primary|repeat-me|test-ring|expiresAt|approval/);
});

test('pause blocks new attempts and owner revocation invalidates an unused approval', () => {
  const { phone, approve } = harness();
  const approval = approve();
  phone.setPaused(true);
  assert.equal(phone.attempt({ ...scope, approval }).result, 'paused');
  assert.equal(phone.providerAttempts(), 0);
  assert.equal(phone.revoke(approval), true);
  phone.setPaused(false);
  assert.equal(phone.attempt({ ...scope, approval }).result, 'approval-revoked');
  assert.equal(phone.revoke(approval), false);
  assert.equal(phone.attempt({ ...scope, approval: approve() }).result, 'fake-provider-recorded');
});

test('overnight quiet hours in the configured time zone include the start but exclude the end', () => {
  const { phone, at, approve } = harness({ quietHours: { start: '22:00', end: '07:00', timeZone: 'Asia/Kolkata' } });
  assert.throws(() => createPhoneDryRun({ quietHours: { start: '24:00', end: '07:00', timeZone: 'Asia/Kolkata' } }), /quiet hours/);
  assert.throws(() => createPhoneDryRun({ quietHours: { start: '22:00', end: '07:00', timeZone: 'Invalid/Zone' } }), /time zone/);
  at(Date.parse('2026-12-04T16:30:00Z')); // 22:00
  assert.equal(phone.attempt({ ...scope, approval: approve() }).result, 'quiet-hours');
  at(Date.parse('2026-12-05T00:00:00Z')); // 05:30
  assert.equal(phone.attempt({ ...scope, approval: approve() }).result, 'quiet-hours');
  at(Date.parse('2026-12-05T01:30:00Z')); // 07:00
  assert.equal(phone.attempt({ ...scope, approval: approve() }).result, 'fake-provider-recorded');
  assert.equal(phone.providerAttempts(), 1);
});

test('unavailable and ambiguous fake outcomes never turn a replay into another attempt', () => {
  for (const outcome of ['unavailable', 'uncertain']) {
    const { phone, approve } = harness({ fakeOutcome: outcome });
    const approval = approve();
    const receipt = phone.attempt({ ...scope, approval });
    assert.equal(receipt.result, `fake-provider-${outcome}`);
    assert.equal(receipt.realCallPlaced, false);
    assert.equal(phone.attempt({ ...scope, approval }), receipt);
    assert.equal(phone.providerAttempts(), 1);
  }
});

test('an approval stays expired after clock rollback and cannot be used before issue time', () => {
  const { phone, at, approve } = harness();
  const approval = approve();
  at(DAY - 1);
  assert.equal(phone.attempt({ ...scope, approval }).result, 'invalid-clock');
  at(DAY + MINUTE);
  assert.equal(phone.attempt({ ...scope, approval }).result, 'approval-expired');
  at(DAY + MINUTE - 1);
  assert.equal(phone.attempt({ ...scope, approval }).result, 'approval-expired');
  assert.equal(phone.providerAttempts(), 0);
});

test('another harness or pre-approved different purpose cannot reuse the occurrence', () => {
  const { phone, approve } = harness();
  const approval = approve();
  const different = { ...scope, purpose: 'reminder' };
  const differentApproval = approve(different);
  assert.equal(harness().phone.attempt({ ...scope, approval }).result, 'approval-required');
  assert.equal(phone.attempt({ ...scope, approval }).result, 'fake-provider-recorded');
  assert.equal(phone.attempt({ ...different, approval: differentApproval }).result, 'event-already-processed');
  assert.equal(phone.providerAttempts(), 1);
});
