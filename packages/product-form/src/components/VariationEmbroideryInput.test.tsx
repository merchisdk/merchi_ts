(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import * as React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useForm } from 'react-hook-form';
import VariationEmbroideryInput from './VariationEmbroideryInput';
import { embroideryShowsSize } from '../utils/embroidery';

let mockContextValue: any;
const formApi: { getValues: () => any } = {
  getValues: () => ({}),
};

jest.mock('../context/MerchiProductFormProvider', () => ({
  useMerchiFormContext: () => mockContextValue,
}));

jest.mock('./VariationLabel', () => () => null);
jest.mock('./VariationError', () => () => null);
jest.mock('./InputHiddenStatic', () => () => null);
jest.mock('./DropzoneInput', () => {
  return function DropzoneInput(props: { preview?: React.ReactNode }) {
    return <div data-testid='dropzone'>{props.preview}</div>;
  };
});

const MEASURED = {
  widthMm: 80,
  heightMm: 24,
  coverage: 0.5,
  colours: ['#111111'],
  pixelWidth: 800,
  pixelHeight: 240,
};

/** Same guard and stitch count as sdk pricing `embroideryCostFactor`. */
function stitchThousands(value: string): number {
  const parsed = JSON.parse(value);
  const width = Number(parsed.widthMm);
  const height = Number(parsed.heightMm);
  const coverage = Number(parsed.coverage);
  const colours = Array.isArray(parsed.colours) ? parsed.colours : [];
  const hasDesign = Boolean(String(parsed.text || '').trim()) || colours.length > 0;
  if (!(width > 0) || !(height > 0) || !(coverage > 0) || !hasDesign) return 0;
  return Math.round(width * height * coverage * 2.5) / 1000;
}

function Host({
  field,
  value = '',
  files = [],
}: {
  field: Record<string, unknown>;
  value?: string;
  files?: any[];
}) {
  const hookForm = useForm({
    defaultValues: {
      variations: [{ value, variationFiles: files }],
    },
  });
  formApi.getValues = hookForm.getValues;
  mockContextValue = {
    apiUrl: 'https://api.example/',
    classNameFileUploadContainer: 'upload',
    classNameFilePreviewContainer: 'preview',
    classNameFilePreviewIconWrapper: 'icon',
    control: hookForm.control,
    getQuote: jest.fn(),
    hookForm,
  };
  return (
    <VariationEmbroideryInput
      name='variations.0'
      variation={{ variationField: field }}
    />
  );
}

function mockMeasure(body: Record<string, unknown> = MEASURED) {
  (global as any).fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => body,
  });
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

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 450));
  });
  await act(async () => {
    await Promise.resolve();
  });
}

afterEach(() => {
  document.body.innerHTML = '';
  delete (global as any).fetch;
});

test('embroideryShowsSize stays on unless the setting is false', () => {
  expect(embroideryShowsSize(undefined)).toBe(true);
  expect(embroideryShowsSize({})).toBe(true);
  expect(embroideryShowsSize({ showEmbroiderySize: null })).toBe(true);
  expect(embroideryShowsSize({ showEmbroiderySize: true })).toBe(true);
  expect(embroideryShowsSize({ showEmbroiderySize: false })).toBe(false);
});

test.each([undefined, true])(
  'shows width and height when showEmbroiderySize is %s',
  async (showEmbroiderySize) => {
    mockMeasure();
    const view = mount({
      field: { id: 16, embroideryInputMode: 'file', showEmbroiderySize },
      files: [{ id: 'logo', name: 'logo.png', viewUrl: 'https://example/logo.png' }],
    });
    expect(view.host.querySelector('input[placeholder="Width (mm)"]')).toBeTruthy();
    expect(view.host.querySelector('input[placeholder="Height (mm)"]')).toBeTruthy();
    await settle();
    expect(view.host.textContent).toContain('80 mm wide');
    expect(view.host.textContent).toContain('24 mm high');
    view.unmount();
  }
);

test('hides size inputs and the measured size, and still fills the quote size', async () => {
  mockMeasure();
  const view = mount({
    field: { id: 16, embroideryInputMode: 'file', showEmbroiderySize: false },
    files: [{ id: 'logo', name: 'logo.png', viewUrl: 'https://example/logo.png' }],
  });
  expect(view.host.querySelector('input[placeholder="Width (mm)"]')).toBeNull();
  expect(view.host.querySelector('input[placeholder="Height (mm)"]')).toBeNull();
  expect(view.host.textContent).not.toContain('Width (mm)');
  expect(view.host.textContent).not.toContain('Height (mm)');
  expect(view.host.textContent).not.toContain('mm wide');
  expect(view.host.textContent).not.toContain('Measuring width');
  expect(view.host.querySelector('img[alt="logo.png"]')).toBeTruthy();

  await settle();
  const raw = formApi.getValues().variations[0].value;
  expect(stitchThousands(raw)).toBe(2.4);
  expect(view.host.textContent).not.toContain('mm wide');
  expect(view.host.textContent).not.toContain('mm high');
  view.unmount();
});

test('keeps a draft template size for pricing when the inputs are hidden', async () => {
  const draft = {
    widthMm: 90,
    heightMm: 18,
    coverage: 0.25,
    colours: ['#123456'],
  };
  mockMeasure(draft);
  const view = mount({
    field: { id: 16, embroideryInputMode: 'file', showEmbroiderySize: false },
    value: JSON.stringify(draft),
  });
  expect(view.host.querySelector('input[placeholder="Width (mm)"]')).toBeNull();
  expect(view.host.textContent).not.toContain('mm wide');
  await settle();
  const raw = formApi.getValues().variations[0].value;
  const parsed = JSON.parse(raw);
  expect(parsed.widthMm).toBe(90);
  expect(parsed.heightMm).toBe(18);
  expect(stitchThousands(raw)).toBeGreaterThan(0);
  view.unmount();
});

test('text mode still measures a size for pricing when the inputs are hidden', async () => {
  mockMeasure({
    widthMm: 60,
    heightMm: 10,
    coverage: 0.4,
    colours: ['#111111'],
  });
  const view = mount({
    field: { id: 16, embroideryInputMode: 'text', showEmbroiderySize: false },
    value: JSON.stringify({ text: 'ACME', colours: ['#111111'] }),
  });
  expect(view.host.querySelector('input[placeholder="Wording"]')).toBeTruthy();
  expect(view.host.querySelector('input[placeholder="Width (mm)"]')).toBeNull();
  expect(view.host.querySelector('input[placeholder="Height (mm)"]')).toBeNull();
  await settle();
  const raw = formApi.getValues().variations[0].value;
  const parsed = JSON.parse(raw);
  expect(parsed.widthMm).toBe(60);
  expect(parsed.heightMm).toBe(10);
  expect(stitchThousands(raw)).toBeGreaterThan(0);
  view.unmount();
});
