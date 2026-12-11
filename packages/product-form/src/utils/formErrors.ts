const NESTED_ERROR_KEYS = ['value', 'variationFiles', 'root'];

function messageOf(node: unknown, depth = 0): string | undefined {
  if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 4) {
    return undefined;
  }
  const record = node as Record<string, unknown>;
  if (typeof record.message === 'string' && record.message.trim()) return record.message;
  for (const key of NESTED_ERROR_KEYS) {
    const nested = messageOf(record[key], depth + 1);
    if (nested) return nested;
  }
  return undefined;
}

/**
 * Message for a variation alert. Several inputs validate `name.value` (or
 * `name.variationFiles`) while the alert is given `name`, so the stored error
 * is the parent object and has no message of its own.
 */
export function variationErrorMessage(error: unknown): string | undefined {
  return messageOf(error);
}

/** Scroll the first visible form error into view and focus its input. */
export function scrollToFirstFormError() {
  if (typeof document === 'undefined') return;

  const reveal = () => {
    const alert = document.querySelector(
      '.merchi-embed-form .input-alert-container, .input-alert-container'
    ) as HTMLElement | null;
    if (!alert) return;

    const container =
      (alert.closest(
        '.merchi-embed-form_product-group-input-qty-container, .merchi-embed-form_checkbox_radio-item, fieldset, .merchi-embed-form_variantion-container > div'
      ) as HTMLElement | null) || alert;

    container.scrollIntoView({ behavior: 'smooth', block: 'center' });

    const input = container.querySelector(
      'input:not([type="hidden"]), select, textarea'
    ) as HTMLElement | null;
    if (input && typeof input.focus === 'function') {
      try {
        input.focus({ preventScroll: true });
      } catch {
        input.focus();
      }
    }
  };

  // Wait for React / RHF to paint error messages after trigger().
  requestAnimationFrame(() => {
    requestAnimationFrame(reveal);
  });
}
