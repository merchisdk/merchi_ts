import { addressHasContent, SavedCheckoutAddress } from './local_storage';

export const shipmentFormId = '_shipment-address-form-id';

export function cartItemsNeedShipment(cart: any) {
  const { cartItems = [] } = cart;
  for (let i = 0; i < cartItems.length; i++) {
    if (cartItems[i].product && cartItems[i].product.needsShipping) {
      return true;
    }
  }
  return false;
}

export function shipmentGroupsHaveQuotes(groups?: any[] | null) {
  if (!groups?.length) return false;
  return groups.some(
    (group) => Array.isArray(group?.quotes) && group.quotes.length > 0
  );
}

export function shipmentAlreadyQuoted(cart?: {
  receiverAddress?: SavedCheckoutAddress | null;
  shipmentGroups?: any[] | null;
} | null) {
  if (!cart) return false;
  if (addressHasContent(cart.receiverAddress)) return true;
  return Array.isArray(cart.shipmentGroups) && cart.shipmentGroups.length > 0;
}

/** True when every item that needs shipping is listed on a shipment group. */
export function shipmentGroupsCoverShippingItems(
  cartItems?: any[] | null,
  groups?: any[] | null,
) {
  const shippingItems = (cartItems || []).filter(
    (item) => item && !item.archived && item.product?.needsShipping && item.id != null
  );
  if (!shippingItems.length) return true;
  const covered = new Set<number | string>();
  for (const group of groups || []) {
    for (const item of group?.cartItems || []) {
      if (item?.id != null) covered.add(item.id);
    }
  }
  return shippingItems.every((item) => covered.has(item.id));
}

export type CheckoutShipmentHydrationAction =
  | 'apply-saved-address'
  | 'refresh-quotes'
  | null;

/**
 * When checkout hydrates a saved address (localStorage) the form shows it,
 * but quotes are only fetched after the user edits the field. Returning
 * `apply-saved-address` means the cart still needs that address applied so
 * quotes can be generated; `refresh-quotes` means the cart already has an
 * address but the saved options are missing or do not cover every item.
 */
export function checkoutShipmentHydrationAction(options: {
  cartAddress?: SavedCheckoutAddress | null;
  savedAddress?: SavedCheckoutAddress | null;
  shipmentGroups?: any[] | null;
  cartItems?: any[] | null;
}): CheckoutShipmentHydrationAction {
  const hasCartAddress = addressHasContent(options.cartAddress);
  const hasSavedAddress = addressHasContent(options.savedAddress);
  const hasQuotes = shipmentGroupsHaveQuotes(options.shipmentGroups);
  const covered = shipmentGroupsCoverShippingItems(
    options.cartItems,
    options.shipmentGroups,
  );
  if (!hasCartAddress && hasSavedAddress) return 'apply-saved-address';
  if (hasCartAddress && (!hasQuotes || !covered)) return 'refresh-quotes';
  return null;
}
