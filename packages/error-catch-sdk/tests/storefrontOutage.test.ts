import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchStorefrontCheckout, storefrontOutageMessage } from '../src/storefrontOutage.js';

const december = Date.parse('2026-12-24T00:00:00+11:00');
const january = Date.parse('2027-01-02T00:00:00+11:00');

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('storefront outage guidance', () => {
  it.each([
    [december - 1, false],
    [december, true],
    [january - 1, true],
    [january, false],
  ])('shows the holiday copy at the applicable time (%s)', (now, holiday) => {
    const message = storefrontOutageMessage(new TypeError('Failed to fetch'), 'quote request', { now });
    expect(message).toContain('Please try again later.');
    expect(message).toContain('check for a confirmation email or contact the store');
    expect(message?.includes('Christmas and New Year')).toBe(holiday);
  });

  it('preserves checkout validation failures, declines and deliberate cancellations', () => {
    for (const status of [400, 402, 422]) {
      expect(storefrontOutageMessage(null, 'payment', { status, now: december })).toBeUndefined();
    }
    expect(storefrontOutageMessage(new DOMException('Cancelled', 'AbortError'), 'order')).toBeUndefined();
    expect(storefrontOutageMessage(new TypeError('Cannot read properties of undefined'), 'order')).toBeUndefined();
  });

  it('identifies an HTML gateway response before parsing it as a payment response', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('<h1>Bad gateway</h1>', { status: 502 }));
    vi.stubGlobal('fetch', fetch);
    const error = await fetchStorefrontCheckout('https://shop.example/pay', { method: 'POST' }).catch(error => error);
    expect(error).toMatchObject({ statusCode: 502 });
    expect(storefrontOutageMessage(error, 'payment', { now: december })).toContain('Christmas and New Year');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('bounds the API wait and does not repeat a failed payment POST', async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    const fetch = vi.fn((_url: string, options: RequestInit) => new Promise<Response>((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true });
    }));
    vi.stubGlobal('fetch', fetch);

    const pending = fetchStorefrontCheckout('https://shop.example/pay', { method: 'POST' }).catch(error => error);
    controller.abort(new DOMException('Checkout timed out', 'TimeoutError'));
    const error = await pending;
    expect(timeout).toHaveBeenCalledWith(60_000);
    expect(storefrontOutageMessage(error, 'payment', { now: december })).toContain('Please try again later.');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
