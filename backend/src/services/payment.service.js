// FR-15 / FR-16: payments through the external gateway.
const gateway = require('../gateway/paymentGateway');
const HttpError = require('../utils/httpError');
const paymentRepository = require('../repositories/payment.repository');
const orderRepository = require('../repositories/order.repository');
const notificationService = require('./notification.service');

// Opens a gateway session for an existing PENDING card payment row.
async function openCardSession(paymentId, orderId, amount) {
  const { reference, checkoutUrl } = gateway.createPayment({ orderId, amount });
  await paymentRepository.setReference(paymentId, reference);
  return checkoutUrl;
}

// Saves the result once, then tells the customer (only if it really changed).
async function applyResult(payment, status) {
  const changed = await paymentRepository.recordResult(payment.id, status);
  if (changed) {
    const order = await orderRepository.findById(payment.orderId);
    await notificationService.notifyOrder(order, status === 'SUCCESSFUL' ? 'PAYMENT_CONFIRMED' : 'PAYMENT_FAILED');
  }
  return changed;
}

/**
 * POST /api/payments/webhook  - called by the GATEWAY, not by the browser.
 * We act on it only if the signature proves it came from the gateway.
 */
async function handleWebhook(rawBody, signature) {
  if (!gateway.verifyWebhook(rawBody, signature)) {
    throw new HttpError(401, 'Invalid webhook signature');
  }
  const { reference, status } = JSON.parse(rawBody);
  if (!['SUCCESSFUL', 'FAILED'].includes(status)) throw new HttpError(400, 'Unknown payment status');

  const payment = await paymentRepository.findByReference(reference);
  if (!payment) throw new HttpError(404, 'Unknown payment reference');
  await applyResult(payment, status);
}

/**
 * "Payment pending or provider timeout -> reconcile through a status check"
 * (UC-01 exceptions). When someone opens an order that still has a PENDING
 * card payment, we ask the gateway directly. Returns true if anything changed.
 */
async function reconcile(order) {
  let changed = false;
  for (const p of order.payments) {
    if (p.status !== 'PENDING' || p.method !== 'CARD' || !p.reference) continue;
    const status = gateway.getPaymentStatus(p.reference);
    if (status === 'SUCCESSFUL' || status === 'FAILED') {
      changed = (await applyResult({ id: p.id, orderId: order.id }, status)) || changed;
    } else if (status === 'UNKNOWN') {
      // the gateway forgot the session (e.g. restarted): it can never be paid
      changed = (await paymentRepository.recordResult(p.id, 'FAILED')) || changed;
    }
  }
  return changed;
}

// Live checkout URL for the order's pending card payment (if any).
function pendingCheckoutUrl(order) {
  const p = [...order.payments].reverse().find((x) => x.status === 'PENDING' && x.method === 'CARD' && x.reference);
  if (!p || gateway.getPaymentStatus(p.reference) !== 'PENDING') return null;
  return `/mock-gateway.html?ref=${encodeURIComponent(p.reference)}`;
}

// Close every open gateway session of the order, then mark those rows FAILED.
// Used before a new payment attempt and when an order is cancelled (risk R-01:
// an old checkout page must never be able to charge the customer later).
async function closeOpenPayments(order, tx) {
  for (const p of order.payments) {
    if (p.status === 'PENDING' && p.reference) gateway.cancelPayment(p.reference);
  }
  await paymentRepository.failPending(order.id, tx);
}

/**
 * "Payment declined -> allow a safe retry or another method" (UC-01).
 * Safe = never two successful payments for one order.
 */
async function retry(order, method) {
  if (order.status !== 'PROCESSING') throw new HttpError(409, 'This order can no longer be paid');
  if (order.payments.some((p) => p.status === 'SUCCESSFUL')) throw new HttpError(409, 'This order is already paid');

  if (method === 'CARD') {
    const existing = pendingCheckoutUrl(order);
    if (existing) return { checkoutUrl: existing }; // reuse the open session
  }
  await closeOpenPayments(order);
  const paymentId = await paymentRepository.create({ orderId: order.id, amount: order.grandTotal, method });
  const checkoutUrl = method === 'CARD' ? await openCardSession(paymentId, order.id, order.grandTotal) : null;
  return { checkoutUrl };
}

module.exports = { openCardSession, handleWebhook, reconcile, pendingCheckoutUrl, closeOpenPayments, retry };
