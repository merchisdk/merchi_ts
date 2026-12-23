(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import * as React from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useForm } from 'react-hook-form';
import VariationFileInput from './VariationFileInput';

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
  return function DropzoneInput() {
    return <div data-testid='dropzone' />;
  };
});

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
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
    classNameInput: 'input',
    control: hookForm.control,
    getQuote: jest.fn(),
    hookForm,
    product: { unitWidth: 50 },
  };
  return (
    <VariationFileInput
      name='variations.0'
      variation={{ variationField: field }}
    />
  );
}

describe('VariationFileInput measurement', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    (global as any).fetch = jest.fn();
    Object.defineProperty(window.navigator, 'language', {
      configurable: true,
      value: 'en-AU',
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('measures a raster upload and writes aspect-locked millimetre size', async () => {
    (global as any).fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        widthPx: 40,
        heightPx: 20,
        aspectRatio: 2,
      }),
    });
    await act(async () => {
      root.render(
        <Host
          field={{
            id: 9,
            name: 'Artwork',
            measureArtwork: true,
            shapeFromArtwork: false,
            widthFieldMin: 10,
            widthFieldMax: 100,
            heightFieldMin: 10,
            heightFieldMax: 80,
            sizeBrackets: [{ id: 1, position: 0, minMm: 40, maxMm: 60 }],
          }}
          files={[{ id: 'F1', name: 'art.png', mimetype: 'image/png' }]}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect((global as any).fetch).toHaveBeenCalledWith(
      'https://api.example/variation-fields/9/measure-artwork/',
      expect.objectContaining({ method: 'POST' }),
    );
    const value = JSON.parse(formApi.getValues().variations[0].value);
    expect(value.widthMm).toBe(50);
    expect(value.heightMm).toBe(25);
    expect(container.textContent).toMatch(/Aspect ratio locked/);
    const width = container.querySelector('input[aria-label="Artwork width"]') as HTMLInputElement;
    await act(async () => {
      setInputValue(width, '40');
      width.focus();
      width.blur();
    });
    const edited = JSON.parse(formApi.getValues().variations[0].value);
    expect(edited.widthMm).toBe(40);
    expect(edited.heightMm).toBe(20);
  });

  it('reads the cut bounding box from shape-template when shapeFromArtwork is on', async () => {
    (global as any).fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        shapeMode: 'cutout',
        preview: { id: 'P1', viewUrl: 'https://files.example/preview.png' },
        cut: { id: 'C1' },
        widthPx: 40,
        heightPx: 20,
        aspectRatio: 2,
        sizeIncludesBorder: true,
      }),
    });
    await act(async () => {
      root.render(
        <Host
          field={{
            id: 9,
            name: 'Artwork',
            measureArtwork: true,
            shapeFromArtwork: true,
            sizeIncludesBorder: true,
            widthFieldMin: 10,
            widthFieldMax: 100,
            heightFieldMin: 10,
            heightFieldMax: 80,
            sizeBrackets: [{ id: 1, position: 0, minMm: 40, maxMm: 60 }],
          }}
          files={[{ id: 'F1', name: 'art.png', mimetype: 'image/png' }]}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect((global as any).fetch).toHaveBeenCalledWith(
      'https://api.example/public-files/F1/shape-template/',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"sizeIncludesBorder":true'),
      }),
    );
    expect((global as any).fetch).not.toHaveBeenCalledWith(
      'https://api.example/variation-fields/9/measure-artwork/',
      expect.anything(),
    );
    const value = JSON.parse(formApi.getValues().variations[0].value);
    expect(value).toEqual(expect.objectContaining({
      shapeMode: 'cutout',
      sourceFileId: 'F1',
      previewFileId: 'P1',
      cutFileId: 'C1',
      widthMm: 50,
      heightMm: 25,
    }));
    expect(container.textContent).toMatch(/50 mm/);
    expect(container.textContent).toMatch(/25 mm/);
  });

  it('unlocks manual size entry when a PDF cannot be measured', async () => {
    (global as any).fetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        code: 'ARTWORK_MEASURE_FAILED',
        message: 'This file cannot be measured. Enter width and height manually.',
      }),
    });
    await act(async () => {
      root.render(
        <Host
          field={{
            id: 9,
            name: 'Artwork',
            measureArtwork: true,
            shapeFromArtwork: false,
          }}
          files={[{ id: 'F2', name: 'art.pdf', mimetype: 'application/pdf' }]}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.textContent).toMatch(/cannot be measured/);
    expect(container.textContent).not.toMatch(/Aspect ratio locked/);
    const width = container.querySelector('input[aria-label="Artwork width"]') as HTMLInputElement;
    const height = container.querySelector('input[aria-label="Artwork height"]') as HTMLInputElement;
    expect(width).toBeTruthy();
    expect(height).toBeTruthy();
    await act(async () => {
      setInputValue(width, '40');
      setInputValue(height, '30');
      height.focus();
      height.blur();
    });
    expect(JSON.parse(formApi.getValues().variations[0].value)).toEqual({
      widthMm: 40,
      heightMm: 30,
    });
  });

  it('does not show size inputs when measurement is off', async () => {
    await act(async () => {
      root.render(
        <Host
          field={{ id: 9, name: 'Artwork', measureArtwork: false }}
          files={[{ id: 'F1', name: 'art.png', mimetype: 'image/png' }]}
        />,
      );
    });
    expect(container.querySelector('.merchi-upload-size')).toBeNull();
    expect((global as any).fetch).not.toHaveBeenCalled();
  });
});
