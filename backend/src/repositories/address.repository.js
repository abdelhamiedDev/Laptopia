const { sql, request, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');

const COLUMNS = `
  address_id AS id, recipient_name AS recipientName, phone, address_lines AS addressLines,
  city, postal_code AS postalCode, is_default AS isDefault`;

async function listByCustomer(customerId) {
  const r = await (await request())
    .input('customerId', sql.Int, customerId)
    .query(`SELECT ${COLUMNS} FROM customers.address
            WHERE customer_id = @customerId ORDER BY is_default DESC, address_id DESC`);
  return r.recordset;
}

// Always filter by customer_id too: a customer must never read or change
// someone else's address just by guessing an id (NFR-05 privacy).
async function findForCustomer(customerId, id) {
  const r = await (await request())
    .input('customerId', sql.Int, customerId)
    .input('id', sql.Int, id)
    .query(`SELECT ${COLUMNS} FROM customers.address WHERE address_id = @id AND customer_id = @customerId`);
  return r.recordset[0] || null;
}

function addInputs(req, a) {
  return req
    .input('recipientName', sql.NVarChar(100), a.recipientName)
    .input('phone', sql.VarChar(20), a.phone)
    .input('addressLines', sql.NVarChar(255), a.addressLines)
    .input('city', sql.NVarChar(100), a.city)
    .input('postalCode', sql.VarChar(20), a.postalCode ?? null);
}

async function create(customerId, address, makeDefault) {
  return withTransaction(async (tx) => {
    // The first address a customer saves becomes the default automatically.
    const count = await (await request(tx))
      .input('customerId', sql.Int, customerId)
      .query(`SELECT COUNT(*) AS n FROM customers.address WHERE customer_id = @customerId`);
    const isDefault = makeDefault || count.recordset[0].n === 0;
    if (isDefault) await clearDefault(customerId, tx);

    const r = await addInputs(await request(tx), address)
      .input('customerId', sql.Int, customerId)
      .input('isDefault', sql.Bit, isDefault)
      .query(`INSERT INTO customers.address (customer_id, recipient_name, phone, address_lines, city, postal_code, is_default)
              OUTPUT INSERTED.address_id AS id
              VALUES (@customerId, @recipientName, @phone, @addressLines, @city, @postalCode, @isDefault)`);
    return r.recordset[0].id;
  });
}

async function update(customerId, id, address) {
  const r = await addInputs(await request(), address)
    .input('customerId', sql.Int, customerId)
    .input('id', sql.Int, id)
    .query(`UPDATE customers.address
            SET recipient_name = @recipientName, phone = @phone, address_lines = @addressLines,
                city = @city, postal_code = @postalCode
            WHERE address_id = @id AND customer_id = @customerId`);
  return r.rowsAffected[0] > 0;
}

async function remove(customerId, id) {
  const r = await (await request())
    .input('customerId', sql.Int, customerId)
    .input('id', sql.Int, id)
    .query(`DELETE FROM customers.address WHERE address_id = @id AND customer_id = @customerId`);
  return r.rowsAffected[0] > 0;
}

async function clearDefault(customerId, tx) {
  await (await request(tx))
    .input('customerId', sql.Int, customerId)
    .query(`UPDATE customers.address SET is_default = 0 WHERE customer_id = @customerId AND is_default = 1`);
}

// Two steps in one transaction: the unique index "one default per customer"
// would reject setting the new default while the old one is still set.
async function setDefault(customerId, id) {
  return withTransaction(async (tx) => {
    await clearDefault(customerId, tx);
    const r = await (await request(tx))
      .input('customerId', sql.Int, customerId)
      .input('id', sql.Int, id)
      .query(`UPDATE customers.address SET is_default = 1 WHERE address_id = @id AND customer_id = @customerId`);
    if (r.rowsAffected[0] === 0) throw new HttpError(404, 'Address not found'); // -> ROLLBACK
    return true;
  });
}

module.exports = { listByCustomer, findForCustomer, create, update, remove, setDefault };
