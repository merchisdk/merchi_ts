import * as React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

import CartProvider, { useCartContext } from './CartProvider';
import { ActiveFormShipmentAddressAndNotes } from './forms/FormShipmentAddressAndNotes';
import { getCartCookie, getCartCookieToken, setCartCookie } from './utilities/cookie';
import { cartNeedsSourceUpdate } from './utilities/job_source';
import { reportCartFailure, CART_FAILURE_SOURCES } from './utilities/reportFailure';
import {
  CART_CREATE_NETWORK_ATTEMPTS,
  isCartCreateNetworkError,
} from './utilities/cartCreateRetry';
import { tabIdClearCart, tabIdItems } from './utilities/tabs';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockCreateItem = jest.fn();
const mockSaveCart = jest.fn();
const mockShipmentQuotes = jest.fn();

jest.mock('@merchi/sdk', () => ({
  Merchi: jest.fn().mockImplementation((_session, _client, _invoice, cartToken) => ({
    Cart: Object.assign(jest.fn(() => ({
      fromJson: (cart: { id: number }) => ({
        save: () => mockSaveCart(cart.id, cartToken),
      }),
    })), { get: (...args: unknown[]) => mockGet(...args) }),
    authenticatedFetch: (...args: unknown[]) => cartToken
      ? mockShipmentQuotes(cartToken, ...args)
      : mockPost(...args),
  })),
}));
jest.mock('./utilities/address', () => ({ makeAddress: jest.fn(), sanitizeAddressFields: jest.fn() }));
jest.mock('./utilities/product', () => ({ makeProduct: jest.fn(json => json) }));
jest.mock('./utilities/job', () => ({ makeJob: jest.fn(json => json) }));
jest.mock('./utilities/cart', () => ({
  makeCart: (json: any, _makeDirty?: boolean, cartToken?: string) => ({
    ...json,
    save: () => mockSaveCart(json.id, cartToken),
    toFormData: () => new FormData(),
    fromJson: jest.fn(),
    toJson: () => ({ id: 99, token: 'new-token', isTest: false }),
  }),
  makeCartItem: () => ({ create: mockCreateItem }),
  stripeIsValidAndActive: () => true,
}));
jest.mock('./utilities/cookie', () => ({
  getCartCookie: jest.fn().mockResolvedValue(['42', 'saved-token']),
  getCartCookieToken: jest.fn(),
  setCartCookie: jest.fn(),
  readHandoffCart: jest.fn(),
}));
jest.mock('./utilities/local_storage', () => ({
  ...jest.requireActual('./utilities/local_storage'),
  getSavedCheckoutCustomer: () => null,
  saveCheckoutAddress: jest.fn(),
}));
jest.mock('./forms/InputsAddress', () => ({ __esModule: true, default: () => null }));
jest.mock('./components', () => ({ Title: () => null }));
jest.mock('./utilities/job_source', () => ({
  captureAndReadJobSource: () => null,
  jobSourceFieldsForApi: () => ({}),
  cartNeedsSourceUpdate: jest.fn(() => false),
  appendJobSourceToFormData: (form: FormData) => form,
}));
jest.mock('./utilities/reportFailure', () => ({
  reportCartFailure: jest.fn(),
  reportAddCartItemFailure: jest.fn((error, onError) => onError(error)),
  CART_FAILURE_SOURCES: { load: 'cart.load', create: 'cart.create', update: 'cart.update' },
}));

let context: ReturnType<typeof useCartContext>;
function Probe() {
  context = useCartContext();
  return null;
}

const bindingNames = [
  'addCartItem', 'toggleCartOpen', 'getCart', 'getMerchiCartValues',
  'isMerchiCartFetching', 'setCartComplete', 'refetchCart', 'createCartAndCookie',
];

describe('cart load and replacement failures', () => {
  let root: Root;
  let container: HTMLDivElement;
  const userAgentDescriptor = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
  const headlessUserAgent = 'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/153.0.8010.0 Safari/537.36';
  function setUserAgent(value: string) {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value });
  }
  beforeEach(() => {
    for (const name of bindingNames) delete (window as any)[name];
    jest.clearAllMocks();
    (cartNeedsSourceUpdate as jest.Mock).mockReturnValue(false);
    mockGet.mockReset();
    mockPost.mockReset();
    mockCreateItem.mockReset();
    mockCreateItem.mockImplementation(function (this: any) {
      return Promise.resolve({ toJson: () => ({ id: 7, cart: { id: this.cart.id } }) });
    });
    (getCartCookie as jest.Mock).mockReset();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    mockPost.mockResolvedValue({ cart: { id: 99, token: 'new-token' } });
    (getCartCookie as jest.Mock).mockResolvedValue(['42', 'saved-token']);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    if (userAgentDescriptor) Object.defineProperty(navigator, 'userAgent', userAgentDescriptor);
    else delete (navigator as any).userAgent;
  });
  async function mount(error: unknown) {
    mockGet.mockRejectedValue(error);
    await act(async () => {
      root.render(<CartProvider domainId={5} createCartAndCookie={() => {}} cart={{ id: 42, cartItems: [{ id: 7 }] }}>
        <Probe />
      </CartProvider>);
    });
  }
  async function mountSavedCart() {
    mockGet.mockResolvedValue({
      toJson: () => ({ id: 42, isTest: false, cartItems: [{ id: 7 }] }),
    });
    await act(async () => {
      root.render(<CartProvider domainId={5} createCartAndCookie={() => {}}>
        <Probe />
      </CartProvider>);
    });
    await act(async () => context.setActiveTabIndex(tabIdClearCart));
  }
  it('restores a paid cart without writing new attribution to the closed order', async () => {
    const paidCart = { id: 42, isTest: false, invoice: { unpaid: false }, cartItems: [{ id: 7 }] };
    mockGet.mockResolvedValue({ id: 42, toJson: () => paidCart, toFormData: () => new FormData() });
    (cartNeedsSourceUpdate as jest.Mock).mockReturnValue(true);
    mockPost.mockRejectedValue({ statusCode: 401, message: 'Authentication required' });

    await act(async () => {
      root.render(<CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>);
    });

    expect(context.cart).toEqual(paidCart);
    expect(mockPost).not.toHaveBeenCalled();
    expect(reportCartFailure).not.toHaveBeenCalled();
  });
  it('uses one new cart when concurrent additions find the saved cart has been paid', async () => {
    await mountSavedCart();
    const paidCart = { id: 42, isTest: false, invoice: { unpaid: false }, cartItems: [{ id: 7 }] };
    mockGet.mockResolvedValue({ toJson: () => paidCart });
    const onSuccess = jest.fn(), onError = jest.fn();
    const job = { product: { id: 44 }, quantity: 1 };

    await act(async () => {
      await Promise.all([
        (window as any).addCartItem(job, onSuccess, onError),
        (window as any).addCartItem(job, onSuccess, onError),
      ]);
    });

    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith('/carts/', expect.objectContaining({ method: 'POST' }));
    expect(setCartCookie).toHaveBeenCalledWith(5, expect.objectContaining({ id: 99 }), undefined, false);
    expect(onSuccess.mock.calls.map(([item]) => item.cart.id)).toEqual([99, 99]);
    expect(onError).not.toHaveBeenCalled();
  });
  it('leaves the paid cart untouched when a new shopping cart cannot be created', async () => {
    const paidCart = { id: 42, isTest: false, invoice: { unpaid: false }, cartItems: [{ id: 7 }] };
    mockGet.mockResolvedValue({ toJson: () => paidCart });
    mockPost.mockRejectedValue(new TypeError('Failed to fetch'));
    await act(async () => {
      root.render(<CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>);
    });
    const onSuccess = jest.fn(), onError = jest.fn();

    await act(async () => {
      await (window as any).addCartItem({ product: { id: 44 }, quantity: 1 }, onSuccess, onError);
    });

    expect(context.cart).toEqual(paidCart);
    expect(setCartCookie).not.toHaveBeenCalled();
    expect(mockCreateItem).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
  });
  it('does not expose cart operations until a suspended provider commits', async () => {
    setUserAgent(headlessUserAgent);
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    let ready = false;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    function Suspender() { if (!ready) throw gate; return null; }
    await act(async () => root.render(
      <React.Suspense fallback={<span>Loading</span>}>
        <CartProvider domainId={5} createCartAndCookie={() => {}}>
          <Suspender /><Probe />
        </CartProvider>
      </React.Suspense>,
    ));
    for (const name of bindingNames) expect((window as any)[name]).toBeUndefined();
    expect(mockPost).not.toHaveBeenCalled();
    await act(async () => { ready = true; release(); });
    for (const name of bindingNames) expect((window as any)[name]).toBeInstanceOf(Function);
    await act(async () => { await (window as any).getCart(); });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect((await (window as any).getMerchiCartValues()).cart.id).toBe(99);
    expect(context.cart.id).toBe(99);
  });
  it('preserves committed operations when another provider suspends and is abandoned', async () => {
    setUserAgent(headlessUserAgent);
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    const committed = bindingNames.map(name => (window as any)[name]);
    const otherRoot = createRoot(document.createElement('div'));
    const gate = new Promise<void>(() => {});
    function Suspender(): never { throw gate; }
    try {
      await act(async () => otherRoot.render(
        <React.Suspense fallback={null}>
          <CartProvider domainId={6} createCartAndCookie={() => {}}><Suspender /></CartProvider>
        </React.Suspense>,
      ));
      bindingNames.forEach((name, index) => expect((window as any)[name]).toBe(committed[index]));
      await act(async () => { await (window as any).getCart(); });
      expect(context.cart.id).toBe(99);
      expect(mockPost).toHaveBeenCalledTimes(1);
    } finally { await act(async () => otherRoot.unmount()); }
    expect((await (window as any).getMerchiCartValues()).cart.id).toBe(99);
  });
  it('removes its own global operations on unmount', async () => {
    await mountSavedCart();
    await act(async () => root.render(null));
    for (const name of bindingNames) expect((window as any)[name]).toBeUndefined();
  });
  it('keeps the committed domain bindings during a suspended transition', async () => {
    setUserAgent(headlessUserAgent);
    mockGet.mockResolvedValue({ toJson: () => ({ id: 42, cartItems: [] }) });
    const gate = new Promise<void>(() => {});
    function Suspender(): never { throw gate; }
    const tree = (domainId: number, suspend: boolean) => (
      <React.Suspense fallback={null}>
        <CartProvider domainId={domainId} createCartAndCookie={() => {}}>
          {suspend ? <Suspender /> : <Probe />}
        </CartProvider>
      </React.Suspense>
    );
    await act(async () => root.render(tree(5, false)));
    const committed = bindingNames.map(name => (window as any)[name]);
    await act(async () => { React.startTransition(() => root.render(tree(6, true))); });
    bindingNames.forEach((name, index) => expect((window as any)[name]).toBe(committed[index]));
    expect((await (window as any).getMerchiCartValues()).cart.id).toBe(42);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockPost).not.toHaveBeenCalled();
  });
  it('does not remove global operations owned by another committed provider', async () => {
    await mountSavedCart();
    const otherRoot = createRoot(document.createElement('div'));
    try {
      await act(async () => otherRoot.render(
        <CartProvider domainId={6} createCartAndCookie={() => {}}><Probe /></CartProvider>,
      ));
      const otherBindings = bindingNames.map(name => (window as any)[name]);
      await act(async () => root.render(null));
      bindingNames.forEach((name, index) => expect((window as any)[name]).toBe(otherBindings[index]));
      expect((await (window as any).getMerchiCartValues()).cart.id).toBe(42);
    } finally { await act(async () => otherRoot.unmount()); }
    for (const name of bindingNames) expect((window as any)[name]).toBeUndefined();
  });
  it('keeps globals usable after StrictMode setup and cleanup replay', async () => {
    setUserAgent(headlessUserAgent);
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    await act(async () => root.render(
      <React.StrictMode>
        <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>
      </React.StrictMode>,
    ));
    await act(async () => { await (window as any).getCart(); });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect((await (window as any).getMerchiCartValues()).cart.id).toBe(99);
  });
  it.each([
    'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/153.0.8010.0 Safari/537.36',
    'Mozilla/5.0 (compatible; Baiduspider-render/2.0)',
  ])('does not create an unused cart on automated startup: %s', async userAgent => {
    setUserAgent(userAgent);
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
    expect(context.fetchingCart).toBe(false);
    expect(reportCartFailure).not.toHaveBeenCalled();
  });
  it('allows explicit cart opening and concurrent callers in an automated browser', async () => {
    setUserAgent(headlessUserAgent);
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    expect(mockPost).not.toHaveBeenCalled();
    await act(async () => {
      context.toggleCartModal();
      await Promise.all([(window as any).getCart(), (window as any).refetchCart()]);
    });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(context.cart.id).toBe(99);
  });
  it('creates once when explicit interaction joins a pending passive cookie lookup', async () => {
    setUserAgent(headlessUserAgent);
    let finishCookie!: (value: undefined) => void;
    (getCartCookie as jest.Mock).mockImplementationOnce(
      () => new Promise(resolve => { finishCookie = resolve; }),
    ).mockResolvedValue(undefined);
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    let first!: Promise<void>, second!: Promise<void>;
    await act(async () => {
      first = (window as any).getCart();
      second = (window as any).getCart();
      context.toggleCartModal();
    });
    expect(mockPost).not.toHaveBeenCalled();
    await act(async () => { finishCookie(undefined); await Promise.all([first, second]); });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(context.cart.id).toBe(99);
  });
  it('restores saved carts for automated clients without duplicating an active read', async () => {
    setUserAgent(headlessUserAgent);
    let finish!: (value: unknown) => void;
    mockGet.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    let read!: Promise<void>;
    await act(async () => { read = (window as any).getCart(); context.toggleCartModal(); });
    expect(mockGet).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ toJson: () => ({ id: 42, isTest: false, cartItems: [{ id: 7 }] }) });
      await read;
    });
    expect(mockPost).not.toHaveBeenCalled();
    expect(context.cart.cartItems).toHaveLength(1);
  });
  it('keeps explicit retry available after an automated client creation fails', async () => {
    setUserAgent(headlessUserAgent);
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    mockPost.mockRejectedValue(new TypeError('Failed to fetch'));
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    expect(mockPost).not.toHaveBeenCalled();
    await act(async () => { await (window as any).getCart(); });
    expect(mockPost).toHaveBeenCalledTimes(CART_CREATE_NETWORK_ATTEMPTS);
    expect(context.fetchingCart).toBe(false);
    expect(context.alert.show).toBe(true);
    mockPost.mockResolvedValue({ cart: { id: 99, token: 'new-token' } });
    await act(async () => { await (window as any).getCart(); });
    expect(mockPost).toHaveBeenCalledTimes(CART_CREATE_NETWORK_ATTEMPTS + 1);
    expect(context.cart.id).toBe(99);
    expect(context.alert.show).toBe(false);
  });
  it('initializes a cart for a direct item operation without a storefront readiness helper', async () => {
    setUserAgent(headlessUserAgent);
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    const onSuccess = jest.fn(), onError = jest.fn();
    await act(async () => {
      await (window as any).addCartItem({ product: { id: 44 }, quantity: 100 }, onSuccess, onError);
    });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockCreateItem).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledWith({ id: 7, cart: { id: 99 } });
    expect(onError).not.toHaveBeenCalled();
    expect(mockShipmentQuotes).not.toHaveBeenCalled();
  });
  it('recalculates shipment quotes after a product is added to a quoted cart', async () => {
    mockGet.mockResolvedValue({
      toJson: () => ({
        id: 42,
        token: 'visible-token',
        isTest: false,
        receiverAddress: { city: 'Melbourne', country: 'AU' },
        cartItems: [{ id: 7, product: { needsShipping: true } }],
        shipmentGroups: [{ id: 1, cartItems: [{ id: 7 }], quotes: [{ id: 3 }] }],
      }),
    });
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    mockShipmentQuotes.mockResolvedValue({
      shipmentGroups: [{ id: 2, cartItems: [{ id: 7 }, { id: 8 }] }],
    });
    const onSuccess = jest.fn(), onError = jest.fn();

    await act(async () => {
      await (window as any).addCartItem({ product: { id: 44 }, quantity: 1 }, onSuccess, onError);
    });

    expect(onError).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalled();
    expect(mockShipmentQuotes).toHaveBeenCalledWith(
      'visible-token',
      '/generate-cart-shipment-quotes/42/',
      { method: 'GET' },
    );
    expect(context.cart.shipmentGroups).toEqual([
      { id: 2, cartItems: [{ id: 7 }, { id: 8 }] },
    ]);
  });
  it('rejects a direct item operation when initialization fails without posting an item', async () => {
    setUserAgent(headlessUserAgent);
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    mockPost.mockRejectedValue(new TypeError('Failed to fetch'));
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    const onSuccess = jest.fn(), onError = jest.fn();
    await act(async () => {
      await (window as any).addCartItem({ product: { id: 44 }, quantity: 100 }, onSuccess, onError);
    });
    expect(mockPost).toHaveBeenCalledTimes(CART_CREATE_NETWORK_ATTEMPTS);
    expect(mockCreateItem).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(context.fetchingCart).toBe(false);
  });
  it('waits for ordinary startup before concurrent direct item operations', async () => {
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    let finish!: (value: unknown) => void;
    mockPost.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    const onSuccess = jest.fn(), onError = jest.fn();
    let first!: Promise<void>, second!: Promise<void>;
    await act(async () => {
      const job = { product: { id: 44 }, quantity: 100 };
      first = (window as any).addCartItem(job, onSuccess, onError);
      second = (window as any).addCartItem(job, onSuccess, onError);
    });
    expect(mockCreateItem).not.toHaveBeenCalled();
    await act(async () => {
      finish({ cart: { id: 99, token: 'new-token' } });
      await Promise.all([first, second]);
    });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(onSuccess.mock.calls.map(call => call[0].cart.id)).toEqual([99, 99]);
    expect(onError).not.toHaveBeenCalled();
  });
  it('does not automatically repeat a failed item write after explicit initialization', async () => {
    setUserAgent(headlessUserAgent);
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    mockCreateItem.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    const onSuccess = jest.fn(), onError = jest.fn();
    const job = { product: { id: 44 }, quantity: 100 };
    await act(async () => { await (window as any).addCartItem(job, onSuccess, onError); });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockCreateItem).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    (getCartCookie as jest.Mock).mockResolvedValue(['99', 'new-token']);
    mockGet.mockResolvedValue({ toJson: () => ({ id: 99, token: 'new-token', isTest: false }) });
    await act(async () => { await (window as any).addCartItem(job, onSuccess, onError); });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockCreateItem).toHaveBeenCalledTimes(2);
    expect(onSuccess).toHaveBeenCalledWith({ id: 7, cart: { id: 99 } });
  });
  it('shares cold initialization with opening the modal and concurrent getCart callers', async () => {
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    let finish!: (value: unknown) => void;
    mockPost.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    let first!: Promise<void>, second!: Promise<void>;
    await act(async () => {
      context.toggleCartModal();
      first = (window as any).getCart();
      second = (window as any).getCart();
    });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(context.fetchingCart).toBe(true);
    await act(async () => {
      finish({ cart: { id: 99, token: 'new-token' } });
      await Promise.all([first, second]);
    });
    expect(context.cart.id).toBe(99);
    expect(context.fetchingCart).toBe(false);
    expect(setCartCookie).toHaveBeenCalledTimes(1);
  });
  it('shares an active saved-cart read and allows a later refresh', async () => {
    let finish!: (value: unknown) => void;
    const saved = { toJson: () => ({ id: 42, isTest: false, cartItems: [{ id: 7 }] }) };
    mockGet.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValue(saved);
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    let read!: Promise<void>;
    await act(async () => {
      context.toggleCartModal();
      read = (window as any).getCart();
    });
    expect(mockGet).toHaveBeenCalledTimes(1);
    await act(async () => { finish(saved); await read; });
    await act(async () => { await (window as any).getCart(); });
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(mockPost).not.toHaveBeenCalled();
    expect(context.cart.cartItems).toHaveLength(1);
  });
  it('releases failed initialization so an explicit retry can create the cart', async () => {
    (getCartCookie as jest.Mock).mockResolvedValue(undefined);
    mockPost.mockRejectedValue(new TypeError('Failed to fetch'));
    await act(async () => root.render(
      <CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>,
    ));
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 1500));
    });
    expect(mockPost).toHaveBeenCalledTimes(CART_CREATE_NETWORK_ATTEMPTS);
    expect(context.fetchingCart).toBe(false);
    mockPost.mockResolvedValue({ cart: { id: 99, token: 'new-token' } });
    await act(async () => {
      await Promise.all([(window as any).getCart(), (window as any).getCart()]);
    });
    expect(mockPost).toHaveBeenCalledTimes(CART_CREATE_NETWORK_ATTEMPTS + 1);
    expect(context.cart.id).toBe(99);
    expect(context.fetchingCart).toBe(false);
  });
  it('initializes a changed domain independently of the previous pending domain', async () => {
    const finish: Record<number, (value: unknown) => void> = {};
    (getCartCookie as jest.Mock).mockImplementation(id => Promise.resolve([String(id), 'token']));
    mockGet.mockImplementation(id => new Promise(resolve => { finish[id] = resolve; }));
    const view = (id: number) => <CartProvider domainId={id} createCartAndCookie={() => {}}><Probe /></CartProvider>;
    await act(async () => root.render(view(5)));
    await act(async () => root.render(view(6)));
    expect(mockGet).toHaveBeenCalledTimes(2);
    await act(async () => finish[5]({ toJson: () => ({ id: 5, isTest: false }) }));
    let current!: Promise<void>;
    await act(async () => { current = (window as any).getCart(); });
    expect(mockGet).toHaveBeenCalledTimes(2);
    await act(async () => {
      finish[6]({ toJson: () => ({ id: 6, isTest: false }) });
      await current;
    });
    expect(context.cart.id).toBe(6);
  });
  it.each([new TypeError('Load failed'), { statusCode: 502, message: 'Gateway unavailable' }, { statusCode: 403, message: 'Forbidden' }])('preserves the saved cart and never POSTs a replacement after %s', async error => {
    await mount(error);
    expect(getCartCookie).toHaveBeenCalledWith(5);
    expect(mockPost).not.toHaveBeenCalled();
    expect(setCartCookie).not.toHaveBeenCalled();
    expect(context.cart).toEqual({ id: 42, cartItems: [{ id: 7 }] });
    expect(context.alert.show).toBe(true);
    expect(context.fetchingCart).toBe(false);
    expect(reportCartFailure).toHaveBeenCalledWith(error, CART_FAILURE_SOURCES.load);
  });
  it.each([404, 410])('replaces a genuinely missing cart after HTTP %s', async statusCode => {
    await mount({ statusCode });
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith('/carts/', expect.objectContaining({ method: 'POST' }));
    expect(setCartCookie).toHaveBeenCalledTimes(1);
  });
  it('allows an explicit retry to restore the same cart without creating another', async () => {
    await mount(new TypeError('Load failed'));
    mockGet.mockResolvedValue({ toJson: () => ({ id: 42, isTest: false, cartItems: [{ id: 7 }] }) });
    await act(async () => { await (window as any).getCart(); });
    expect(context.cart.id).toBe(42);
    expect(context.cart.cartItems).toHaveLength(1);
    expect(mockPost).not.toHaveBeenCalled();
    expect(context.alert.show).toBe(false);
  });
  it('preserves an unrelated alert when a cart read succeeds', async () => {
    await mount(new TypeError('Load failed'));
    await act(async () => context.alertError('The discount could not be applied.'));
    mockGet.mockResolvedValue({ toJson: () => ({ id: 42, isTest: false, cartItems: [{ id: 7 }] }) });
    await act(async () => { await (window as any).getCart(); });
    expect(context.alert.show).toBe(true);
    expect(context.alert.message).toBe('The discount could not be applied.');
  });

  it('updates the displayed cart when another tab has replaced the cart cookie', async () => {
    mockGet.mockResolvedValue({ toJson: () => ({ id: 42, token: 'visible-token', cartItems: [{ id: 7 }] }) });
    await act(async () => root.render(<CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>));
    (getCartCookie as jest.Mock).mockResolvedValue(['99', 'new-token']);
    (getCartCookieToken as jest.Mock).mockResolvedValue('new-token');
    mockSaveCart.mockImplementation((id, token) => token === 'visible-token'
      ? Promise.resolve({ toJson: () => ({ id, token, receiverAddress: { city: 'Melbourne' } }) })
      : Promise.reject(Object.assign(new Error('Authentication required'), { statusCode: 401 })));
    mockShipmentQuotes.mockResolvedValue({ shipmentGroups: [{ id: 1 }] });

    await act(async () => { await context.updateCartShipmentAddress({ city: 'Melbourne' }); });

    expect(mockSaveCart).toHaveBeenCalledWith(42, 'visible-token');
    expect(mockShipmentQuotes).toHaveBeenCalledWith('visible-token', '/generate-cart-shipment-quotes/42/', { method: 'GET' });
    expect(context.cart).toMatchObject({ id: 42, receiverAddress: { city: 'Melbourne' }, shipmentGroups: [{ id: 1 }] });
    expect(reportCartFailure).not.toHaveBeenCalled();
  });

  it('uses the matching checkout cookie when the cart response has no token', async () => {
    await mountSavedCart();
    mockSaveCart.mockResolvedValue({ toJson: () => ({ id: 42 }) });
    mockShipmentQuotes.mockResolvedValue({ shipmentGroups: [] });

    await act(async () => { await context.updateCartShipmentAddress({ city: 'Melbourne' }); });

    expect(mockSaveCart).toHaveBeenCalledWith(42, 'saved-token');
    expect(mockShipmentQuotes).toHaveBeenCalledWith('saved-token', '/generate-cart-shipment-quotes/42/', { method: 'GET' });
  });

  it('refreshes shipment options with the displayed cart token when the cookie changes', async () => {
    mockGet.mockResolvedValue({ toJson: () => ({ id: 42, token: 'visible-token', cartItems: [{ id: 7 }] }) });
    await act(async () => root.render(<CartProvider domainId={5} createCartAndCookie={() => {}}><Probe /></CartProvider>));
    (getCartCookie as jest.Mock).mockResolvedValue(['99', 'new-token']);
    mockShipmentQuotes.mockResolvedValue({ shipmentGroups: [{ id: 1 }] });

    await act(async () => { await context.getCartShipmentOptions?.(); });

    expect(mockShipmentQuotes).toHaveBeenCalledWith('visible-token', '/generate-cart-shipment-quotes/42/', { method: 'GET' });
    expect(context.cart).toMatchObject({ id: 42, cartItems: [{ id: 7 }], shipmentGroups: [{ id: 1 }] });
  });

  it('keeps the cart intact when only a different cart’s token is available', async () => {
    await mountSavedCart();
    (getCartCookie as jest.Mock).mockResolvedValue(['99', 'new-token']);
    (getCartCookieToken as jest.Mock).mockResolvedValue('new-token');
    mockSaveCart.mockRejectedValue(Object.assign(new Error('Authentication required'), { statusCode: 401 }));

    await act(async () => { await context.updateCartShipmentAddress({ city: 'Melbourne' }); });

    expect(mockSaveCart).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
    expect(mockShipmentQuotes).not.toHaveBeenCalled();
    expect(context.cart.id).toBe(42);
    expect(context.alert.message).toContain('Reload checkout');
  });

  it.each(['visible-token', undefined])(
    'submits the displayed checkout cart after another tab replaces its cookie (%s)',
    async token => {
      mockGet.mockResolvedValue({ toJson: () => ({ id: 42, token, cartItems: [{ id: 7 }] }) });
      await act(async () => root.render(
        <CartProvider domainId={5} createCartAndCookie={() => {}}>
          <Probe />
          <ActiveFormShipmentAddressAndNotes />
        </CartProvider>,
      ));
      (getCartCookie as jest.Mock).mockResolvedValue(['99', 'new-token']);
      (getCartCookieToken as jest.Mock).mockResolvedValue('new-token');
      mockSaveCart.mockImplementation((id, cartToken) => cartToken === 'visible-token'
        ? Promise.resolve({ toJson: () => ({ id, token: cartToken }) })
        : Promise.reject(Object.assign(new Error('Authentication required'), { statusCode: 401 })));

      const form = container.querySelector('form')!;
      await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));

      if (token) {
        expect(mockSaveCart).toHaveBeenCalledTimes(1);
        expect(mockSaveCart).toHaveBeenCalledWith(42, token);
      } else {
        expect(mockSaveCart).not.toHaveBeenCalled();
        expect(context.alert.message).toContain('Reload checkout');
      }
      expect(context.cart.id).toBe(42);
    },
  );
  it.each([
    new TypeError('Failed to fetch'),
    { statusCode: 503, message: 'Service unavailable' },
    null,
    undefined,
  ])('keeps the clear-cart panel and saved cart when replacement fails with %s', async error => {
    await mountSavedCart();
    const attempts = isCartCreateNetworkError(error) ? CART_CREATE_NETWORK_ATTEMPTS : 1;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      mockPost.mockRejectedValueOnce(error);
    }

    await act(async () => { await context.clearCart(); });

    expect(context.activeTabIndex).toBe(tabIdClearCart);
    expect(context.cart).toEqual({ id: 42, isTest: false, cartItems: [{ id: 7 }] });
    expect(setCartCookie).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledTimes(attempts);
    expect(reportCartFailure).toHaveBeenCalledWith(error, CART_FAILURE_SOURCES.create);
    expect(context.alert.show).toBe(true);
    expect(context.alert.message).toBe(error?.message || 'Unable to fetch cart.');
    expect(context.fetchingCart).toBe(false);
  });
  it('finishes clearing only after an explicit retry successfully creates the replacement', async () => {
    await mountSavedCart();
    for (let attempt = 0; attempt < CART_CREATE_NETWORK_ATTEMPTS; attempt += 1) {
      mockPost.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    }
    await act(async () => { await context.clearCart(); });
    expect(context.activeTabIndex).toBe(tabIdClearCart);

    await act(async () => { await context.clearCart(); });

    expect(mockPost).toHaveBeenCalledTimes(CART_CREATE_NETWORK_ATTEMPTS + 1);
    expect(context.cart.id).toBe(99);
    expect(setCartCookie).toHaveBeenCalledTimes(1);
    expect(context.activeTabIndex).toBe(tabIdItems);
    expect(context.alert.show).toBe(false);
    expect(context.fetchingCart).toBe(false);
  });
});
