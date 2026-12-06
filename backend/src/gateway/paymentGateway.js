// Implements the <<interface>> PaymentGateway from the Class Diagram:
//     createPayment(order) : String          (returns a reference)
//     getPaymentStatus(ref) : PaymentStatus
//     verifyWebhook(payload) : Boolean
//
// This is a MOCK (test-mode) gateway so the project works without a real
// provider account. It behaves like the real ones (Paymob, Stripe...):
//   1. we create a payment session and get a reference + a checkout URL
//   2. the customer pays ON THE GATEWAY'S PAGE (/mock-gateway.html) - our
//      site never sees card numbers (NFR-04)
//   3. the gateway calls our webhook with the result, SIGNED with a shared
//      secret, so nobody can fake a "payment successful" message (FR-16)
const crypto = require('crypto');
const settings = require('../config/settings');

// The gateway's own "database" (in memory - it is only a simulation).
const sessions = new Map();

function sign(rawBody) {
  return crypto.createHmac('sha256', settings.paymentWebhookSecret).update(rawBody).digest('hex');
}

// ---------- The interface our backend uses ----------

function createPayment({ orderId, amount }) {
  const reference = `MOCK-${crypto.randomUUID()}`;
  sessions.set(reference, { reference, orderId, amount, status: 'PENDING', createdAt: new Date() });
  return { reference, checkoutUrl: `/mock-gateway.html?ref=${encodeURIComponent(reference)}` };
}

// "UNKNOWN" = the gateway has no such session (e.g. after a server restart).
function getPaymentStatus(reference) {
  return sessions.get(reference)?.status ?? 'UNKNOWN';
}

// Closes an unpaid session so it can no longer be paid (order cancelled, or
// the customer switched to another method). Prevents a "ghost" charge.
function cancelPayment(reference) {
  const session = sessions.get(reference);
  if (session && session.status === 'PENDING') session.status = 'CANCELLED';
}

// Compare signatures in constant time, so an attacker cannot guess the
// signature one character at a time by measuring response times.
function verifyWebhook(rawBody, signature) {
  if (!rawBody || typeof signature !== 'string') return false;
  const expected = Buffer.from(sign(rawBody), 'hex');
  const received = Buffer.from(signature, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

// ---------- The simulated provider side (used by mockGateway.routes.js) ----------

function getSession(reference) {
  return sessions.get(reference) || null;
}

// The customer pressed "Pay" or "Decline" on the gateway page.
// The gateway records it and notifies the shop through the signed webhook.
async function completeSession(reference, success) {
  const session = sessions.get(reference);
  if (!session || session.status !== 'PENDING') return session;
  session.status = success ? 'SUCCESSFUL' : 'FAILED';

  const rawBody = JSON.stringify({ reference, status: session.status });
  try {
    await fetch(`${settings.appUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Signature': sign(rawBody) },
      body: rawBody,
    });
  } catch (err) {
    // A lost webhook is not a disaster: the shop also asks getPaymentStatus()
    // when the customer opens the order page (reconciliation).
    console.warn('Mock gateway could not deliver the webhook:', err.message);
  }
  return session;
}

module.exports = { createPayment, getPaymentStatus, cancelPayment, verifyWebhook, getSession, completeSession };
