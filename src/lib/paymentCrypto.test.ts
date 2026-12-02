import test from 'node:test';
import assert from 'node:assert/strict';
import { signOrderPayload, verifyOrderSignature } from './paymentCrypto.ts';

test('payment signature verifies valid HMAC-SHA256 signatures and rejects tampered ones', () => {
  const secret = 'test-secret-key-2026';
  const orderId = 'order_amit_12345';
  const paymentId = 'pay_amit_67890';
  const validSig = signOrderPayload(orderId, paymentId, secret);

  assert.equal(verifyOrderSignature(orderId, paymentId, validSig, secret), true);
  assert.equal(verifyOrderSignature(orderId, paymentId, 'tampered_sig', secret), false);
  assert.equal(verifyOrderSignature(orderId, 'pay_other', validSig, secret), false);
  assert.equal(verifyOrderSignature('', paymentId, validSig, secret), false);
});
