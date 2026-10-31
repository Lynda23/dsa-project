// One error type for every expected failure: bad input, sold out, not found, etc.
// The `code` is machine-readable; `message` is human-readable.
export class DomainError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;
  }
}