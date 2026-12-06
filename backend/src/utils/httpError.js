// An Error that carries an HTTP status code.
// Any layer can `throw new HttpError(404, 'Product not found')`
// and the error middleware turns it into a proper JSON response.
// `details` and `code` are optional extra info for the frontend
// (e.g. code 'PRICE_CHANGED' with the new order summary).
class HttpError extends Error {
  constructor(status, message, details, code) {
    super(message);
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

module.exports = HttpError;
