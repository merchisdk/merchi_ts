import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Field } from '../components/Field';
import { embroideryShowsSize } from '../helpers/embroidery';

jest.mock('../components/context', () => ({
  useProductForm: () => ({
    selections: {},
    setFieldSelection: jest.fn(),
    groups: [],
    setGroupFieldSelection: jest.fn(),
  }),
}));

function markup(field: Record<string, unknown>): string {
  return renderToStaticMarkup(<Field field={field} />);
}

describe('embroideryShowsSize', () => {
  it('shows size unless the setting is explicitly false', () => {
    expect(embroideryShowsSize(undefined)).toBe(true);
    expect(embroideryShowsSize(null)).toBe(true);
    expect(embroideryShowsSize({})).toBe(true);
    expect(embroideryShowsSize({ showEmbroiderySize: null })).toBe(true);
    expect(embroideryShowsSize({ showEmbroiderySize: true })).toBe(true);
    expect(embroideryShowsSize({ showEmbroiderySize: false })).toBe(false);
  });
});

describe('embroidery field size inputs', () => {
  it('shows width and height when the setting is absent or on', () => {
    for (const showEmbroiderySize of [undefined, true]) {
      const html = markup({
        id: 16,
        fieldType: 16,
        name: 'Logo',
        embroideryInputMode: 'file',
        showEmbroiderySize,
      });
      expect(html).toContain('Width (mm)');
      expect(html).toContain('Height (mm)');
      expect(html).toContain('Adjust the size');
    }
  });

  it('hides width and height when the setting switches them off', () => {
    const html = markup({
      id: 16,
      fieldType: 16,
      name: 'Logo',
      embroideryInputMode: 'file',
      showEmbroiderySize: false,
    });
    expect(html).not.toContain('Width (mm)');
    expect(html).not.toContain('Height (mm)');
    expect(html).not.toContain('Adjust the size');
    expect(html).toContain('Upload the logo on the live product form.');

    const text = markup({
      id: 16,
      fieldType: 16,
      name: 'Wording',
      embroideryInputMode: 'text',
      showEmbroiderySize: false,
    });
    expect(text).toContain('placeholder="Wording"');
    expect(text).not.toContain('Width (mm)');
    expect(text).not.toContain('Height (mm)');
  });
});
