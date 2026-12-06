// Error-handling middleware: Express recognises it because it has 4 parameters.
//
// Express 5 automatically forwards errors thrown inside async route handlers
// here, so we do NOT need try/catch in every controller.
function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

// Some SQL Server errors are really the user's fault, not a server crash.
// We translate them into friendly 409 Conflict responses.
const SQL_ERRORS = {
  2627: 'This value already exists (it must be unique)', // UNIQUE / PK violation
  2601: 'This value already exists (it must be unique)', // unique index violation
  547: 'This record is linked to other data, or a value is not allowed', // FK / CHECK
};

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Invalid JSON in the request body
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON' });
  }

  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Too large: images can be at most 3 MB' });
  }

  if (!err.status && SQL_ERRORS[err.number]) {
    return res.status(409).json({ error: SQL_ERRORS[err.number] });
  }

  const status = err.status || 500;

  // Unexpected errors: log the details on the server, but never send
  // SQL messages or stack traces to the browser (security, NFR-03).
  if (status >= 500) console.error(err);

  res.status(status).json({
    error: status >= 500 ? 'Internal server error' : err.message,
    ...(err.code && { code: err.code }),
    ...(err.details && { details: err.details }),
  });
}

module.exports = { notFound, errorHandler };
