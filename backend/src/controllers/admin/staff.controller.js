// Staff accounts and the audit log - ADMINISTRATOR only.
const authService = require('../../services/auth.service');
const staffRepository = require('../../repositories/staff.repository');
const auditRepository = require('../../repositories/audit.repository');
const HttpError = require('../../utils/httpError');
const { toInt, toText, toEnum, toPassword } = require('../../utils/validate');

const ROLES = ['ADMINISTRATOR', 'STORE_STAFF', 'CUSTOMER_SUPPORT'];

// GET /api/admin/me - who is logged in (the dashboard uses it to show/hide menus)
async function me(req, res) {
  res.json(req.staff);
}

async function list(req, res) {
  res.json(await staffRepository.list());
}

// POST /api/admin/staff  { username, password, role }
async function create(req, res) {
  const username = toText(req.body?.username, 'Username', { maxLength: 50, required: true }).toLowerCase();
  if (!/^[a-z0-9._-]{3,50}$/.test(username)) {
    throw new HttpError(400, 'Username: 3-50 characters, letters, numbers, dot, dash or underscore');
  }
  const passwordHash = await authService.hashPassword(toPassword(req.body?.password));
  const staff = await staffRepository.create({ username, passwordHash, role: toEnum(req.body?.role, 'role', ROLES) });
  await auditRepository.record(req.staff.id, 'STAFF_CREATED', `${staff.username} (${staff.role})`);
  res.status(201).json(staff);
}

// PATCH /api/admin/staff/:id  { role?, status? }
async function update(req, res) {
  const id = toInt(req.params.id, 'id', { min: 1, required: true });
  const role = toEnum(req.body?.role, 'role', ROLES, { required: false });
  const status = toEnum(req.body?.status, 'status', ['ACTIVE', 'INACTIVE'], { required: false });
  // Protect against locking yourself out
  if (id === req.staff.id && (status === 'INACTIVE' || (role && role !== 'ADMINISTRATOR'))) {
    throw new HttpError(400, 'You cannot deactivate yourself or remove your own administrator role');
  }
  const staff = await staffRepository.update(id, { role, status });
  if (!staff) throw new HttpError(404, 'Staff member not found');
  await auditRepository.record(req.staff.id, 'STAFF_UPDATED', `${staff.username} ${staff.role} ${staff.status}`);
  res.json(staff);
}

async function auditLog(req, res) {
  res.json(await auditRepository.list({ limit: 300 }));
}

module.exports = { me, list, create, update, auditLog };
