const holidayStart = Date.parse('2026-12-24T00:00:00+11:00');
const holidayEnd = Date.parse('2027-01-02T00:00:00+11:00');
const unavailable = new Set([408, 502, 503, 504, 520, 521, 522, 523, 524]);

export function storefrontOutageMessage(
  error: unknown,
  kind: 'order' | 'quote request' | 'payment' | 'enquiry',
  { status, now = Date.now() }: { status?: number; now?: number } = {},
): string | undefined {
  const failure = error as { statusCode?: number; status?: number; name?: string; message?: string };
  const httpStatus = status ?? failure?.statusCode ?? failure?.status;
  const retryable = httpStatus === undefined
    ? failure?.name === 'TimeoutError' || failure?.name === 'NetworkError' || (
      failure?.name === 'TypeError' &&
      /^(failed to fetch|fetch failed|load failed|network request failed|networkerror when attempting to fetch resource\.?)$/i.test(failure.message ?? '')
    )
    : unavailable.has(httpStatus);
  if (!retryable) return undefined;

  const holiday = now >= holidayStart && now < holidayEnd
    ? 'Merchi is making major updates over Christmas and New Year. Some services may be temporarily unavailable during this period. '
    : '';
  return `We couldn’t confirm your ${kind}. ${holiday}Please try again later. Before submitting again, check for a confirmation email or contact the store.`;
}

export function storefrontRequestSignal(signal?: AbortSignal | null): AbortSignal {
  if (typeof AbortSignal.timeout === 'function' && (!signal || typeof AbortSignal.any === 'function')) {
    const deadline = AbortSignal.timeout(60_000);
    return signal ? AbortSignal.any([signal, deadline]) : deadline;
  }

  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  const timer = setTimeout(() => controller.abort(new DOMException('Checkout timed out', 'TimeoutError')), 60_000);
  controller.signal.addEventListener('abort', () => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }, { once: true });
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  return controller.signal;
}

export async function fetchStorefrontCheckout(url: string, options: RequestInit = {}) {
  const response = await fetch(url, { ...options, signal: storefrontRequestSignal(options.signal) });
  // Gateway errors can carry an HTML response. Keep their status for the caller.
  if (unavailable.has(response.status)) {
    throw Object.assign(new Error(`Checkout request failed (HTTP ${response.status})`), { statusCode: response.status });
  }
  return response;
}
