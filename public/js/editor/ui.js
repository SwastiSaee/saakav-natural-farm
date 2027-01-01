// Small building blocks for the page editor: elements, icons, dialogs, menus, messages, server calls.

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && !['list', 'type', 'form'].includes(k) && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k === 'class' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}

const P = {
  drag: '<circle cx="7" cy="5" r="1.2"/><circle cx="11" cy="5" r="1.2"/><circle cx="7" cy="9" r="1.2"/><circle cx="11" cy="9" r="1.2"/><circle cx="7" cy="13" r="1.2"/><circle cx="11" cy="13" r="1.2"/>',
  up: '<path d="M9 14V4M4.5 8.5 9 4l4.5 4.5"/>', down: '<path d="M9 4v10M4.5 9.5 9 14l4.5-4.5"/>',
  left: '<path d="M14 9H4M8.5 4.5 4 9l4.5 4.5"/>', right: '<path d="M4 9h10M9.5 4.5 14 9l-4.5 4.5"/>',
  copy: '<rect x="6.5" y="6.5" width="8" height="8" rx="1.5"/><path d="M11.500 6.500V5A1.500 1.500 0 0 0 10 3.500H5A1.500 1.500 0 0 0 3.500 5v5A1.500 1.500 0 0 0 5 11.500h1.500"/>',
  bin: '<path d="M3.500 5.500h11M7.500 5.500V4a.8.8 0 0 1 .8-.8h1.400a.8.8 0 0 1 .8.8v1.500M5 5.500l.6 8.300a1 1 0 0 0 1 .9h4.800a1 1 0 0 0 1-.9l.6-8.300"/>',
  plus: '<path d="M9 4v10M4 9h10"/>', close: '<path d="m5 5 8 8M13 5l-8 8"/>', more: '<circle cx="4.500" cy="9" r="1.200"/><circle cx="9" cy="9" r="1.200"/><circle cx="13.500" cy="9" r="1.200"/>',
  undo: '<path d="M6.500 4 3.500 7l3 3M3.500 7h7a4 4 0 0 1 0 8H8"/>', redo: '<path d="m11.500 4 3 3-3 3M14.500 7h-7a4 4 0 0 0 0 8H10"/>',
  link: '<path d="M7.500 10.500a2.800 2.800 0 0 0 4 0l2-2a2.830 2.830 0 0 0-4-4l-.7.700M10.500 7.500a2.800 2.800 0 0 0-4 0l-2 2a2.830 2.830 0 0 0 4 4l.7-.700"/>',
  ul: '<path d="M7.500 5h7M7.500 9h7M7.500 13h7"/><circle cx="4" cy="5" r=".9"/><circle cx="4" cy="9" r=".9"/><circle cx="4" cy="13" r=".9"/>',
  ol: '<path d="M8 5h6.500M8 9h6.500M8 13h6.500M3.500 3.700 4.500 3.200V6.500M3.300 10.900c.4-.9 1.900-.7 1.900.2 0 .8-1.900 1.400-1.900 2.400h2"/>',
  al: '<path d="M3.500 4.500h11M3.500 9h7M3.500 13.500h9"/>', ac: '<path d="M3.500 4.500h11M5.500 9h7M4.500 13.500h9"/>', ar: '<path d="M3.500 4.500h11M7.500 9h7M5.500 13.500h9"/>',
  colour: '<path d="M5 12 9 3.500 13 12M6.300 9.300h5.400"/><path d="M4 15h10" stroke-width="2.400"/>', clear: '<path d="M5 4.500h8M9 4.500 7.800 10M4 14.500h5M11 11l3.500 3.500M14.500 11 11 14.500"/>',
  text: '<path d="M4 5V4h10v1M9 4v10.500M7 14.500h4"/>', photo: '<rect x="3" y="4" width="12" height="10" rx="1.500"/><circle cx="6.700" cy="7.500" r="1.100"/><path d="m3.500 12.500 3.500-3 2.500 2 2-1.700 3 2.700"/>',
  gallery: '<rect x="3" y="3" width="5" height="5" rx="1"/><rect x="10" y="3" width="5" height="5" rx="1"/><rect x="3" y="10" width="5" height="5" rx="1"/><rect x="10" y="10" width="5" height="5" rx="1"/>',
  cards: '<rect x="2.500" y="3.500" width="5.500" height="11" rx="1"/><rect x="10" y="3.500" width="5.500" height="11" rx="1"/><path d="M2.500 9H8M10 9h5.500M4 11.500h2.500M11.500 11.500H14"/>',
  buttons: '<rect x="2.500" y="6" width="13" height="6" rx="2"/><path d="M6 9h6"/>', links: '<path d="M3.500 5h7M3.500 9h7M3.500 13h7M13 3.700 14.500 5 13 6.300M13 7.700 14.500 9 13 10.300M13 11.700l1.500 1.300-1.500 1.300"/>',
  faq: '<path d="M3 5h12M3 9h12M3 13h12"/><path d="m12.500 6 1 1 1-1"/>', divider: '<path d="M2.500 9h13"/>', space: '<path d="M4 3.500h10M4 14.500h10M9 6v6M7.500 7.300 9 5.800l1.500 1.500M7.500 10.700 9 12.200l1.500-1.500"/>',
  video: '<rect x="2.500" y="4" width="13" height="10" rx="2"/><path d="m7.800 6.800 3.700 2.200-3.700 2.200z"/>', map: '<path d="M9 15.500s4.500-4.100 4.500-7.500a4.500 4.500 0 0 0-9 0c0 3.400 4.500 7.500 4.500 7.500Z"/><circle cx="9" cy="8" r="1.600"/>',
  reviews: '<path d="M3 4h12v8.500H8L5 15v-2.500H3zM6 7h6M6 9.500h4"/>',
  products: '<path d="M4 6.500h10l-.8 8H4.800zM6.500 6.500V5.500a2.500 2.500 0 0 1 5 0v1"/>', journal: '<path d="M4 3.500h8a2 2 0 0 1 2 2v9H6a2 2 0 0 1-2-2zM6.800 7h4.400M6.800 9.800h4.400"/>',
  bg: '<rect x="3" y="3" width="12" height="12" rx="2"/><path d="m3.500 11 7.500-7.500M5.500 14.500l9-9M10.500 14.500l4-4"/>', gear: '<circle cx="9" cy="9" r="2.200"/><path d="M9 2.800v2M9 13.200v2M2.800 9h2M13.200 9h2M4.600 4.600 6 6M12 12l1.400 1.400M13.400 4.600 12 6M6 12l-1.400 1.400"/>',
  eye: '<path d="M2 9s2.500-4.500 7-4.500S16 9 16 9s-2.500 4.500-7 4.500S2 9 2 9Z"/><circle cx="9" cy="9" r="2"/>', clock: '<circle cx="9" cy="9" r="6"/><path d="M9 5.500V9l2.500 1.500"/>', page: '<path d="M5 2.800h5l3.500 3.500v9H5z"/><path d="M10 2.800v3.500h3.500"/>', caret: '<path d="m5.500 7.500 3.500 3.500 3.500-3.500"/>',
  layoutA: '<rect x="2.500" y="4" width="6" height="10" rx="1"/><path d="M11 5.500h4.500M11 8h4.500M11 10.500h3"/>', layoutB: '<rect x="9.500" y="4" width="6" height="10" rx="1"/><path d="M2.500 5.500H7M2.500 8H7M2.500 10.500h3"/>',
  col2: '<path d="M2.500 5H8M2.500 8H8M2.500 11H6.500M10 5h5.500M10 8h5.500M10 11h4"/>', col3: '<path d="M2 5h3.700M2 8h3.700M2 11h2.500M7.200 5h3.700M7.200 8h3.700M7.200 11h2.500M12.300 5H16M12.300 8H16M12.300 11h2.500"/>',
  banner: '<rect x="2" y="4" width="14" height="10" rx="1"/><path d="M4.500 9.500h5M4.500 11.500h3"/>', person: '<circle cx="13" cy="6.500" r="2.500"/><path d="M2.500 5h6M2.500 8h6M2.500 11h11"/>',
};
export const icon = (name, size = 18) => h('span', { class: 'ic', 'aria-hidden': 'true', html: `<svg width="${size}" height="${size}" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>` });

/** A button with an icon. Pressing it does not move the cursor out of the text being edited. */
export const iconBtn = (name, label, fn, props = {}) => h('button', { type: 'button', class: 'ic-btn', title: label, 'aria-label': label, ...props, on: { mousedown: (e) => e.preventDefault(), click: fn, ...(props.on || {}) } }, icon(name));
export const btn = (label, fn, cls = '') => h('button', { type: 'button', class: `ui-btn ${cls}`, on: { click: fn } }, label);

// ---------- server ----------
let onSignedOut = () => {};
export const whenSignedOut = (fn) => { onSignedOut = fn; };
export async function api(path, body) {
  const opts = { credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    opts.method = 'POST';
    if (body instanceof FormData) opts.body = body;
    else { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
  }
  let res;
  try { res = await fetch('/admin/site' + path, opts); } catch { throw Object.assign(new Error('No connection. Please check the internet and try again.'), { offline: true }); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) onSignedOut();
  if (!res.ok || data.error) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status, data });
  return data;
}

// ---------- messages ----------
let toastEl;
export function toast(text, { action, onAction, error = false, stay = 5000 } = {}) {
  toastEl?.remove();
  const el = toastEl = h('div', { class: `ed-toast${error ? ' is-error' : ''}`, role: error ? 'alert' : 'status' }, h('span', null, text),
    action && h('button', { type: 'button', on: { click: () => { el.remove(); onAction(); } } }, action));
  document.body.append(el);
  setTimeout(() => el.remove(), stay);
}
export const oops = (e) => toast(e.message || 'Something went wrong. Please try again.', { error: true, stay: 7000 });

// ---------- dialogs ----------
export function dialog({ title, body, actions = [], wide = false, onClose }) {
  const box = h('dialog', { class: `ui-dialog${wide ? ' wide' : ''}`, 'aria-label': title });
  const close = () => box.close();
  box.append(
    h('div', { class: 'ui-dialog-head' }, h('h2', null, title), h('button', { type: 'button', class: 'ic-btn', 'aria-label': 'Close', on: { click: close } }, icon('close'))),
    h('div', { class: 'ui-dialog-body' }, body),
    actions.length ? h('div', { class: 'ui-dialog-foot' }, actions) : '',
  );
  box.addEventListener('close', () => { box.remove(); onClose?.(); });
  let downOutside = false; // a click that starts inside (selecting text) must not close it
  box.addEventListener('mousedown', (e) => { downOutside = e.target === box; });
  box.addEventListener('click', (e) => { if (e.target === box && downOutside) close(); });
  document.body.append(box);
  box.showModal();
  return { el: box, close };
}

export const ask = ({ title, text, ok = 'OK', cancel = 'Cancel', danger = false }) => new Promise((resolve) => {
  let answer = false;
  const d = dialog({
    title, body: h('p', { class: 'ui-text' }, text), onClose: () => resolve(answer),
    actions: [btn(cancel, () => d.close()), btn(ok, () => { answer = true; d.close(); }, danger ? 'danger' : 'primary')],
  });
  d.el.querySelector('.ui-dialog-foot').lastChild.focus();
});

// ---------- drop-down menus ----------
let openMenu;
export const closeMenu = () => { openMenu?.remove(); openMenu = null; };
/** items: { label, icon, fn, danger, on, note } or '-' for a line, or an element. */
export function menu(anchor, items, { align = 'left' } = {}) {
  const again = openMenu?.anchor === anchor;
  closeMenu();
  if (again) return;
  const el = h('div', { class: 'ui-menu', role: 'menu' }, items.filter(Boolean).map((i) => (i === '-' ? h('hr') : i instanceof Node ? i
    : h('button', { type: 'button', role: 'menuitem', class: `${i.danger ? 'danger' : ''}${i.on ? ' is-on' : ''}`, disabled: !!i.disabled, on: { mousedown: (e) => e.preventDefault(), click: () => { closeMenu(); i.fn(); } } },
      i.icon && icon(i.icon), i.swatch && h('span', { class: 'dot', style: { background: i.swatch } }), h('span', { class: i.cls || '' }, i.label, i.note && h('small', null, i.note))))));
  el.anchor = anchor;
  (anchor.closest('dialog') || document.body).append(el);
  const a = anchor.getBoundingClientRect();
  const m = el.getBoundingClientRect();
  const x = align === 'right' ? a.right - m.width : a.left;
  el.style.left = Math.max(8, Math.min(x, innerWidth - m.width - 8)) + 'px';
  el.style.top = (a.bottom + m.height + 8 > innerHeight && a.top > m.height + 8 ? a.top - m.height - 6 : Math.min(a.bottom + 6, Math.max(8, innerHeight - m.height - 8))) + 'px';
  openMenu = el;
}
addEventListener('pointerdown', (e) => { if (openMenu && !openMenu.contains(e.target) && !openMenu.anchor.contains(e.target)) closeMenu(); }, true);
addEventListener('scroll', (e) => { if (openMenu && !openMenu.contains(e.target)) closeMenu(); }, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && openMenu) { closeMenu(); e.stopPropagation(); } }, true);

// ---------- form fields ----------
export const field = (label, input, hint) => h('label', { class: 'ui-field' }, h('span', { class: 'ui-label' }, label), input, hint && h('span', { class: 'ui-hint' }, hint));
export const textInput = (value, onInput, props = {}) => h('input', { type: 'text', value: value ?? '', ...props, on: { input: (e) => onInput?.(e.target.value) } });
export const select = (options, value, onChange) => {
  const s = h('select', { on: { change: () => onChange?.(s.value) } }, options.map(([v, l]) => h('option', { value: v }, l)));
  s.value = value ?? '';
  return s;
};
/** Pick one of a few: shown as a row of buttons. options: [value, label or element, title] */
export const seg = (label, options, value, onChange) => {
  const row = h('div', { class: 'ui-seg', role: 'radiogroup', 'aria-label': label });
  const paint = (v) => [...row.children].forEach((b) => { b.classList.toggle('is-on', b.dataset.v === String(v)); b.setAttribute('aria-checked', b.dataset.v === String(v)); });
  row.append(...options.map(([v, l, t]) => h('button', { type: 'button', role: 'radio', title: t, data: { v: String(v) }, on: { click: () => { paint(v); onChange(v); } } }, l)));
  paint(value);
  return h('div', { class: 'ui-field' }, h('span', { class: 'ui-label' }, label), row);
};
export const slider = (label, { min, max, step = 1, unit = '' }, value, onInput) => {
  const out = h('output', null, value + unit);
  return h('label', { class: 'ui-field' }, h('span', { class: 'ui-label' }, label, out),
    h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), on: { input: (e) => { out.textContent = e.target.value + unit; onInput(Number(e.target.value)); } } }));
};
export const toggle = (label, value, onChange) => h('label', { class: 'ui-check' }, h('input', { type: 'checkbox', checked: !!value, on: { change: (e) => onChange(e.target.checked) } }), h('span', null, label));
