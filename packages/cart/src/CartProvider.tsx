import * as React from 'react';
import { createContext, ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { faCheckCircle, faExclamationTriangle, faInfoCircle } from '@fortawesome/free-solid-svg-icons';
import { Alert, Tab } from './types';
import {
  makeCart,
  makeCartItem,
  stripeIsValidAndActive,
} from './utilities/cart';
import { cartEmbed } from './utilities/helpers';
import { initTabs, tabIdItems, tabShipment } from './utilities/tabs';
import { Merchi } from '@merchi/sdk';
import { getCartCookie, getCartCookieToken, readHandoffCart, setCartCookie } from './utilities/cookie';
import { makeAddress, sanitizeAddressFields } from './utilities/address';
import { appendStyleSheetText } from './utilities/helpers';
import { makeJob } from './utilities/job';
import { makeProduct } from './utilities/product';
import {
  getSavedCheckoutCustomer,
  saveCheckoutAddress,
} from './utilities/local_storage';
import { makeUser } from './utilities/user';
import { persistTestCheckoutFlag, readTestCheckoutFlag } from './utilities/test_checkout';
import { reportAddCartItemFailure, reportCartFailure, CART_FAILURE_SOURCES } from './utilities/reportFailure';
import {
  installCartPageLeaveListener,
  shouldReportCartCreateFailure,
  withCartCreateNetworkRetry,
} from './utilities/cartCreateRetry';
import { isAutomatedClient } from './utilities/automatedClient';
import { canReplaceMissingCart } from './utilities/cartLoadFailure';
import { getCheckoutCartClient } from './utilities/checkoutCartClient';
import { shipmentAlreadyQuoted } from './utilities/shipment';
import {
  appendJobSourceToFormData,
  captureAndReadJobSource,
  cartNeedsSourceUpdate,
  jobSourceFieldsForApi,
} from './utilities/job_source';

const useCartBindingsEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export interface PropsCart {
  cart: any;
  cartClient?: any;
  setCart: (cartJson: any) => void;
  setCartClient: (client: any) => void;
  activeTabIndex: number;
  setActiveTabIndex: (index: number) => void;

  alert: Alert;
  alertError: (message: string) => void;
  alertSuccess: (message: string) => void;
  setAlert: (alert: Alert) => void;
  cartItem: any;
  classNameAlertError?: string;
  classNameAlertInfo?: string;
  classNameAlertSuccess?: string;
  classNameAlertWarning?: string;
  classNameBtn?: string;
  classNameBtnBack?: string;
  classNameBtnCartClear?: string;
  classNameBtnClose?: string;
  classNameBtnDanger?: string;
  classNameBtnDefault?: string;
  classNameBtnDownloadInvoice?: string;
  classNameBtnEditCartItem?: string;
  classNameBtnPrimary?: string;
  classNameBtnLink?: string;
  classNameBtnNext?: string;
  classNameBtnNextComplete?: string;
  classNameBtnPay?: string;
  classNameCartBody?: string;
  classNameCartFooter?: string;

  classNameCartFormCheckbox?: string;
  classNameCartFormGroup?: string;
  classNameCartFormGroupButton?: string;
  classNameCartFormGroupCheckbox?: string;
  classNameCartFormInput?: string;
  classNameCartFormLabelCheckbox?: string;
  classNameCartInputError?: string;
  classNameCartNav?: string;
  classNameCartRow?: string;
  classNameCartRowColumn?: string;
  classNameCartTabItem?: string;
  classNameCartTabItemLink?: string;
  classNameCartGoogleSuggestList?: string;
  classNameCartGoogleSuggestListItem?: string;

  classNameCartHeader?: string;
  classNameCartItemFeatureImage?: string;
  classNameCartItemInfo?: string;
  classNameCartItemInfoCell?: string;
  classNameCartItemInfoCellRight?: string;
  classNameCartItemInfoContainer?: string;
  classNameCartTab?: string;
  classNameCartTabPanel?: string;
  classNameCartTitle?: string;
  classNameCartTotalContainer?: string;
  classNameCartTotalItem?: string;
  classNameCartTotaListContainer?: string;
  classNameCartTotalItemPrice?: string;
  classNameClearCartContainer?: string;
  classNameClearCartText?: string;
  classNameCartToggleIconButton?: string;
  classNameListClientInfo?: string;
  classNameListContainer?: string;
  classNameListItem?: string;
  classNameListItemCartTotals?: string;
  classNameList?: string;
  classNameListInline?: string;
  classNameListUnstyled?: string;
  classNameLoadingTemplate?: string;
  classNameLoadingTemplateContainer?: string;
  classNameNoItems?: string;
  classNameShipmentOption?: string;
  classNameTable?: string;
  classNameTableContainer?: string;
  classNameVariationsList?: string;
  customSuccessMessage?: string;

  // Discount code input props
  discountButtonText?: string;
  discountClassName?: string;
  discountClassNameMainContainer?: string;
  discountClassNameButtonItemRemove?: string;
  discountClassNameButton?: string;
  discountClassNameButtonContainer?: string;
  discountClassNameErrorMessage?: string;
  discountClassNameInput?: string;
  discountClassNameListItem?: string;
  discountClassNameListItems?: string;
  discountClassNameInputContainer?: string;
  discountShowAppliedItems?: boolean;
  showDiscountCode?: boolean;

  domainId?: number;

  footer?: React.ReactElement;

  /** @deprecated No longer used; address lookup goes through the Merchi API. */
  googlePlacesLoaded?: boolean;
  hideHead?: boolean;

  invoiceJson: any;
  setInvoiceJson: (invoiceJson: any) => void;

  includeTheme?: boolean,
  initialiseCart?: boolean;

  cartSettingsInvalid: boolean;

  fetchingCart: boolean;
  setFetchingCart: (fetchingCart: boolean) => void;

  fetchingShipmentGroups: boolean;

  isCartModalOpen?: boolean;
  setIsCartModalOpen?: (isOpen: boolean) => void;
  onClickClose?: () => void;
  toggleCartModal: () => void;

  showCartItemInfo?: boolean;
  showUserTermsAndConditions?: boolean;
  productFormClassNames?: any;
  apiUrl?: string;

  updateCartShipmentAddress: (addressJson: any) => void;

  urlFrontend?: string;
  urlTrackingPage?: string;
  setCartItem: (cartItem: any) => void;

  tabs: Tab[];
  setTabs: (tabs: Tab[] | ((prev: Tab[]) => Tab[])) => void;

  clearCart: () => void;
  closeClearCart: () => void;

  setCartComplete: () => void;
  refetchCart: () => Promise<any>;

  createCartAndCookie: (callback?: () => void) => void;

  loadingTotals: boolean;
  setLoadingTotals: (loading: boolean) => void;

  setActiveTabAndEditDisabled: (nextTab: {tabId: number, tabIndexToSet: number, disabled: boolean}) => void;
  loading: boolean;

  getCartShipmentOptions?: () => void;
  recalculateShipmentQuotes?: (sourceCart: any) => Promise<any[] | undefined>;
}

const CartContext = createContext<PropsCart>({
  cart: {},
  cartClient: {},
  setCart: console.log,
  setCartClient: console.log,
  activeTabIndex: 0,
  setActiveTabIndex: console.log,

  alert: ({} as Alert),
  alertError: console.log,
  alertSuccess: console.log,
  setAlert: console.log,
  cartItem: {},
  classNameAlertError: undefined,
  classNameAlertInfo: undefined,
  classNameAlertSuccess: undefined,
  classNameAlertWarning: undefined,
  classNameBtn: undefined,
  classNameBtnBack: undefined,
  classNameBtnCartClear: undefined,
  classNameBtnClose: undefined,
  classNameBtnDanger: undefined,
  classNameBtnDefault: undefined,
  classNameBtnDownloadInvoice: undefined,
  classNameBtnEditCartItem: undefined,
  classNameBtnPrimary: undefined,
  classNameBtnLink: undefined,
  classNameBtnNext: undefined,
  classNameBtnNextComplete: undefined,
  classNameBtnPay: undefined,
  classNameCartBody: undefined,
  classNameCartFooter: undefined,
  classNameCartFormCheckbox: undefined,
  classNameCartFormGroup: undefined,
  classNameCartFormGroupButton: undefined,
  classNameCartFormGroupCheckbox: undefined,
  classNameCartFormInput: undefined,
  classNameCartInputError: undefined,
  classNameCartFormLabelCheckbox: undefined,
  classNameCartRow: undefined,
  classNameCartRowColumn: undefined,
  classNameCartTabItem: undefined,
  classNameCartTabItemLink: undefined,
  classNameCartGoogleSuggestList: undefined,
  classNameCartGoogleSuggestListItem: undefined,
  classNameCartHeader: undefined,
  classNameCartItemFeatureImage: undefined,
  classNameCartItemInfo: undefined,
  classNameCartItemInfoCell: undefined,
  classNameCartItemInfoCellRight: undefined,
  classNameCartItemInfoContainer: undefined,
  classNameCartNav: undefined,
  classNameCartTab: undefined,
  classNameCartTabPanel: undefined,
  classNameCartTitle: undefined,
  classNameCartTotalContainer: undefined,
  classNameCartTotalItem: undefined,
  classNameCartTotaListContainer: undefined,
  classNameCartTotalItemPrice: undefined,
  classNameCartToggleIconButton: undefined,
  classNameClearCartContainer: undefined,
  classNameClearCartText: undefined,
  classNameListClientInfo: undefined,
  classNameListContainer: undefined,
  classNameListItem: undefined,
  classNameListItemCartTotals: undefined,
  classNameList: undefined,
  classNameListInline: undefined,
  classNameListUnstyled: undefined,
  classNameLoadingTemplate: undefined,
  classNameLoadingTemplateContainer: undefined,
  classNameNoItems: undefined,
  classNameShipmentOption: undefined,
  classNameTable: undefined,
  classNameTableContainer: undefined,
  classNameVariationsList: undefined,
  customSuccessMessage: undefined,

  // Discount code input props
  discountButtonText: undefined,
  discountClassName: undefined,
  discountClassNameButton: undefined,
  discountClassNameButtonContainer: undefined,
  discountClassNameButtonItemRemove: undefined,
  discountClassNameErrorMessage: undefined,
  discountClassNameInput: undefined,
  discountClassNameInputContainer: undefined,
  discountClassNameListItem: undefined,
  discountClassNameListItems: undefined,
  discountClassNameMainContainer: undefined,
  discountShowAppliedItems: true,
  showDiscountCode: true,

  domainId: undefined,
  googlePlacesLoaded: false,
  hideHead: false,

  invoiceJson: {},
  setInvoiceJson: console.log,

  includeTheme: false,
  initialiseCart: true,

  cartSettingsInvalid: false,

  fetchingCart: false,
  setFetchingCart: console.log,

  fetchingShipmentGroups: false,

  isCartModalOpen: false,
  setIsCartModalOpen: console.log,
  onClickClose: undefined,
  toggleCartModal: console.log,

  productFormClassNames: {},
  showCartItemInfo: undefined,
  showUserTermsAndConditions: undefined,
  apiUrl: undefined,

  updateCartShipmentAddress: console.log,

  urlFrontend: undefined,
  urlTrackingPage: undefined,
  setCartItem: console.log,
  tabs: [tabShipment],
  setTabs: console.log,

  clearCart: console.log,
  closeClearCart: console.log,

  setCartComplete: console.log,
  refetchCart: async () => undefined,
  createCartAndCookie: console.log,

  loadingTotals: false,
  setLoadingTotals: console.log,
  setActiveTabAndEditDisabled: console.log,
  loading: false,

  getCartShipmentOptions: console.log,
  recalculateShipmentQuotes: async () => undefined,
});

export const useCartContext = () => useContext(CartContext);

interface PropsCartProvider {
  cart?: any;
  cartClient?: any;
  children: ReactNode;
  classNameAlertError?: string;
  classNameAlertInfo?: string;
  classNameAlertSuccess?: string;
  classNameAlertWarning?: string;
  classNameBtn?: string;
  classNameBtnBack?: string;
  classNameBtnCartClear?: string;
  classNameBtnClose?: string;
  classNameBtnDanger?: string;
  classNameBtnDefault?: string;
  classNameBtnDownloadInvoice?: string;
  classNameBtnEditCartItem?: string;
  classNameBtnPrimary?: string;
  classNameBtnNext?: string;
  classNameBtnNextComplete?: string;
  classNameBtnLink?: string;
  classNameBtnPay?: string;
  classNameCartBody?: string;
  classNameCartFooter?: string;
  classNameCartFormCheckbox?: string;
  classNameCartFormGroup?: string;
  classNameCartFormGroupButton?: string;
  classNameCartFormGroupCheckbox?: string;
  classNameCartFormInput?: string;
  classNameCartFormLabelCheckbox?: string;
  classNameCartInputError?: string;
  classNameCartRow?: string;
  classNameCartRowColumn?: string;
  classNameCartTabItem?: string;
  classNameCartTabItemLink?: string;
  classNameCartGoogleSuggestList?: string;
  classNameCartGoogleSuggestListItem?: string;
  classNameCartHeader?: string;
  classNameCartItemFeatureImage?: string;
  classNameCartItemInfo?: string;
  classNameCartItemInfoCell?: string;
  classNameCartItemInfoCellRight?: string;
  classNameCartNav?: string;
  classNameCartTab?: string;
  classNameCartTabPanel?: string;
  classNameCartTitle?: string;
  classNameCartTotalContainer?: string;
  classNameCartTotalItem?: string;
  classNameCartTotaListContainer?: string;
  classNameCartTotalItemPrice?: string;
  classNameCartToggleIconButton?: string;
  classNameClearCartContainer?: string;
  classNameClearCartText?: string;
  classNameListClientInfo?: string;
  classNameCartItemInfoContainer?: string;
  classNameList?: string;
  classNameListInline?: string;
  classNameListContainer?: string;
  classNameListItem?: string;
  classNameListItemCartTotals?: string;
  classNameListUnstyled?: string;
  classNameLoadingTemplate?: string;
  classNameLoadingTemplateContainer?: string;
  classNameNoItems?: string;
  classNameShipmentOption?: string;
  classNameTable?: string;
  classNameTableContainer?: string;
  classNameVariationsList?: string;
  customSuccessMessage?: string;

  // Discount code input props
  discountButtonText?: string;
  discountClassName?: string;
  discountClassNameMainContainer?: string;
  discountClassNameButtonItemRemove?: string;
  discountClassNameButton?: string;
  discountClassNameButtonContainer?: string;
  discountClassNameErrorMessage?: string;
  discountClassNameInput?: string;
  discountClassNameListItem?: string;
  discountClassNameListItems?: string;
  discountClassNameInputContainer?: string;
  discountShowAppliedItems?: boolean;
  showDiscountCode?: boolean;

  domainId?: number;
  /** @deprecated No longer used; address lookup goes through the Merchi API. */
  googlePlacesLoaded?: boolean;
  hideHead?: boolean;
  includeTheme?: boolean;
  initialiseCart?: boolean;

  isCartModalOpen?: boolean;
  setIsCartModalOpen?: (isOpen: boolean) => void;
  createCartAndCookie: (callback?: () => void) => void;

  onClickClose?: () => void;
  productFormClassNames?: any;
  showCartItemInfo?: boolean;
  showUserTermsAndConditions?: boolean;
  apiUrl?: string;
  urlFrontend?: string;
  urlTrackingPage?: string;

  getCartShipmentOptions?: () => void;
}

const CartProvider = ({
  cart: initCart = {},
  children,
  classNameAlertError = 'alert-danger',
  classNameAlertInfo = 'alert-info',
  classNameAlertSuccess = 'alert-success',
  classNameAlertWarning = 'alert-warning',
  classNameBtn = 'btn',
  classNameBtnBack = 'btn-lg btn-default',
  classNameBtnCartClear = 'btn-lg btn-danger',
  classNameBtnClose = 'merchi-btn-close',
  classNameBtnDanger = 'btn btn-md btn-danger',
  classNameBtnDefault = 'btn btn-md btn-default',
  classNameBtnDownloadInvoice = 'btn btn-lg btn-primary',
  classNameBtnEditCartItem = 'btn btn-lg btn-primary ml-auto',
  classNameBtnPrimary = 'btn btn-md btn-primary',
  classNameBtnLink = 'btn-md btn-link',
  classNameBtnNext = 'btn-lg btn-primary ml-auto',
  classNameBtnNextComplete = 'btn-lg btn-success ml-auto',
  classNameBtnPay = 'btn-lg btn-primary width-full',
  classNameCartBody = 'merchi-cart-body',
  classNameCartFooter = 'merchi-cart-footer',
  classNameCartFormCheckbox = 'form-check-input',
  classNameCartFormGroup = 'form-group merchi-form-group',
  classNameCartFormGroupButton = 'merchi-form-group-button',
  classNameCartFormGroupCheckbox = 'form-check',
  classNameCartFormInput = 'form-control',
  classNameCartFormLabelCheckbox = '',
  classNameCartInputError = 'text-danger',
  classNameCartNav = 'nav merchi-nav-tabs merchi-nav merchi-nav-fill merchi-nav-pills',
  classNameCartRow = 'merchi-row',
  classNameCartRowColumn = 'merchi-column',
  classNameCartTabItem = 'nav-item merchi-nav-item',
  classNameCartTabItemLink = 'merchi-nav-link',
  classNameCartToggleIconButton = 'cart-icon-button-class',
  classNameCartGoogleSuggestList = 'merchi-cart-google-suggest-list',
  classNameCartGoogleSuggestListItem = 'merchi-cart-google-suggest-list-item',
  classNameCartHeader = 'merchi-cart-header',
  classNameCartItemFeatureImage = 'img-rounded m-10',
  classNameCartItemInfo = 'text-muted font-weight-normal font-italic',
  classNameCartItemInfoCell = 'border-0 align-middle',
  classNameCartItemInfoCellRight = 'border-0 align-middle text-right',
  classNameCartItemInfoContainer = 'ml-3 d-inline-block align-middle',
  classNameCartTab = 'merchi-tab-content',
  classNameCartTabPanel = 'merchi-tab-panel',
  classNameCartTitle = 'merchi-cart-title',
  classNameCartTotalContainer = 'merchi-cart-total-container',
  classNameCartTotaListContainer = 'merchi-cart-total-list-container',
  classNameCartTotalItem = 'merchi-cart-total-item',
  classNameCartTotalItemPrice = 'merchi-cart-total-item-price',
  classNameClearCartContainer = 'merchi-cart-clear-container',
  classNameClearCartText = 'merchi-cart-clear-text',
  classNameListClientInfo = 'merchi-cart-client-info-list',
  classNameList = 'list-group',
  classNameListInline = 'list-inline',
  classNameListUnstyled = 'list-unstyled',
  classNameListContainer = 'pb-2',
  classNameListItem = 'list-group-item',
  classNameListItemCartTotals = 'list-group-item d-flex justify-content-between align-items-center',
  classNameLoadingTemplate = 'merchi-loading-template',
  classNameLoadingTemplateContainer = 'merchi-loading-template-container',
  classNameNoItems = 'merchi-no-cart-items',
  classNameShipmentOption = 'merchi-shipment-option',
  classNameTable = 'table',
  classNameTableContainer = 'table-responsive',
  classNameVariationsList = 'list-unstyled list-inline',
  customSuccessMessage,
  domainId,

  // Discount code input props
  discountButtonText = 'Apply',
  discountClassName = 'merchi-discount-group-container',
  discountClassNameButton = 'btn btn-primary btn-lg',
  discountClassNameButtonContainer = 'col-auto',
  discountClassNameButtonItemRemove = 'btn btn-sm btn-link',
  discountClassNameErrorMessage = 'text-danger',
  discountClassNameInput = 'form-control input-lg',
  discountClassNameInputContainer,
  discountClassNameListItem = 'list-group-item d-flex align-items-center justify-content-between mt-2',
  discountClassNameListItems = 'list-group',
  discountClassNameMainContainer,
  discountShowAppliedItems = true,
  showDiscountCode = true,

  googlePlacesLoaded = false,
  hideHead = false,
  includeTheme = false,
  initialiseCart = true,

  isCartModalOpen,
  setIsCartModalOpen,
  onClickClose,

  productFormClassNames = {},
  showUserTermsAndConditions = true,
  showCartItemInfo = true,
  apiUrl = 'https://api.merchi.co/v6/',
  urlFrontend = 'https://merchi.co/',
  urlTrackingPage,
}: PropsCartProvider) => {
  const merchi = new Merchi();
  const [cart, setCart] = useState(({...initCart} as any));
  const [cartClient, setCartClient] = useState((null as any));

  const [isOpen, setIsOpen] = useState(false);

  const [activeTabIndex, setActiveTabIndex] = useState(0);
  const [tabs, setTabs] = useState([...initTabs]);

  function setActiveTabAndEditDisabled(nextTab: {tabId: number, tabIndexToSet: number, disabled: boolean}) {
    const { tabId, tabIndexToSet, disabled } = nextTab;
    setTabs((prev) => {
      const index =
        tabIndexToSet >= 0 && tabIndexToSet < prev.length
          ? tabIndexToSet
          : prev.findIndex((t) => t.tabId === tabId);
      if (index < 0 || index >= prev.length) {
        return prev;
      }
      const next = [...prev];
      next[index] = { ...next[index], disabled };
      return next;
    });
    setActiveTabIndex(tabId);
  }

  const [cartItem, setCartItem] = useState(({} as any));

  const [alert, setAlert] = useState<Alert & { fromInitialization?: boolean }>({
    icon: faInfoCircle,
    message: '',
    show: false,
    title: '',
    type: 'info',
  });

  function alertSuccess(message: string) {
    setAlert({
      icon: faCheckCircle,
      message,
      show: true,
      title: 'Success!',
      type: 'success',
    });
  }

  function showCartError(message: string, fromInitialization: boolean) {
    setAlert({
      icon: faExclamationTriangle,
      message,
      show: true,
      title: 'Error!',
      type: 'danger',
      fromInitialization,
    });
  }

  function alertError(message: string) {
    showCartError(message, false);
  }

  function dismissInitializationError() {
    setAlert(previous => previous.fromInitialization && previous.show
      ? { ...previous, show: false }
      : previous);
  }

  function closeClearCart() {
    setActiveTabIndex(tabIdItems);
  }

  const [fetchingCart, setFetchingCart] = useState(false);
  const [cartSettingsInvalid, setCartSettingsInvalid] = useState(false);
  const appliedHandoffCart = useRef<string | null>(null);
  const cartInitializations = useRef(new Map<
    number | undefined, Promise<{ skippedCreation: boolean; cart?: any }>
  >());
  const cartsForNewItems = useRef(new Map<number | undefined, Promise<any>>());

  async function attachSavedClientIfNeeded(cartJson: any) {
    if (cartJson?.client?.id) {
      setCartClient(cartJson.client);
      return cartJson;
    }
    const savedCustomer = getSavedCheckoutCustomer(domainId);
    if (!savedCustomer?.id) {
      setCartClient(null);
      return cartJson;
    }
    try {
      const cartToken =
        cartJson.token || (await getCartCookieToken(domainId as number));
      const clientEnt = makeUser({ id: savedCustomer.id }, true);
      const cartEnt = makeCart({ ...cartJson }, false, cartToken);
      cartEnt.client = clientEnt;
      const savedCart = await cartEnt.save({ embed: cartEmbed });
      const nextCart = savedCart.toJson();
      if (nextCart?.client?.id) {
        setCartClient(nextCart.client);
        return nextCart;
      }
    } catch {
      // Stale saved customer id — leave customer forms available.
    }
    setCartClient(null);
    return cartJson;
  }

  // Create cart and save cart cookie
  async function createCartAndCookie(callback?: () => void, initializing = false) {
    setFetchingCart(true);
    try {
      const isTest = readTestCheckoutFlag();
      const jobSource = jobSourceFieldsForApi(captureAndReadJobSource());
      const cart = makeCart({domain: {id: domainId}, isTest}, true);
      const query: Array<[string, string]> = [
        ['embed', JSON.stringify(cartEmbed)],
        ['skip_rights', 'y'],
      ];
      if (isTest) query.push(['is_test', 'true']);
      const created = await withCartCreateNetworkRetry(() =>
        merchi.authenticatedFetch('/carts/', {
          method: 'POST',
          body: appendJobSourceToFormData(cart.toFormData() as FormData, jobSource),
          // authenticatedFetch appends tokens onto this array.
          query: query.map(([key, value]) => [key, value]),
        }) as Promise<{ cart: any }>,
      );
      cart.fromJson(created.cart);
      let cartJson = await cart.toJson();
      if (domainId) setCartCookie(Number(domainId), cartJson, undefined, isTest);
      cartJson = await attachSavedClientIfNeeded(cartJson);
      setCart({...cartJson});
      dismissInitializationError();
      if (callback) callback();
      return cartJson;
    } catch (e: any) {
      if (shouldReportCartCreateFailure(e)) {
        reportCartFailure(e, CART_FAILURE_SOURCES.create);
        showCartError(e?.errorMessage || e?.message || 'Unable to fetch cart.', initializing);
      }
    } finally {
      setFetchingCart(false);
    }
    return undefined;
  }

  async function requestNewCart(callback?: () => void) {
    await createCartAndCookie(callback);
  }

  async function getCart(cartIdAndToken: Array<string>) {
    const id = Number(cartIdAndToken[0]);

    // Set the cart token on the merchi entity
    if (cartIdAndToken[1]) merchi.cartToken = cartIdAndToken[1];
    setFetchingCart(true);
    try {
      const cart = await merchi.Cart.get(id, {embed: cartEmbed});
      let cartJson = await cart.toJson();
      const isTest = readTestCheckoutFlag();
      if (Boolean(cartJson.isTest) !== isTest) {
        return await createCartAndCookie(undefined, true);
      }
      // A paid cart can be read but cannot be edited by the shopper.
      // Restore it before attribution or saved customer writes.
      if (cartJson.invoice?.unpaid === false) {
        setCartClient(cartJson.client?.id ? cartJson.client : null);
        setCart({ ...cartJson });
        dismissInitializationError();
        return cartJson;
      }
      const jobSource = jobSourceFieldsForApi(captureAndReadJobSource());
      if (cartNeedsSourceUpdate(cartJson, jobSource)) {
        const saved = await merchi.authenticatedFetch(`/carts/${cart.id}/`, {
          method: 'PATCH',
          body: appendJobSourceToFormData(cart.toFormData() as FormData, jobSource),
          query: [
            ['embed', JSON.stringify(cartEmbed)],
            ['skip_rights', 'y'],
          ],
        });
        cart.fromJson(saved.cart);
        cartJson = cart.toJson();
      }
      if (stripeIsValidAndActive(cartJson) || isTest) {
        cartJson = await attachSavedClientIfNeeded(cartJson);
        setCart({...cartJson});
        dismissInitializationError();
        return cartJson;
      } else {
        console.error(
          `MErhci cart error: Stripe payment ` +
          `options have not been correctly set up. ` +
          `Check the company profile payment options tab ` +
          `to set and edit stripe payment options.`
        );
        setCartSettingsInvalid(true);
      }
    } catch(e: any){
      if (canReplaceMissingCart(e)) {
        return await createCartAndCookie(undefined, true);
      } else {
        // A network/server/auth failure does not mean the saved cart is gone.
        // Preserve its cookie and contents so the shopper can retry the read.
        reportCartFailure(e, CART_FAILURE_SOURCES.load);
        showCartError(e?.errorMessage || e?.message || 'Unable to load cart. Please try again.', true);
      }
    } finally {
      setFetchingCart(false);
    }
    return undefined;
  }

  // A checkout link can name the cart. Remember it once, then keep using the cookie
  // so a later refetch does not put that cart back after the shopper replaced it.
  async function adoptHandoffCart() {
    if (typeof window === 'undefined' || !domainId) return;
    const raw = new URLSearchParams(window.location.search).get('cart');
    if (!raw || raw === appliedHandoffCart.current) return;
    const handoff = readHandoffCart(window.location.search);
    if (!handoff) return;
    appliedHandoffCart.current = raw;
    await setCartCookie(Number(domainId), { id: handoff[0], token: handoff[1] });
  }

  function actionGetMerchiCart(allowCreation = true): Promise<any> {
    let active = cartInitializations.current.get(domainId);
    // Mount, modal opening and explicit callers may run before React commits
    // fetchingCart. Share the whole cookie lookup/read-or-create operation.
    if (!active) {
      active = Promise.resolve().then(async () => {
        await adoptHandoffCart();
        const cartIdAndToken = await getCartCookie((domainId as number));
        if (cartIdAndToken) {
          return { skippedCreation: false, cart: await getCart(cartIdAndToken) };
        } else if (allowCreation) {
          return { skippedCreation: false, cart: await createCartAndCookie(undefined, true) };
        }
        return { skippedCreation: true };
      }).finally(() => {
        cartInitializations.current.delete(domainId);
      });
      cartInitializations.current.set(domainId, active);
    }
    return active.then(result => {
      // An explicit caller can join passive startup before its cookie lookup
      // finishes. Once that no-op completes, create through the same shared
      // initialization path so concurrent explicit callers still issue one POST.
      if (result.skippedCreation && allowCreation) return actionGetMerchiCart();
      return result.cart;
    });
  }

  function getCartForNewItem() {
    let pending = cartsForNewItems.current.get(domainId);
    if (!pending) {
      // Reload the cart before adding: checkout in another tab may have paid it.
      pending = actionGetMerchiCart().then(currentCart => {
        if (currentCart?.invoice?.unpaid === false) {
          return createCartAndCookie(undefined, true);
        }
        return currentCart;
      }).finally(() => {
        cartsForNewItems.current.delete(domainId);
      });
      cartsForNewItems.current.set(domainId, pending);
    }
    return pending;
  }

  async function clearCart(callback?: () => void) {
    await createCartAndCookie(() => {
      setAlert(previous => ({ ...previous, show: false }));
      if (callback) callback();
      closeClearCart();
    });
  }

  const [fetchingShipmentGroups, setFetchingShipmentGroups] = useState(false);
  async function updateCartShipmentAddress(address: any) {
    const cartId = cart?.id;
    if (!cartId || cart.invoice?.unpaid === false) return;

    setFetchingShipmentGroups(true);
    try {
      const shipmentApi = await getCheckoutCartClient(cart, domainId, merchi.backendUri);
      if (!shipmentApi) {
        alertError('Unable to verify this cart. Reload checkout and try again.');
        return;
      }

      const addressFields = sanitizeAddressFields(address);
      const cartEnt = new shipmentApi.Cart().fromJson(cart);
      cartEnt.receiverAddress = makeAddress(addressFields, true);
      const savedCart = await cartEnt.save({embed: cartEmbed});
      const cartJson = savedCart.toJson();
      saveCheckoutAddress(domainId, addressFields);
      const cartWithShipmentGroups = await shipmentApi.authenticatedFetch(
        `/generate-cart-shipment-quotes/${cartId}/`,
        {method: 'GET'}
      );

      setCart((current: any) => current?.id === cartId ? {
        ...cartJson,
        shipmentGroups: cartWithShipmentGroups.shipmentGroups || []
      } : current);
    } catch (e: any) {
      reportCartFailure(e, CART_FAILURE_SOURCES.update);
      alertError(e.errorMessage || e.message || 'Unable to set address');
    } finally {
      setFetchingShipmentGroups(false);
    }
  }

  async function recalculateShipmentQuotes(sourceCart: any) {
    const cartId = sourceCart?.id;
    if (!cartId || sourceCart.invoice?.unpaid === false) return undefined;
    if (!shipmentAlreadyQuoted(sourceCart)) return undefined;

    setFetchingShipmentGroups(true);
    try {
      const shipmentApi = await getCheckoutCartClient(sourceCart, domainId, merchi.backendUri);
      if (!shipmentApi) {
        alertError('Unable to update shipping. Choose shipping again before paying.');
        return undefined;
      }
      const cartWithGroups = await shipmentApi.authenticatedFetch(
        `/generate-cart-shipment-quotes/${cartId}/`,
        { method: 'GET' }
      );
      return cartWithGroups.shipmentGroups || [];
    } catch (e: any) {
      reportCartFailure(e, CART_FAILURE_SOURCES.shipping);
      alertError(
        e.errorMessage || e.message || 'Unable to update shipping. Choose shipping again before paying.'
      );
      return undefined;
    } finally {
      setFetchingShipmentGroups(false);
    }
  }

  async function getCartShipmentOptions() {
    const cartId = cart?.id;
    if (!cartId) return;

    setFetchingShipmentGroups(true);
    try {
      const shipmentApi = await getCheckoutCartClient(cart, domainId, merchi.backendUri);
      if (!shipmentApi) {
        alertError('Unable to verify this cart. Reload checkout and try again.');
        return;
      }
      const cartWithGroups = await shipmentApi.authenticatedFetch(
        `/generate-cart-shipment-quotes/${cartId}/`,
        {method: 'GET'}
      );
      setCart((current: any) => current?.id === cartId ? {
        ...current,
        shipmentGroups: cartWithGroups.shipmentGroups || []
      } : current);
    } catch (e: any) {
      reportCartFailure(e, CART_FAILURE_SOURCES.shipping);
      alertError(e.errorMessage || e.message || 'Unable to fetch shipment options');
    } finally {
      setFetchingShipmentGroups(false);
    }
  }

  async function getMerchiCartValues() {
    const { cartItems, currency, subtotalCost, taxAmount, totalCost } = (cart as any);
    const cartItemsCount = cartItems ? cartItems.length : 0;
    return {
      cart,
      cartItemsCount,
      currency: currency || '',
      subtotalCost: subtotalCost || 0,
      taxAmount: taxAmount || 0,
      totalCost: totalCost || 0,
    };
  }

  async function isMerchiCartFetching() {
    return fetchingCart;
  }

  const [loading, setLoading] = useState(false);

  // Fetch the associated cart theme via the cart domain.
  async function actionFetchTheme() {
    setLoading(true);
    try {
      const domain = await merchi.Domain.get(domainId, {embed: {activeTheme: {mainCss: {}}}});
      const theme = domain.activeTheme;
      await appendStyleSheetText(theme.mainCss, () => setLoading(false));
    } catch (e: any) {
      alertError(e.errorMessage || e.message || 'Error fetching domain theme.');
      setLoading(false);
    }
  }

  async function setCartComplete() {
    await createCartAndCookie();
    location.reload();
  }

  async function refetchCart() {
    return await actionGetMerchiCart();
  }

  const [invoiceJson, setInvoiceJson] = useState({});

  const [loadingTotals, setLoadingTotals] = useState(false);

  async function addCartItem(
    jobJson: any,
    onSuccess: (cartItem: any) => void,
    onError: (e: any) => void,
  ) {
    setFetchingCart(true);
    try {
      const jobEnt = makeJob(jobJson, true);
      const cartItemProduct = makeProduct({ id: (jobEnt.product as any).id });
      const readyCart = await getCartForNewItem();
      if (!readyCart?.id) throw new Error('Unable to initialize cart. Please try again.');
      setFetchingCart(true);
      const cartToken = readyCart.token || await getCartCookieToken((domainId as number));
      const cartEnt = makeCart(readyCart, false, cartToken);
      const cartItemEnt = makeCartItem({}, true);

      cartItemEnt.cart = cartEnt;
      cartItemEnt.quantity = jobEnt.quantity;
      cartItemEnt.product = cartItemProduct;
      cartItemEnt.variations = jobEnt.variations;
      cartItemEnt.variationsGroups = jobEnt.variationsGroups;
      cartItemEnt.taxType = jobEnt.taxType;
      cartItemEnt.ownDrafts = jobEnt.ownDrafts;
      cartItemEnt.clientFiles = jobEnt.clientFiles;
      cartItemEnt.tags = jobEnt.tags;
      if (typeof jobJson.designInputNotes === 'string' && jobJson.designInputNotes) {
        cartItemEnt.notes = jobJson.designInputNotes;
      }
      const item = await cartItemEnt.create();
      const itemJson = await item.toJson();
      const groups = await recalculateShipmentQuotes(readyCart);
      if (groups) {
        setCart((current: any) => current?.id === readyCart.id ? {
          ...current,
          shipmentGroups: groups,
        } : current);
      }
      onSuccess(itemJson);
    } catch(e: any) {
      reportAddCartItemFailure(e, onError);
    } finally {
      setFetchingCart(false);
    }
  }

  const toggleCartModal = () => {
    const newIsOpen = setIsCartModalOpen ? !isCartModalOpen : !isOpen;
  
    // Toggle the modal state
    if (setIsCartModalOpen) {
      setIsCartModalOpen(newIsOpen);
    } else {
      setIsOpen(newIsOpen);
    }
  
    // Refetch the cart if the modal is opening
    if (newIsOpen) {
      refetchCart();
    }
  };
  
  // Publish only committed providers. Suspense can discard render-time state,
  // so exposing these closures during render can strand a successful cart POST.
  useCartBindingsEffect(() => {
    const bindings = {
      addCartItem,
      toggleCartOpen: toggleCartModal,
      getCart: async () => { await actionGetMerchiCart(); },
      getMerchiCartValues,
      isMerchiCartFetching,
      setCartComplete,
      refetchCart,
      createCartAndCookie: requestNewCart,
    };
    Object.assign(window, bindings);
    return () => {
      for (const [name, binding] of Object.entries(bindings)) {
        if ((window as any)[name] === binding) delete (window as any)[name];
      }
    };
  });

  useEffect(() => {
    installCartPageLeaveListener();
    persistTestCheckoutFlag();
    if (domainId) actionGetMerchiCart(!isAutomatedClient());
    if (domainId && includeTheme) actionFetchTheme(); 
  }, [domainId]);
  return (
    <CartContext.Provider
      value={{
        cart,
        setCart,

        cartClient,
        setCartClient,

        cartSettingsInvalid, // if true do show error to user about settings

        activeTabIndex,
        setActiveTabIndex,
        alert,
        alertSuccess,
        alertError,
        setAlert,
        cartItem,
        setCartItem,
        classNameAlertError,
        classNameAlertInfo,
        classNameAlertSuccess,
        classNameAlertWarning,
        classNameBtn,
        classNameBtnBack,
        classNameBtnCartClear,
        classNameBtnClose,
        classNameBtnDanger,
        classNameBtnDefault,
        classNameBtnDownloadInvoice,
        classNameBtnEditCartItem,
        classNameBtnPrimary,
        classNameBtnLink,
        classNameBtnNext,
        classNameBtnNextComplete,
        classNameBtnPay,
        classNameCartBody,
        classNameCartFooter,
        classNameCartFormCheckbox,
        classNameCartFormGroup,
        classNameCartFormGroupButton,
        classNameCartFormGroupCheckbox,
        classNameCartFormInput,
        classNameCartFormLabelCheckbox,
        classNameCartInputError,
        classNameCartNav,
        classNameCartRow,
        classNameCartRowColumn,
        classNameCartTabItem,
        classNameCartTabItemLink,
        classNameCartToggleIconButton,
        classNameCartGoogleSuggestList,
        classNameCartGoogleSuggestListItem,
        classNameCartHeader,
        classNameCartItemFeatureImage,
        classNameCartItemInfo,
        classNameCartItemInfoCell,
        classNameCartItemInfoCellRight,
        classNameCartItemInfoContainer,
        classNameCartTab,
        classNameCartTabPanel,
        classNameCartTitle,
        classNameCartTotalContainer,
        classNameCartTotalItem,
        classNameCartTotaListContainer,
        classNameCartTotalItemPrice,
        classNameClearCartContainer,
        classNameClearCartText,
        classNameListClientInfo,
        classNameList,
        classNameListInline,
        classNameListContainer,
        classNameListItem,
        classNameListItemCartTotals,
        classNameListUnstyled,
        classNameLoadingTemplate,
        classNameLoadingTemplateContainer,
        classNameNoItems,
        classNameShipmentOption,
        classNameTable,
        classNameTableContainer,
        classNameVariationsList,
        customSuccessMessage,

        discountButtonText,
        discountClassName,
        discountClassNameButton,
        discountClassNameButtonContainer,
        discountClassNameButtonItemRemove,
        discountClassNameErrorMessage,
        discountClassNameInput,
        discountClassNameInputContainer,
        discountClassNameListItem,
        discountClassNameListItems,
        discountClassNameMainContainer,
        discountShowAppliedItems,
        showDiscountCode,

        fetchingCart, // boolean indicator true when fetching cart
        setFetchingCart,

        fetchingShipmentGroups, // boolean for fetching shipment groups

        domainId,
        googlePlacesLoaded,
        hideHead,

        invoiceJson,
        setInvoiceJson,

        includeTheme,
        initialiseCart,

        isCartModalOpen: typeof isCartModalOpen !== 'undefined' ? isCartModalOpen : isOpen, // Control the cart modal open and closed
        toggleCartModal,

        onClickClose,
        productFormClassNames,
        showUserTermsAndConditions,
        apiUrl,

        updateCartShipmentAddress,

        urlFrontend,
        urlTrackingPage,

        tabs,
        setTabs,

        clearCart, // Resets the cart and it's values
        closeClearCart,

        setCartComplete, // creates a token and cart and then reloads the page
        refetchCart, // used to refetch the cart
        createCartAndCookie: requestNewCart, // creates a new cart and cookie

        loading,

        showCartItemInfo,

        loadingTotals,
        setLoadingTotals,

        setActiveTabAndEditDisabled,

        getCartShipmentOptions, // refetch of the shipment quote options
        recalculateShipmentQuotes,
      } as PropsCart}
    >
      {children}
    </CartContext.Provider>
  );
};

export default CartProvider;
