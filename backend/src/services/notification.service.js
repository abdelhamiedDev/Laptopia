// FR-19: order confirmation + status notifications by email / SMS.
// Exception rule (UC-01): if sending fails, the ORDER STAYS INTACT and we log
// the failure (sales.notification.failure_reason) for retry or staff review.
// That is why these functions never throw.
const provider = require('../gateway/notificationProvider');
const notificationRepository = require('../repositories/notification.repository');
const settings = require('../config/settings');

const MESSAGES = {
  ORDER_CONFIRMATION: (o) => ({
    subject: `Laptopia order #${o.id} confirmed`,
    text: `Thank you for your order #${o.id}. Total: ${o.grandTotal} ${settings.currency}. We will notify you when it ships.`,
  }),
  PAYMENT_CONFIRMED: (o) => ({
    subject: `Payment received for order #${o.id}`,
    text: `We received your payment of ${o.grandTotal} ${settings.currency} for order #${o.id}.`,
  }),
  PAYMENT_FAILED: (o) => ({
    subject: `Payment failed for order #${o.id}`,
    text: `Your payment for order #${o.id} did not go through. You can retry from your order page: ${settings.appUrl}/order.html?id=${o.id}`,
  }),
  ORDER_SHIPPED: (o) => ({ subject: `Order #${o.id} has shipped`, text: `Good news! Your order #${o.id} is on its way.` }),
  ORDER_DELIVERED: (o) => ({ subject: `Order #${o.id} delivered`, text: `Your order #${o.id} was delivered. Enjoy, and tell us what you think with a review!` }),
  ORDER_CANCELLED: (o) => ({ subject: `Order #${o.id} cancelled`, text: `Your order #${o.id} has been cancelled.` }),
};

async function deliver(notificationId, channel, order, message) {
  try {
    if (channel === 'EMAIL') await provider.sendEmail(order.contactEmail, message.subject, message.text);
    else await provider.sendSms(order.contactPhone, message.text);
    await notificationRepository.setResult(notificationId, 'SENT');
  } catch (err) {
    await notificationRepository.setResult(notificationId, 'FAILED', err.message);
    console.warn(`Notification ${notificationId} failed: ${err.message}`);
  }
}

/**
 * Sends an order event by EMAIL (always) and SMS (if a phone was given).
 * `order` needs: id, contactEmail, contactPhone, grandTotal.
 */
async function notifyOrder(order, eventType) {
  try {
    const message = MESSAGES[eventType](order);
    const channels = order.contactPhone ? ['EMAIL', 'SMS'] : ['EMAIL'];
    for (const channel of channels) {
      const id = await notificationRepository.create({ orderId: order.id, channel, eventType });
      await deliver(id, channel, order, message);
    }
  } catch (err) {
    console.error('Could not record notification:', err.message);
  }
}

// Staff can retry a FAILED notification (Class Diagram: Notification.retry()).
async function retry(notificationId, order) {
  const n = await notificationRepository.findById(notificationId);
  if (!n || n.deliveryStatus !== 'FAILED') return false;
  await deliver(n.id, n.channel, order, MESSAGES[n.eventType](order));
  return true;
}

// Account emails (password reset) are not linked to an order, so they are
// not stored in sales.notification - only sent.
async function sendAccountEmail(to, subject, text) {
  try {
    await provider.sendEmail(to, subject, text);
  } catch (err) {
    console.warn(`Account email to ${to} failed: ${err.message}`);
  }
}

module.exports = { notifyOrder, retry, sendAccountEmail, EVENT_TYPES: Object.keys(MESSAGES) };
