// Implements the <<interface>> NotificationProvider from the Class Diagram:
//     sendEmail(to, body) : Boolean      sendSms(to, text) : Boolean
//
// This is a DEVELOPMENT provider: instead of really sending, it writes the
// message to the console and to backend/logs/outbox.log. To go live you would
// write another file with the same two functions that calls a real service
// (SendGrid, Twilio...) and change the require() in notification.service.js.
//
// To demo a delivery failure, use an email ending with "@fail.test".
const fs = require('fs/promises');
const path = require('path');

const OUTBOX = path.join(__dirname, '..', '..', 'logs', 'outbox.log');

async function write(channel, to, subject, body) {
  const entry = `[${new Date().toISOString()}] ${channel} to ${to}\n${subject ? `Subject: ${subject}\n` : ''}${body}\n${'-'.repeat(60)}\n`;
  await fs.mkdir(path.dirname(OUTBOX), { recursive: true });
  await fs.appendFile(OUTBOX, entry, 'utf8');
  console.log(`[outbox] ${channel} -> ${to}: ${subject || body.slice(0, 60)}`);
}

async function sendEmail(to, subject, body) {
  if (to.endsWith('@fail.test')) throw new Error('Mailbox does not exist (simulated failure)');
  await write('EMAIL', to, subject, body);
  return true;
}

async function sendSms(to, text) {
  await write('SMS', to, null, text);
  return true;
}

module.exports = { sendEmail, sendSms };
