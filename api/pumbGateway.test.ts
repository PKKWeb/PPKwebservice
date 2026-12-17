import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePumbSignature,
  PumbGatewayStore,
  verifyPumbSignature,
} from './pumbGateway.ts';

test('PUMB test mode creates AWAITING_PAYMENT invoice and captures via valid HMAC-SHA256 callback', () => {
  const store = new PumbGatewayStore();
  const intent = store.createTestInvoice({
    amountUah: 257.88,
    terminalId: 'PUMB-POS-01',
    outlet: 'Точка «Центр»',
    expectedOutcome: 'APPROVED',
  });

  assert.equal(intent.status, 'AWAITING_PAYMENT');
  assert.equal(intent.amountMinor, 25788);
  assert.equal(intent.currency, 'UAH');
  assert.equal(intent.invoiceSentLog.ackStatus, 202);

  const nowSec = Math.floor(Date.now() / 1000);
  const signed = store.buildSignedCallback(intent.intentId, {
    outcome: 'APPROVED',
    nowSec,
  });

  const cb = store.receiveCallback({
    rawBody: signed.rawBody,
    payload: signed.payload,
    timestampHeader: signed.timestampHeader,
    signatureHeader: signed.signatureHeader,
    nowSec,
  });

  assert.equal(cb.ok, true);
  assert.equal(cb.httpStatus, 200);
  assert.equal(cb.verification.ok, true);
  assert.equal(cb.intent?.status, 'CAPTURED');
  assert.ok(cb.intent?.authCode?.startsWith('PUMB-'));

  // Duplicate callback is idempotent
  const duplicate = store.receiveCallback({
    rawBody: signed.rawBody,
    payload: signed.payload,
    timestampHeader: signed.timestampHeader,
    signatureHeader: signed.signatureHeader,
    nowSec,
  });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.idempotent, true);
  assert.equal(duplicate.intent?.status, 'CAPTURED');
});

test('PUMB gateway rejects tampered HMAC signature, stale timestamp, and amount mismatch', () => {
  const store = new PumbGatewayStore();
  const intent = store.createTestInvoice({
    amountUah: 100.0,
    expectedOutcome: 'APPROVED',
  });
  const nowSec = 1_760_000_000;

  // 1. Tampered signature -> 401
  const tampered = store.buildSignedCallback(intent.intentId, {
    tamperSignature: true,
    nowSec,
  });
  const tamperedRes = store.receiveCallback({
    rawBody: tampered.rawBody,
    payload: tampered.payload,
    timestampHeader: tampered.timestampHeader,
    signatureHeader: tampered.signatureHeader,
    nowSec,
  });
  assert.equal(tamperedRes.ok, false);
  assert.equal(tamperedRes.httpStatus, 401);
  assert.equal(store.getIntent(intent.intentId)?.status, 'AWAITING_PAYMENT');

  // 2. Stale timestamp (> 300s) -> 401
  const staleCheck = verifyPumbSignature(
    tampered.rawBody,
    String(nowSec - 600),
    computePumbSignature(tampered.rawBody, nowSec - 600),
    { nowSec }
  );
  assert.equal(staleCheck.ok, false);

  // 3. Amount mismatch -> 422
  const mismatched = store.buildSignedCallback(intent.intentId, {
    amountMinor: 500,
    nowSec,
  });
  const mismatchRes = store.receiveCallback({
    rawBody: mismatched.rawBody,
    payload: mismatched.payload,
    timestampHeader: mismatched.timestampHeader,
    signatureHeader: mismatched.signatureHeader,
    nowSec,
  });
  assert.equal(mismatchRes.ok, false);
  assert.equal(mismatchRes.httpStatus, 422);
  assert.equal(store.getIntent(intent.intentId)?.status, 'AWAITING_PAYMENT');

  // 4. Valid DECLINED callback transitions to FAILED
  const declined = store.buildSignedCallback(intent.intentId, {
    outcome: 'DECLINED',
    nowSec,
  });
  const declinedRes = store.receiveCallback({
    rawBody: declined.rawBody,
    payload: declined.payload,
    timestampHeader: declined.timestampHeader,
    signatureHeader: declined.signatureHeader,
    nowSec,
  });
  assert.equal(declinedRes.ok, true);
  assert.equal(declinedRes.intent?.status, 'FAILED');
  assert.equal(declinedRes.intent?.declineCode, 'ERR_51_INSUFFICIENT_FUNDS');
});
