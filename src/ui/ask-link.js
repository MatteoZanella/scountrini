// Asks for a link in a dialog, again with the reason until it is a usable one.

import { extractShareUrl, isValidShareUrl } from '../cloud/destination.js';
import { confirmDialog, h } from './dom.js';

/**
 * @param {object} p
 * @param {(found: {link: string|null}) => boolean} p.accepts
 * @param {(text: string) => string} p.explain  why `text` was not accepted
 * @returns {Promise<{link: string|null}|null>} null if cancelled
 */
export async function askLink({ title, text, ok, accepts, explain }) {
  let value = '';
  let error = '';
  for (;;) {
    const input = h('input', { inputmode: 'url', placeholder: 'https://…', autocomplete: 'off', value });
    const body = h('div', {}, h('p', {}, text), input, error ? h('p.dialog-error', { role: 'alert' }, error) : null);
    if (!(await confirmDialog({ title, body, ok }))) return null;
    value = input.value.trim();
    const link = extractShareUrl(value);
    const found = {
      link: isValidShareUrl(link) ? link : null,
    };
    if (accepts(found)) return found;
    error = explain(value);
  }
}
