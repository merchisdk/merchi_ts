/** Retry a cart create that never received an HTTP response. */

const NETWORK_FAILURE =
  /^(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource)\.?$/i;

export const CART_CREATE_NETWORK_ATTEMPTS = 3;
const DEFAULT_DELAYS_MS = [400, 800];

let pageLeaving = false;
let hideListener: ((event: PageTransitionEvent) => void) | null = null;
let showListener: (() => void) | null = null;

export function isCartCreateNetworkError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: unknown }).name;
  const message = (error as { message?: unknown }).message;
  if (name === 'AbortError') return false;
  if (name === 'NetworkError') return true;
  if (name !== 'TypeError' || typeof message !== 'string') return false;
  return NETWORK_FAILURE.test(message.trim());
}

export function isCartPageLeaving(): boolean {
  return pageLeaving;
}

export function installCartPageLeaveListener(): void {
  if (hideListener || typeof window === 'undefined') return;
  hideListener = (event: PageTransitionEvent) => {
    pageLeaving = !event.persisted;
  };
  showListener = () => {
    pageLeaving = false;
  };
  window.addEventListener('pagehide', hideListener);
  window.addEventListener('pageshow', showListener);
}

export function resetCartPageLeaveForTests(): void {
  if (typeof window !== 'undefined' && hideListener && showListener) {
    window.removeEventListener('pagehide', hideListener);
    window.removeEventListener('pageshow', showListener);
  }
  hideListener = null;
  showListener = null;
  pageLeaving = false;
}

/** Report unless the browser dropped the request while leaving the page. */
export function shouldReportCartCreateFailure(
  error: unknown,
  pageIsLeaving: boolean = isCartPageLeaving(),
): boolean {
  return !(isCartCreateNetworkError(error) && pageIsLeaving);
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

export async function withCartCreateNetworkRetry<T>(
  request: () => Promise<T>,
  options: {
    attempts?: number;
    delaysMs?: number[];
    isPageLeaving?: () => boolean;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<T> {
  const attempts = options.attempts ?? CART_CREATE_NETWORK_ATTEMPTS;
  const delaysMs = options.delaysMs ?? DEFAULT_DELAYS_MS;
  const isPageLeaving = options.isPageLeaving ?? isCartPageLeaving;
  const sleep = options.sleep ?? delay;
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0 && isPageLeaving()) throw lastError;
    try {
      return await request();
    } catch (error) {
      lastError = error;
      const canRetry =
        attempt < attempts - 1 &&
        isCartCreateNetworkError(error) &&
        !isPageLeaving();
      if (!canRetry) throw error;
      await sleep(delaysMs[Math.min(attempt, delaysMs.length - 1)]);
      if (isPageLeaving()) throw error;
    }
  }
  throw lastError;
}
