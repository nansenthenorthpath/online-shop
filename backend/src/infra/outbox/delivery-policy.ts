import { ProviderError } from '../payments/provider-error';

export const MAX_ATTEMPTS = 34;
export const LEASE_SECONDS = 120;
const MAX_BACKOFF_SECONDS = 3600;

export function backoffSeconds(attempt: number) {
  return Math.min(2 ** (attempt - 1) * 10, MAX_BACKOFF_SECONDS);
}

export function isPermanentFailure(error: unknown) {
  if (error instanceof ProviderError) return !error.retryable;
  const code = (error as { responseCode?: unknown } | null)?.responseCode;
  return typeof code === 'number' && code >= 500 && code < 600;
}
