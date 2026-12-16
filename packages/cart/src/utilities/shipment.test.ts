import {
  checkoutShipmentHydrationAction,
  shipmentAlreadyQuoted,
  shipmentGroupsCoverShippingItems,
  shipmentGroupsHaveQuotes,
} from './shipment';

const savedAddress = {
  lineOne: '32 Bridge St',
  city: 'Brighton',
  state: 'VIC',
  postcode: '3186',
  country: 'AU',
};

describe('shipmentGroupsHaveQuotes', () => {
  it('is false when groups are missing or empty', () => {
    expect(shipmentGroupsHaveQuotes(undefined)).toBe(false);
    expect(shipmentGroupsHaveQuotes([])).toBe(false);
    expect(shipmentGroupsHaveQuotes([{ quotes: [] }])).toBe(false);
  });

  it('is true when any group has quotes', () => {
    expect(
      shipmentGroupsHaveQuotes([{ quotes: [] }, { quotes: [{ id: 1 }] }])
    ).toBe(true);
  });
});

describe('shipmentGroupsCoverShippingItems', () => {
  const shippingItem = { id: 7, product: { needsShipping: true } };

  it('is true when nothing in the cart needs shipping', () => {
    expect(shipmentGroupsCoverShippingItems(
      [{ id: 7, product: { needsShipping: false } }],
      [],
    )).toBe(true);
  });

  it('is false when a shipping item is missing from the quoted groups', () => {
    expect(shipmentGroupsCoverShippingItems(
      [shippingItem, { id: 8, product: { needsShipping: true } }],
      [{ cartItems: [{ id: 7 }], quotes: [{ id: 1 }] }],
    )).toBe(false);
  });

  it('is true when every shipping item is in a group', () => {
    expect(shipmentGroupsCoverShippingItems(
      [shippingItem],
      [{ cartItems: [{ id: 7 }], quotes: [{ id: 1 }] }],
    )).toBe(true);
  });
});

describe('shipmentAlreadyQuoted', () => {
  it('is true once an address or a shipment group exists', () => {
    expect(shipmentAlreadyQuoted(null)).toBe(false);
    expect(shipmentAlreadyQuoted({})).toBe(false);
    expect(shipmentAlreadyQuoted({ receiverAddress: savedAddress })).toBe(true);
    expect(shipmentAlreadyQuoted({ shipmentGroups: [{ id: 1 }] })).toBe(true);
  });
});

describe('checkoutShipmentHydrationAction', () => {
  it('applies a localStorage address when the cart has none', () => {
    expect(
      checkoutShipmentHydrationAction({
        cartAddress: {},
        savedAddress,
        shipmentGroups: [],
      })
    ).toBe('apply-saved-address');
  });

  it('refreshes quotes when the cart already has an address but no options', () => {
    expect(
      checkoutShipmentHydrationAction({
        cartAddress: savedAddress,
        savedAddress,
        shipmentGroups: [],
      })
    ).toBe('refresh-quotes');
  });

  it('does nothing when quotes are already available', () => {
    expect(
      checkoutShipmentHydrationAction({
        cartAddress: savedAddress,
        savedAddress,
        shipmentGroups: [{ quotes: [{ id: 9 }] }],
      })
    ).toBe(null);
  });

  it('refreshes quotes when a new shipping item is not in a group', () => {
    expect(
      checkoutShipmentHydrationAction({
        cartAddress: savedAddress,
        savedAddress,
        cartItems: [
          { id: 7, product: { needsShipping: true } },
          { id: 8, product: { needsShipping: true } },
        ],
        shipmentGroups: [{ quotes: [{ id: 9 }], cartItems: [{ id: 7 }] }],
      })
    ).toBe('refresh-quotes');
  });

  it('does nothing when the quoted groups already cover every shipping item', () => {
    expect(
      checkoutShipmentHydrationAction({
        cartAddress: savedAddress,
        savedAddress,
        cartItems: [{ id: 7, product: { needsShipping: true } }],
        shipmentGroups: [{ quotes: [{ id: 9 }], cartItems: [{ id: 7 }] }],
      })
    ).toBe(null);
  });

  it('does nothing when neither cart nor localStorage has an address', () => {
    expect(
      checkoutShipmentHydrationAction({
        cartAddress: {},
        savedAddress: {},
        shipmentGroups: [],
      })
    ).toBe(null);
  });
});
