// Helpers to read and validate input (req.query, req.params, req.body).
// Rule: NEVER trust the browser. Every value is checked on the server before
// it reaches the database (SRS constraint: "critical business rules
// validated on the server"). A bad value -> HttpError 400 with a clear message.
const HttpError = require('./httpError');

function isEmpty(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

// Integer, or `undefined` if empty and not required.
function toInt(value, field, { min = -Infinity, max = Infinity, required = false } = {}) {
  if (isEmpty(value)) {
    if (required) throw new HttpError(400, `${field} is required`);
    return undefined;
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    const range = max === Infinity ? `>= ${min}` : `between ${min} and ${max}`;
    throw new HttpError(400, `${field} must be a whole number ${range}`);
  }
  return n;
}

// Number with decimals, or `undefined` if empty and not required.
function toNumber(value, field, { min = -Infinity, max = Infinity, required = false } = {}) {
  if (isEmpty(value)) {
    if (required) throw new HttpError(400, `${field} is required`);
    return undefined;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new HttpError(400, `${field} must be a number >= ${min}`);
  }
  return Math.round(n * 100) / 100; // money has 2 decimals
}

// Trimmed string, or `undefined` if empty and not required.
function toText(value, field, { maxLength = 255, required = false } = {}) {
  if (isEmpty(value)) {
    if (required) throw new HttpError(400, `${field} is required`);
    return undefined;
  }
  const s = String(value).trim();
  if (s.length > maxLength) throw new HttpError(400, `${field} is too long (max ${maxLength} characters)`);
  return s;
}

function toEmail(value, field = 'email', { required = true } = {}) {
  const s = toText(value, field, { maxLength: 255, required });
  if (s === undefined) return undefined;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) throw new HttpError(400, `${field} is not a valid email address`);
  return s.toLowerCase(); // emails are compared case-insensitively
}

function toPhone(value, field = 'phone', { required = false } = {}) {
  const s = toText(value, field, { maxLength: 20, required });
  if (s === undefined) return undefined;
  if (!/^\+?[0-9][0-9\s-]{6,18}$/.test(s)) throw new HttpError(400, `${field} is not a valid phone number`);
  return s;
}

// FR-01: "valid email address and password" - we require a minimum strength.
function toPassword(value, field = 'password') {
  if (typeof value !== 'string' || value.length < 8 || value.length > 100) {
    throw new HttpError(400, `${field} must be 8 to 100 characters`);
  }
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    throw new HttpError(400, `${field} must contain at least one letter and one number`);
  }
  return value; // never trim passwords
}

function toEnum(value, field, allowed, { required = true } = {}) {
  if (isEmpty(value)) {
    if (required) throw new HttpError(400, `${field} is required`);
    return undefined;
  }
  const s = String(value).trim().toUpperCase();
  if (!allowed.includes(s)) throw new HttpError(400, `${field} must be one of: ${allowed.join(', ')}`);
  return s;
}

function toBool(value, field, { required = true } = {}) {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  if (!required && isEmpty(value)) return undefined;
  throw new HttpError(400, `${field} must be true or false`);
}

// "YYYY-MM-DD" -> the same string (validated), or undefined.
function toDate(value, field, { required = false } = {}) {
  if (isEmpty(value)) {
    if (required) throw new HttpError(400, `${field} is required`);
    return undefined;
  }
  const s = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) {
    throw new HttpError(400, `${field} must be a date in the format YYYY-MM-DD`);
  }
  return s;
}

function toUrl(value, field) {
  const s = toText(value, field, { maxLength: 500, required: true });
  if (!/^(https?:\/\/|\/)[^\s<>"']+$/.test(s)) {
    throw new HttpError(400, `${field} must be an http(s) URL or a path starting with /`);
  }
  return s;
}

module.exports = { toInt, toNumber, toText, toEmail, toPhone, toPassword, toEnum, toBool, toDate, toUrl };
