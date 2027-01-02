// What is about to change: the archive or the accounting in use (if any), then
// the one that takes its place, already checked.

import { h, icon } from './dom.js';

/**
 * @param {{name:string, detail?:string}|null} from
 * @param {{name:string, detail?:string}} to
 * @param {{works:string, note:string}} texts
 */
export function switchPreview(from, to, { works, note }) {
  const item = (label, { name, detail }, extra) =>
    h(
      'div.switch-item',
      {},
      icon('folder'),
      h('div', {}, h('small', {}, label), h('b', {}, name), detail ? h('small', {}, detail) : null, extra),
    );
  return h(
    'div',
    {},
    h(
      'div.switch-preview',
      {},
      from ? item('Ora', from) : null,
      item('Nuovo', to, h('small.ok', {}, icon('check'), works)),
    ),
    h('p', {}, note),
  );
}
