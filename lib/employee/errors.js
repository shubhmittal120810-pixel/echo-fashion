'use strict';

/**
 * Error type used by the ÉCHO Employee API. Anything thrown as ApiError is
 * safe to show to an authenticated client; unexpected errors are logged and
 * reported as a generic 500.
 */
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

function fail(status, code, message, details) {
  throw new ApiError(status, code, message, details);
}

module.exports = { ApiError, fail };
