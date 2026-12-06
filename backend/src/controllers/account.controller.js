// "Manage Profile & Addresses" use case. Every route here uses requireCustomer,
// so req.customer is always the logged-in customer.
const authService = require('../services/auth.service');
const customerRepository = require('../repositories/customer.repository');
const addressRepository = require('../repositories/address.repository');
const HttpError = require('../utils/httpError');
const { toInt, toText, toPhone, toPassword, toBool } = require('../utils/validate');

async function getProfile(req, res) {
  res.json(req.customer);
}

async function updateProfile(req, res) {
  const body = req.body ?? {};
  const customer = await customerRepository.updateProfile(req.customer.id, {
    fullName: toText(body.fullName, 'Full name', { maxLength: 100, required: true }),
    phone: toPhone(body.phone),
  });
  res.json(customer);
}

async function changePassword(req, res) {
  const body = req.body ?? {};
  const current = toText(body.currentPassword, 'Current password', { maxLength: 100, required: true });
  await authService.changePassword(req.customer.id, current, toPassword(body.newPassword, 'New password'));
  res.json({ message: 'Password changed' });
}

// Shared by the address routes AND checkout (a new delivery address)
function readAddress(body = {}) {
  return {
    recipientName: toText(body.recipientName, 'Recipient name', { maxLength: 100, required: true }),
    phone: toPhone(body.phone, 'Phone', { required: true }),
    addressLines: toText(body.addressLines, 'Address', { maxLength: 255, required: true }),
    city: toText(body.city, 'City', { maxLength: 100, required: true }),
    postalCode: toText(body.postalCode, 'Postal code', { maxLength: 20 }),
  };
}

async function listAddresses(req, res) {
  res.json(await addressRepository.listByCustomer(req.customer.id));
}

async function createAddress(req, res) {
  const makeDefault = toBool(req.body?.isDefault, 'isDefault', { required: false }) ?? false;
  const id = await addressRepository.create(req.customer.id, readAddress(req.body), makeDefault);
  res.status(201).json(await addressRepository.findForCustomer(req.customer.id, id));
}

async function updateAddress(req, res) {
  const id = toInt(req.params.id, 'id', { min: 1, required: true });
  if (!(await addressRepository.update(req.customer.id, id, readAddress(req.body)))) {
    throw new HttpError(404, 'Address not found');
  }
  res.json(await addressRepository.findForCustomer(req.customer.id, id));
}

async function deleteAddress(req, res) {
  const id = toInt(req.params.id, 'id', { min: 1, required: true });
  if (!(await addressRepository.remove(req.customer.id, id))) throw new HttpError(404, 'Address not found');
  res.status(204).end();
}

async function setDefaultAddress(req, res) {
  const id = toInt(req.params.id, 'id', { min: 1, required: true });
  await addressRepository.setDefault(req.customer.id, id);
  res.json(await addressRepository.listByCustomer(req.customer.id));
}

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
  readAddress,
  listAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
};
