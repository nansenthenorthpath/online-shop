const RETRYABLE_CLIENT_ERRORS = new Set([408, 409, 425, 429]);

export class ProviderError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ProviderError';
  }

  get retryable() {
    return this.status >= 500 || RETRYABLE_CLIENT_ERRORS.has(this.status);
  }
}
