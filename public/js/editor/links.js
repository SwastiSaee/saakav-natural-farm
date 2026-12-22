// The "where should this link go?" dialog.
import { h, api, dialog, btn, field, textInput, select, seg, oops } from './ui.js';

const kindOf = (href) => (/^mailto:/i.test(href) ? 'email' : /^tel:/i.test(href) ? 'phone' : !href || /^[/#]/.test(href) ? 'page' : 'web');

/** Resolves to { href, text }, { remove: true }, or null if closed. */
export async function pickLink({ href = '', text = null, canRemove = false } = {}) {
  let pages = [];
  let categories = [];
  try { ({ pages, categories } = await api('/links')); } catch (e) { oops(e); }

  return new Promise((resolve) => {
    let answer = null;
    let kind = kindOf(href);
    const [path, spot = ''] = href.split('#');
    const targets = [...pages.map((p) => [p.href, p.title + (p.live ? '' : ' (not published yet)')]), ...categories.map((c) => [`/shop?c=${c.key}`, `Shop: ${c.label}`]), ['/cart', 'Basket']];
    if (kind === 'page' && path && !targets.some(([v]) => v === path)) targets.push([path, path]); // e.g. a journal entry
    let page = kind === 'page' && path ? path : targets[0]?.[0] || '/';
    let part = kind === 'page' ? spot : '';
    const words = textInput(text ?? '', null, { placeholder: 'Words to show' });
    const web = textInput(kind === 'web' ? href : '', null, { placeholder: 'www.example.com', inputmode: 'url' });
    const email = textInput(kind === 'email' ? href.slice(7) : '', null, { placeholder: 'name@example.com', inputmode: 'email' });
    const phone = textInput(kind === 'phone' ? href.slice(4) : '', null, { placeholder: '+91 98765 43210', inputmode: 'tel' });
    const err = h('p', { class: 'ui-error', role: 'alert', hidden: true });
    const area = h('div');

    const draw = () => {
      if (kind === 'page') {
        const spots = pages.find((p) => p.href === page)?.spots || [];
        area.replaceChildren(
          field('Page', select(targets, page, (v) => { page = v; part = ''; draw(); })),
          spots.length ? field('Part of the page', select([['', 'The top'], ...spots.map((s) => [s.id, s.label])], part, (v) => { part = v; })) : '',
        );
      } else area.replaceChildren({ web: field('Web address', web), email: field('Email address', email), phone: field('Phone number', phone) }[kind]);
      area.querySelector('input,select')?.focus();
    };
    const fail = (m) => { err.textContent = m; err.hidden = false; };
    const save = () => {
      let out;
      if (kind === 'page') out = page + (part ? '#' + part : '');
      if (kind === 'web') {
        out = web.value.trim();
        if (out && !/^[a-z]+:/i.test(out)) out = 'https://' + out.replace(/^\/+/, '');
        if (!/^https?:\/\/[^\s.]+\.[^\s]{2,}$/i.test(out)) return fail('That does not look like a web address.');
      }
      if (kind === 'email') { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) return fail('That does not look like an email address.'); out = 'mailto:' + email.value.trim(); }
      if (kind === 'phone') { const n = phone.value.replace(/[^\d+]/g, ''); if (n.length < 6) return fail('That does not look like a phone number.'); out = 'tel:' + n; }
      if (text !== null && !words.value.trim()) return fail('Type the words people will click on.');
      answer = { href: out, text: words.value.trim() };
      d.close();
    };
    const d = dialog({
      title: href ? 'Change the link' : 'Add a link',
      body: h('form', { on: { submit: (e) => { e.preventDefault(); save(); } } },
        text !== null && field('Words to show', words),
        seg('Go to', [['page', 'This site'], ['web', 'Another site'], ['email', 'Email'], ['phone', 'Phone']], kind, (v) => { kind = v; err.hidden = true; draw(); }),
        area, err, h('button', { type: 'submit', hidden: true })),
      actions: [canRemove && btn('Remove the link', () => { answer = { remove: true }; d.close(); }, 'danger-plain'), btn('Cancel', () => d.close()), btn('Save link', save, 'primary')].filter(Boolean),
      onClose: () => resolve(answer),
    });
    draw();
  });
}

/** How a link is described in the side panel. */
export const describeLink = (href, pages = []) => {
  if (!href) return 'No link yet';
  if (/^mailto:|^tel:/i.test(href)) return href.replace(/^\w+:/, '');
  const p = pages.find((x) => x.url === href.split('#')[0]);
  return p ? p.title : href.replace(/^https?:\/\//, '');
};
