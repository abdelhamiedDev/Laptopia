// Orders, sales reports, reviews, support messages and notifications for staff.
const orderService = require('../../services/order.service');
const notificationService = require('../../services/notification.service');
const orderRepository = require('../../repositories/order.repository');
const reportRepository = require('../../repositories/report.repository');
const reviewRepository = require('../../repositories/review.repository');
const supportRepository = require('../../repositories/support.repository');
const notificationRepository = require('../../repositories/notification.repository');
const auditRepository = require('../../repositories/audit.repository');
const HttpError = require('../../utils/httpError');
const { toInt, toText, toEnum, toDate } = require('../../utils/validate');

const idParam = (req) => toInt(req.params.id, 'id', { min: 1, required: true });

// GET /api/admin/dashboard
async function dashboard(req, res) {
  res.json(await reportRepository.dashboard());
}

/* --------------------------------- Orders --------------------------------- */

// GET /api/admin/orders?status=&search=&from=&to=   ("Look Up Customer Orders")
async function listOrders(req, res) {
  res.json(
    await orderRepository.adminList({
      status: toEnum(req.query.status, 'status', orderService.ORDER_STATUSES, { required: false }),
      search: toText(req.query.search, 'search', { maxLength: 255 }),
      from: toDate(req.query.from, 'from'),
      to: toDate(req.query.to, 'to'),
    }),
  );
}

async function getOrder(req, res) {
  res.json(await orderService.getForStaff(idParam(req)));
}

// PATCH /api/admin/orders/:id/status  { status }      (FR-18)
async function setOrderStatus(req, res) {
  const status = toEnum(req.body?.status, 'status', orderService.ORDER_STATUSES);
  res.json(await orderService.changeStatusByStaff(idParam(req), status, req.staff));
}

/* --------------------------------- Reports -------------------------------- */

// Default range: the last 30 days
function readRange(query) {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const from = toDate(query.from, 'from') ?? monthAgo;
  const to = toDate(query.to, 'to') ?? today;
  if (from > to) throw new HttpError(400, '"from" must be before "to"');
  return { from, to };
}

// GET /api/admin/reports/sales?from=2026-11-01&to=2026-11-30   (FR-23)
async function salesReport(req, res) {
  const { from, to } = readRange(req.query);
  res.json(await reportRepository.sales(from, to));
}

// CSV = text with one row per line and values separated by commas.
// A value containing a comma, quote or new line must be wrapped in quotes,
// and quotes inside it doubled. Values starting with = + - @ are prefixed
// with ' so Excel does not run them as formulas (CSV injection).
function csvValue(value) {
  if (value === null || value === undefined) return '';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// GET /api/admin/reports/sales.csv?from=&to=   ("Export Report to CSV")
async function salesReportCsv(req, res) {
  const { from, to } = readRange(req.query);
  const rows = await reportRepository.ordersForExport(from, to);
  const headers = ['orderId', 'createdAt', 'status', 'email', 'shippingMethod', 'items', 'subtotal',
    'shippingFee', 'discount', 'grandTotal', 'paymentMethod', 'paymentStatus'];
  const lines = [headers.join(','), ...rows.map((row) => headers.map((h) => csvValue(row[h])).join(','))];

  await auditRepository.record(req.staff.id, 'REPORT_EXPORTED', `sales ${from} to ${to}`);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="laptopia-sales-${from}-to-${to}.csv"`);
  res.send('﻿' + lines.join('\r\n')); // BOM so Excel reads UTF-8 correctly
}

/* --------------------------------- Reviews -------------------------------- */

async function listReviews(req, res) {
  res.json(await reviewRepository.adminList(toEnum(req.query.status, 'status', ['PENDING', 'APPROVED', 'REJECTED'], { required: false })));
}

// PATCH /api/admin/reviews/:id  { status: APPROVED | REJECTED }
async function moderateReview(req, res) {
  const id = idParam(req);
  const status = toEnum(req.body?.status, 'status', ['APPROVED', 'REJECTED']);
  if (!(await reviewRepository.setStatus(id, status))) throw new HttpError(404, 'Review not found');
  await auditRepository.record(req.staff.id, `REVIEW_${status}`, `review #${id}`);
  res.json({ id, status });
}

/* ---------------------------- Support messages ---------------------------- */

async function listMessages(req, res) {
  res.json(await supportRepository.list(toEnum(req.query.status, 'status', ['OPEN', 'RESOLVED'], { required: false })));
}

// PATCH /api/admin/support/:id  { status: OPEN | RESOLVED }
async function setMessageStatus(req, res) {
  const id = idParam(req);
  const status = toEnum(req.body?.status, 'status', ['OPEN', 'RESOLVED']);
  if (!(await supportRepository.setStatus(id, status))) throw new HttpError(404, 'Message not found');
  await auditRepository.record(req.staff.id, `SUPPORT_MESSAGE_${status}`, `message #${id}`);
  res.json({ id, status });
}

/* ------------------------------ Notifications ----------------------------- */

async function listNotifications(req, res) {
  res.json(await notificationRepository.list({ status: toEnum(req.query.status, 'status', ['PENDING', 'SENT', 'FAILED'], { required: false }) }));
}

// POST /api/admin/notifications/:id/retry
async function retryNotification(req, res) {
  const notification = await notificationRepository.findById(idParam(req));
  if (!notification) throw new HttpError(404, 'Notification not found');
  const order = await orderRepository.findById(notification.orderId);
  if (!(await notificationService.retry(notification.id, order))) {
    throw new HttpError(409, 'Only FAILED notifications can be retried');
  }
  res.json(await notificationRepository.findById(notification.id));
}

module.exports = {
  dashboard,
  listOrders,
  getOrder,
  setOrderStatus,
  salesReport,
  salesReportCsv,
  listReviews,
  moderateReview,
  listMessages,
  setMessageStatus,
  listNotifications,
  retryNotification,
};
