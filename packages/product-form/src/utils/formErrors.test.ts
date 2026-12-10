import { variationErrorMessage } from './formErrors';

describe('variationErrorMessage', () => {
  test('reads a message on the field itself', () => {
    expect(variationErrorMessage({ message: 'Quantity is required' })).toBe(
      'Quantity is required'
    );
  });

  test('reads a colour error stored on the value', () => {
    expect(
      variationErrorMessage({
        value: { type: 'validate', message: 'Outside color is required' },
      })
    ).toBe('Outside color is required');
  });

  test('reads a file error stored on the file list', () => {
    expect(
      variationErrorMessage({
        variationFiles: {
          root: { message: 'Upload design or logo is required' },
        },
      })
    ).toBe('Upload design or logo is required');
  });

  test('prefers the field message over a nested one', () => {
    expect(
      variationErrorMessage({
        message: 'Quantity is required',
        value: { message: 'Outside color is required' },
      })
    ).toBe('Quantity is required');
  });

  test('returns undefined when there is nothing to say', () => {
    expect(variationErrorMessage({})).toBeUndefined();
    expect(variationErrorMessage(null)).toBeUndefined();
    expect(variationErrorMessage({ value: [{ message: 'Sibling' }] })).toBeUndefined();
  });
});
