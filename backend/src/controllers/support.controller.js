// FR-25: contact / support form (guests and customers).
const supportRepository = require('../repositories/support.repository');
const { toText, toEmail } = require('../utils/validate');

// POST /api/support  { contactName, contactEmail, message }   (optionalCustomer)
async function create(req, res) {
  const body = req.body ?? {};
  const id = await supportRepository.create({
    customerId: req.customer?.id,
    contactName: toText(body.contactName, 'Name', { maxLength: 100, required: true }),
    contactEmail: toEmail(body.contactEmail, 'Email'),
    message: toText(body.message, 'Message', { maxLength: 4000, required: true }),
  });
  res.status(201).json({ id, message: 'Thank you! Our support team will reply by email soon.' });
}

module.exports = { create };
