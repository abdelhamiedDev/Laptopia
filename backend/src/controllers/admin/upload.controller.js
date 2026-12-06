// Product photo upload for staff.
//
// The browser sends the image file AS THE REQUEST BODY (Content-Type: image/png...).
// We save it in frontend/images/uploads/ with a random name and return its URL,
// which the product form then puts in its image list.
//
// SECURITY - never trust a file from the internet:
//  - only PNG, JPEG and WebP. NOT SVG: an SVG can contain <script>, which
//    would run in other users' browsers (stored XSS)
//  - we check the file's first bytes ("magic numbers"), not just the
//    Content-Type the browser claims
//  - we choose the file name ourselves (random UUID), so nobody can write
//    "../../server.js" or overwrite another file
//  - max 3 MB (see the route)
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const HttpError = require('../../utils/httpError');
const auditRepository = require('../../repositories/audit.repository');

const UPLOAD_DIR = path.join(__dirname, '..', '..', '..', '..', 'frontend', 'images', 'uploads');

// What each real image format starts with
function detectType(buffer) {
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// POST /api/admin/uploads   body = the image bytes
async function uploadImage(req, res) {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    throw new HttpError(400, 'Send a PNG, JPEG or WebP image (max 3 MB)');
  }
  const type = detectType(req.body);
  if (!type) throw new HttpError(400, 'This file is not a PNG, JPEG or WebP image');

  const name = `${crypto.randomUUID()}.${type}`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, name), req.body);
  await auditRepository.record(req.staff.id, 'IMAGE_UPLOADED', name);

  res.status(201).json({ url: `/images/uploads/${name}` });
}

module.exports = { uploadImage };
