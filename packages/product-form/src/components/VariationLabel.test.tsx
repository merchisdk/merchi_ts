(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import * as React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useForm } from 'react-hook-form';
import VariationLabel from './VariationLabel';
import { FieldType } from '../utils/types';

let mockContextValue: any;
const formApi: { setValue: (name: string, value: unknown) => void } = {
  setValue: () => undefined,
};

jest.mock('@merchi/sdk', () => {
  class VariationField {
    static property() {
      return () => undefined;
    }
  }
  class Merchi {}
  return { Merchi, VariationField };
}, { virtual: true });

jest.mock('../context/MerchiProductFormProvider', () => ({
  useMerchiFormContext: () => mockContextValue,
}));

jest.mock('./VariationFieldInputInstructions', () => () => null);

function design(extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    widthMm: 80,
    heightMm: 40,
    coverage: 0.5,
    ...extra,
  });
}

function embroideryVariation(
  field: Record<string, unknown>,
  extras: Record<string, unknown> = {},
) {
  return {
    onceOffCost: 99,
    unitCost: 9,
    currency: 'AUD',
    cost: 0,
    variationField: {
      name: 'Logo',
      fieldType: FieldType.EMBROIDERY,
      currency: 'AUD',
      embroideryInputMode: 'file',
      ...field,
    },
    ...extras,
  };
}

function Host({
  variation,
  name = 'variations[0]',
  hideCost = false,
  forceHideCost,
  product,
  defaultValues,
}: {
  variation: any;
  name?: string;
  hideCost?: boolean;
  forceHideCost?: boolean;
  product?: any;
  defaultValues: Record<string, unknown>;
}) {
  const hookForm = useForm({ defaultValues });
  formApi.setValue = hookForm.setValue;
  mockContextValue = {
    control: hookForm.control,
    hideCost,
    loading: false,
    product,
  };
  return (
    <VariationLabel
      forceHideCost={forceHideCost}
      name={name}
      variation={variation}
    />
  );
}

function mount(props: React.ComponentProps<typeof Host>) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  let root: Root;
  act(() => {
    root = createRoot(host);
    root.render(<Host {...props} />);
  });
  return {
    host,
    unmount() {
      act(() => root.unmount());
      host.remove();
    },
  };
}

function costText(host: HTMLElement) {
  return host.querySelector('.merchi-embed-form_variation-cost-detail')?.textContent ?? '';
}

function valuesFor(value: string, files: any[] = [], quantity = 1) {
  return {
    quantity,
    variations: [{ value, variationFiles: files }],
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

test('shows no embroidery cost when there is no design yet', () => {
  const field = {
    variationCost: 40,
    variationUnitCost: 3,
    colourVariationCost: 19.85,
  };
  const empty = mount({
    variation: embroideryVariation(field),
    defaultValues: valuesFor(''),
  });
  expect(empty.host.textContent).toContain('Logo');
  expect(costText(empty.host)).toBe('');
  empty.unmount();

  const sizedOnly = mount({
    variation: embroideryVariation(field),
    defaultValues: valuesFor(design()),
  });
  expect(costText(sizedOnly.host)).toBe('');
  sizedOnly.unmount();
});

test('one colour with a negative digitizing offset nets to nothing, then each extra colour adds the colour fee', () => {
  const field = {
    variationCost: -19.85,
    variationUnitCost: 0,
    colourVariationCost: 19.85,
    colourVariationUnitCost: 0,
    embroideryInputMode: 'text',
  };
  const view = mount({
    variation: embroideryVariation(field),
    defaultValues: valuesFor(design({ text: 'ACME', colours: ['#111111'] })),
  });
  expect(costText(view.host)).toBe('');

  act(() => {
    formApi.setValue(
      'variations[0].value',
      design({ text: 'ACME', colours: ['#111111', '#CC0000'] }),
    );
  });
  expect(costText(view.host)).toBe(' + $19.85 once off');

  act(() => {
    formApi.setValue(
      'variations[0].value',
      design({ text: 'ACME', colours: ['#111111', '#CC0000', '#0055FF'] }),
    );
  });
  expect(costText(view.host)).toBe(' + $39.70 once off');
  view.unmount();
});

test('shows multi-colour once-off and per-unit costs', () => {
  const view = mount({
    variation: embroideryVariation({
      variationCost: 10,
      variationUnitCost: 2,
      colourVariationCost: 4,
      colourVariationUnitCost: 0.25,
      embroideryInputMode: 'text',
    }),
    defaultValues: valuesFor(design({
      text: 'ACME',
      colours: ['#111111', '#CC0000'],
    })),
  });
  expect(costText(view.host)).toBe(' + $18.00 once off + $2.50 per unit');
  view.unmount();
});

test('shows stitch costs and updates them when the design is resized', () => {
  const view = mount({
    variation: embroideryVariation({
      variationCost: 0,
      variationUnitCost: 0,
      stitchDensity: 2.5,
      stitchVariationCost: 12,
      stitchVariationUnitCost: 0.8,
      embroideryInputMode: 'text',
    }),
    defaultValues: valuesFor(design({ text: 'ACME' })),
  });
  expect(costText(view.host)).toBe(' + $48.00 once off + $3.20 per unit');

  act(() => {
    formApi.setValue(
      'variations[0].value',
      design({ text: 'ACME', widthMm: 40, heightMm: 40 }),
    );
  });
  expect(costText(view.host)).toBe(' + $24.00 once off + $1.60 per unit');
  view.unmount();
});

test('file mode updates the cost when artwork is uploaded or removed', () => {
  const view = mount({
    variation: embroideryVariation({
      variationCost: 25,
      variationUnitCost: 1.5,
      embroideryInputMode: 'file',
    }),
    defaultValues: valuesFor(design(), [{ name: 'logo.png' }]),
  });
  expect(costText(view.host)).toBe('');

  act(() => {
    formApi.setValue('variations[0].variationFiles', [{ id: 'logo', name: 'logo.png' }]);
  });
  expect(costText(view.host)).toBe(' + $25.00 once off + $1.50 per unit');

  act(() => {
    formApi.setValue('variations[0].variationFiles', []);
  });
  expect(costText(view.host)).toBe('');
  view.unmount();
});

test('text mode shows a cost as soon as wording is saved, without artwork', () => {
  const view = mount({
    variation: embroideryVariation({
      variationCost: 8,
      variationUnitCost: 0.5,
      embroideryInputMode: 'text',
    }),
    defaultValues: valuesFor(design()),
  });
  expect(costText(view.host)).toBe('');

  act(() => {
    formApi.setValue('variations[0].value', design({ text: '  ACME  ' }));
  });
  expect(costText(view.host)).toBe(' + $8.00 once off + $0.50 per unit');
  view.unmount();
});

test('hides the embroidery cost for hideCost, forceHideCost, and seller-editable fields', () => {
  const field = {
    variationCost: 10,
    variationUnitCost: 1,
    embroideryInputMode: 'text',
  };
  const value = design({ text: 'ACME' });
  const hidden = mount({
    variation: embroideryVariation(field),
    hideCost: true,
    defaultValues: valuesFor(value),
  });
  expect(hidden.host.textContent).toContain('Logo');
  expect(costText(hidden.host)).toBe('');
  hidden.unmount();

  const forced = mount({
    variation: embroideryVariation(field),
    forceHideCost: true,
    defaultValues: valuesFor(value),
  });
  expect(costText(forced.host)).toBe('');
  forced.unmount();

  const seller = mount({
    variation: embroideryVariation({ ...field, sellerProductEditable: true }),
    defaultValues: valuesFor(value),
  });
  expect(costText(seller.host)).toBe('');
  seller.unmount();
});

test('formats the embroidery cost in the field currency', () => {
  const view = mount({
    variation: embroideryVariation(
      {
        variationCost: 19.85,
        currency: 'EUR',
        embroideryInputMode: 'text',
      },
      { currency: 'AUD' },
    ),
    defaultValues: valuesFor(design({ text: 'ACME' })),
  });
  expect(costText(view.host)).toBe(' + €19.85 once off');
  view.unmount();
});

test('applies the group quantity discount tier to a stitch cost', () => {
  const view = mount({
    variation: embroideryVariation({
      stitchVariationCost: 10,
      stitchVariationCostDiscountGroup: {
        discounts: [{ lowerLimit: 10, amount: 50 }],
      },
      embroideryInputMode: 'text',
    }),
    name: 'variationsGroups[0].variations[0]',
    defaultValues: {
      variationsGroups: [{
        quantity: 10,
        variations: [{
          value: design({ text: 'ACME' }),
          variationFiles: [],
        }],
      }],
    },
  });
  expect(costText(view.host)).toBe(' + $20.00 once off');
  view.unmount();
});

test('keeps static costs on non-embroidery labels', () => {
  const view = mount({
    variation: {
      onceOffCost: 12,
      unitCost: 0,
      currency: 'AUD',
      variationField: { name: 'Note', fieldType: FieldType.TEXT_INPUT, currency: 'AUD' },
    },
    defaultValues: valuesFor('hello'),
  });
  expect(view.host.textContent).toContain('Note');
  expect(costText(view.host)).toBe(' + $12.00 once off');
  view.unmount();
});
