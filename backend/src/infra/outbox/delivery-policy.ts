import { ProviderError } from '../payments/provider-error';

export const MAX_ATTEMPTS = 58;
export const LEASE_SECONDS = 120;
const MAX_BACKOFF_SECONDS = 3600;

export function backoffSeconds(attempt: number) {
  const ceiling = Math.min(2 ** (attempt - 1) * 10, MAX_BACKOFF_SECONDS);
  return Math.round(ceiling / 2 + (Math.random() * ceiling) / 2);
}

export function isPermanentFailure(error: unknown) {
  if (error instanceof ProviderError) return !error.retryable;
  const code = (error as { responseCode?: unknown } | null)?.responseCode;
  return typeof code === 'number' && code >= 500 && code < 600;
}
