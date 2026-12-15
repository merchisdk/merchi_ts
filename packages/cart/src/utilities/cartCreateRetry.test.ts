import {
  installCartPageLeaveListener,
  isCartCreateNetworkError,
  isCartPageLeaving,
  resetCartPageLeaveForTests,
  shouldReportCartCreateFailure,
  withCartCreateNetworkRetry,
} from './cartCreateRetry';

describe('cart create network retry', () => {
  afterEach(() => {
    resetCartPageLeaveForTests();
  });

  it.each([
    new TypeError('Failed to fetch'),
    new TypeError('Load failed'),
    new TypeError('NetworkError when attempting to fetch resource.'),
    Object.assign(new Error('offline'), { name: 'NetworkError' }),
  ])('recognises a browser network failure', (error: unknown) => {
    expect(isCartCreateNetworkError(error)).toBe(true);
  });

  it.each([
    new TypeError('Failed to fetch dynamically imported module'),
    Object.assign(new Error('Failed to fetch'), { name: 'AbortError' }),
    Object.assign(new Error('cart rejected'), { name: 'ApiError', statusCode: 500 }),
    null,
    'Failed to fetch',
  ])('leaves other failures to the caller', (error: unknown) => {
    expect(isCartCreateNetworkError(error)).toBe(false);
  });

  it('retries a network failure and returns the later success', async () => {
    const request = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Load failed'))
      .mockResolvedValueOnce({ cart: { id: 7 } });
    const sleep = jest.fn().mockResolvedValue(undefined);

    await expect(
      withCartCreateNetworkRetry(request, { sleep, isPageLeaving: () => false }),
    ).resolves.toEqual({ cart: { id: 7 } });
    expect(request).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('does not retry an API response', async () => {
    const apiError = Object.assign(new Error('cart rejected'), {
      name: 'ApiError',
      statusCode: 500,
    });
    const request = jest.fn().mockRejectedValue(apiError);

    await expect(
      withCartCreateNetworkRetry(request, { sleep: async () => undefined }),
    ).rejects.toBe(apiError);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('stops when the page unloads during the pause', async () => {
    let leaving = false;
    const request = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const sleep = jest.fn().mockImplementation(async () => {
      leaving = true;
    });

    await expect(
      withCartCreateNetworkRetry(request, {
        sleep,
        isPageLeaving: () => leaving,
      }),
    ).rejects.toThrow('Failed to fetch');
    expect(request).toHaveBeenCalledTimes(1);
    expect(shouldReportCartCreateFailure(new TypeError('Failed to fetch'), true)).toBe(
      false,
    );
  });

  it('reports a network failure that survives the retries', () => {
    expect(shouldReportCartCreateFailure(new TypeError('Failed to fetch'), false)).toBe(
      true,
    );
    expect(
      shouldReportCartCreateFailure(
        Object.assign(new Error('cart rejected'), { name: 'ApiError' }),
        true,
      ),
    ).toBe(true);
  });

  it('tracks a real page unload and ignores a cached page hide', () => {
    installCartPageLeaveListener();
    window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }));
    expect(isCartPageLeaving()).toBe(false);
    window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: false }));
    expect(isCartPageLeaving()).toBe(true);
    window.dispatchEvent(new Event('pageshow'));
    expect(isCartPageLeaving()).toBe(false);
  });
});
