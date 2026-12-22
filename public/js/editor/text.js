// Formatting text in place: the toolbar, and keeping what is typed or pasted tidy.
// Used by the page editor and by the journal entry form.
import { h, iconBtn, icon, menu } from './ui.js';
import { pickLink } from './links.js';

const BLOCKS = 'p,h1,h2,h3,h4,blockquote,li';
export const STYLES = [
  ['p', '', 'Normal text'], ['p', 'lead', 'Intro text'], ['p', 'small-text muted', 'Small text'],
  ['h1', '', 'Page title'], ['h2', '', 'Heading'], ['h3', '', 'Small heading'], ['blockquote', '', 'Quote'],
];
const STYLE_CLASSES = ['lead', 'small-text', 'muted', 'section-title'];
const COLOURS = { 'c-leaf': '#010101', 'c-soil': '#010102', 'c-red': '#010103', 'c-muted': '#010104' };
const NO_COLOUR = '#010105';

const cmd = (name, value = null) => { document.execCommand('styleWithCSS', false, false); return document.execCommand(name, false, value); };
export const caretIn = (root) => { const s = getSelection(); return !!(s.rangeCount && root?.contains(s.anchorNode)); };

/** Runs fn, which may move elements around, and puts the selection back where it was. */
function keepSelection(fn) {
  const s = getSelection();
  if (!s.rangeCount) return fn(new Map());
  const { anchorNode, anchorOffset, focusNode, focusOffset } = s;
  const swapped = new Map();
  fn(swapped);
  const at = (n) => swapped.get(n) || n;
  const a = at(anchorNode); const f = at(focusNode);
  if (a.isConnected && f.isConnected) {
    const len = (n) => (n.nodeType === 3 ? n.length : n.childNodes.length);
    s.setBaseAndExtent(a, Math.min(anchorOffset, len(a)), f, Math.min(focusOffset, len(f)));
  }
}

export function blocksInSelection(root) {
  const s = getSelection();
  if (!s.rangeCount || !root.contains(s.anchorNode)) return [];
  const r = s.getRangeAt(0);
  const all = [...root.querySelectorAll(BLOCKS)].filter((b) => !b.querySelector(BLOCKS));
  let hit = all.filter((b) => r.intersectsNode(b));
  // A selection that only touches the very start of the next line does not include that line.
  if (hit.length > 1 && !r.collapsed) {
    const last = hit.at(-1);
    const end = document.createRange();
    end.selectNodeContents(last);
    if (r.compareBoundaryPoints(Range.START_TO_END, end) <= 0 || (r.endOffset === 0 && (r.endContainer === last || r.endContainer === last.firstChild))) hit = hit.slice(0, -1);
  }
  return hit;
}

function setStyle(root, tag, cls) {
  keepSelection((swapped) => {
    for (const b of blocksInSelection(root)) {
      if (b.tagName === 'LI') continue; // lists keep their own look
      const el = document.createElement(tag);
      const keep = [...b.classList].filter((c) => !STYLE_CLASSES.includes(c));
      el.className = [...keep, ...cls.split(' ')].filter(Boolean).join(' ');
      if (!el.className) el.removeAttribute('class');
      if (b.lang) el.lang = b.lang;
      el.append(...b.childNodes);
      // Leaving a quote: the paragraph inside the quote is what was found, so replace the quote around it.
      const outer = b.parentElement !== root && b.parentElement.tagName === 'BLOCKQUOTE' && b.parentElement.children.length === 1 ? b.parentElement : b;
      outer.replaceWith(el);
      swapped.set(b, el); swapped.set(outer, el);
    }
  });
}

/** Turns lines into a list, one kind of list into the other, or a list back into lines. */
export function toggleList(root, tag) {
  keepSelection((swapped) => {
    const hit = blocksInSelection(root);
    const T = tag.toUpperCase();
    if (hit.length && hit.every((b) => b.tagName === 'LI' && b.parentElement.tagName === T)) {
      for (const li of hit) {
        const list = li.parentElement;
        const p = h('p', null, ...li.childNodes);
        const rest = [...list.children].slice([...list.children].indexOf(li) + 1);
        list.after(p);
        if (rest.length) { const l2 = h(tag, null, ...rest); l2.className = list.className; p.after(l2); }
        li.remove(); swapped.set(li, p);
        if (!list.children.length) list.remove();
      }
      return;
    }
    for (const b of hit) {
      if (b.tagName === 'LI') {
        const list = b.parentElement;
        if (list.tagName !== T) { const l2 = h(tag, null, ...list.childNodes); if (list.className) l2.className = list.className; list.replaceWith(l2); swapped.set(list, l2); }
        continue;
      }
      const li = h('li', null, ...b.childNodes);
      const outer = b.parentElement !== root && b.parentElement.tagName === 'BLOCKQUOTE' && b.parentElement.children.length === 1 ? b.parentElement : b;
      const before = outer.previousElementSibling;
      if (before?.tagName === T) { before.append(li); outer.remove(); } else outer.replaceWith(h(tag, null, li));
      swapped.set(b, li);
    }
    root.querySelectorAll('ul + ul, ol + ol').forEach((l) => { l.previousElementSibling.append(...l.childNodes); l.remove(); });
  });
}

function setAlign(root, cls) {
  for (const b of blocksInSelection(root)) {
    const el = b.tagName === 'LI' ? b.closest('ul,ol') : b;
    el.classList.remove('ta-center', 'ta-right');
    if (cls) el.classList.add(cls);
    if (!el.className) el.removeAttribute('class');
  }
}

/** Colours are kept as class names, so they always follow the site's own colours. */
function setColour(root, cls) {
  keepSelection((swapped) => {
    root.querySelectorAll('span').forEach((s) => {
      const c = [...s.classList].find((x) => COLOURS[x]);
      if (!c) return;
      const f = h('font', { color: COLOURS[c] }, ...s.childNodes);
      s.replaceWith(f); swapped.set(s, f);
    });
  });
  busy = true;
  try { cmd('foreColor', cls ? COLOURS[cls] : NO_COLOUR); } finally { busy = false; }
  keepSelection((swapped) => {
    root.querySelectorAll('font').forEach((f) => {
      const c = Object.keys(COLOURS).find((k) => COLOURS[k] === f.getAttribute('color'));
      if (c) { const s = h('span', { class: c }, ...f.childNodes); f.replaceWith(s); swapped.set(f, s); } else f.replaceWith(...f.childNodes);
    });
  });
}

/** Removes the stray styling browsers add while typing and deleting. */
let busy = false; // colouring uses short-lived <font> tags; leave them alone until it is done
export function tidy(root) {
  if (busy || !root.querySelector('[style], font')) return;
  keepSelection(() => {
    root.querySelectorAll('[style]').forEach((e) => e.removeAttribute('style'));
    root.querySelectorAll('font, span:not([class])').forEach((e) => e.replaceWith(...e.childNodes));
  });
}

/** An emptied text box goes back to one empty line, so typing always starts in a paragraph. */
export function startLine(root, tag = 'p') {
  if (root.querySelector(BLOCKS + ',img,hr')) return;
  const p = h(tag, null, ...root.childNodes);
  if (!p.textContent) p.replaceChildren(h('br'));
  root.replaceChildren(p);
  if (document.activeElement === root) getSelection().collapse(p, p.textContent ? p.childNodes.length : 0);
}

// ---------- pasting ----------
const KEEP = { B: 'strong', STRONG: 'strong', I: 'em', EM: 'em', U: 'u', A: 'a', P: 'p', H1: 'h2', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', UL: 'ul', OL: 'ol', LI: 'li', BR: 'br', BLOCKQUOTE: 'blockquote' };
function cleanPaste(node) {
  if (node.nodeType === 3) return document.createTextNode(node.data.replace(/\s+/g, ' '));
  if (node.nodeType !== 1 || /^(SCRIPT|STYLE|META|LINK|TITLE|HEAD|SVG|IMG|BUTTON)$/i.test(node.tagName)) return '';
  const kids = [...node.childNodes].map(cleanPaste);
  const st = node.style;
  let tag = KEEP[node.tagName];
  if (node.tagName === 'DIV' && !node.querySelector('div,p,ul,ol,h1,h2,h3')) tag = 'p';
  if (node.tagName === 'B' && /normal|400/.test(st.fontWeight)) tag = null; // Google Docs wraps everything in one of these
  if (node.tagName === 'A') { const u = node.getAttribute('href') || ''; if (!/^(https?:|mailto:|tel:|\/)/i.test(u)) tag = null; }
  let out = tag ? h(tag, tag === 'a' ? { href: node.getAttribute('href') } : null, ...kids) : h('i', { data: { gone: '1' } }, ...kids);
  if (node.tagName === 'SPAN' && node.textContent.trim()) {
    if (/bold|[6-9]00/.test(st.fontWeight)) out = h('strong', null, out);
    if (st.fontStyle === 'italic') out = h('em', null, out);
  }
  return out;
}
export function onPaste(e, root) {
  const data = e.clipboardData;
  const html = data.getData('text/html');
  const text = data.getData('text/plain');
  e.preventDefault();
  if (root.hasAttribute('data-plain')) return cmd('insertText', text.replace(/\s+/g, ' ').trim());
  if (!html || e.shiftKey) {
    const lines = text.replace(/\r/g, '').split(/\n{2,}|\n/).filter((l) => l.trim());
    if (lines.length < 2) return cmd('insertText', text.replace(/\n/g, ' '));
    return cmd('insertHTML', lines.map((l) => h('p', null, l).outerHTML).join(''));
  }
  const box = h('div', null, ...[...new DOMParser().parseFromString(html, 'text/html').body.childNodes].map(cleanPaste));
  box.querySelectorAll('[data-gone]').forEach((g) => g.replaceWith(...g.childNodes));
  box.querySelectorAll('li > p').forEach((p) => p.replaceWith(...p.childNodes));
  box.querySelectorAll('p,h2,h3,li,strong,em').forEach((x) => { if (!x.textContent.trim()) x.remove(); });
  const parts = [...box.childNodes].filter((n) => n.nodeType !== 3 || n.data.trim());
  // One paragraph goes into the line where the cursor is; several come in as their own lines.
  if (parts.length === 1 && parts[0].tagName === 'P') return cmd('insertHTML', parts[0].innerHTML);
  cmd('insertHTML', box.innerHTML.trim());
  tidy(root);
}

// ---------- links ----------
const linkAtCaret = (root) => {
  const s = getSelection();
  if (!s.rangeCount) return null;
  const n = s.anchorNode.nodeType === 1 ? s.anchorNode.childNodes[s.anchorOffset] || s.anchorNode : s.anchorNode;
  const a = (n.nodeType === 1 ? n : n.parentElement)?.closest('a');
  return a && root.contains(a) ? a : null;
};
export async function editLink(root, done) {
  const s = getSelection();
  const a = linkAtCaret(root);
  if (a?.classList.contains('contact-email')) return;
  const range = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
  const bare = !a && (!range || range.collapsed);
  const got = await pickLink({ href: a?.getAttribute('href') || '', text: bare ? '' : null, canRemove: !!a });
  root.focus();
  if (range) { s.removeAllRanges(); s.addRange(range); }
  if (!got) return;
  if (a) { if (got.remove) a.replaceWith(...a.childNodes); else a.setAttribute('href', got.href); } else if (bare) cmd('insertHTML', h('a', { href: got.href }, got.text).outerHTML + '&nbsp;');
  else cmd('createLink', got.href);
  done();
}

// ---------- the toolbar ----------
/** getRoot: the text being edited. changed: called after each change. extra: more buttons. */
export function textTools(getRoot, changed, extra = []) {
  const act = (fn) => () => { const r = getRoot(); if (!r) return; if (!caretIn(r)) r.focus(); fn(r); tidy(r); changed(r); update(); };
  const styleBtn = h('button', { type: 'button', class: 'tt-style', title: 'Kind of text', on: { mousedown: (e) => e.preventDefault(), click: () => menu(styleBtn, STYLES.map(([tag, cls, label]) => ({ label, cls: `st st-${cls.split(' ')[0] || tag}`, on: styleBtn.dataset.v === label, fn: act((r) => setStyle(r, tag, cls)) }))) } }, h('span', null, 'Normal text'), icon('caret', 14));
  const b = h('button', { type: 'button', class: 'ic-btn', title: 'Bold', 'aria-label': 'Bold', on: { mousedown: (e) => e.preventDefault(), click: act(() => cmd('bold')) } }, h('b', null, 'B'));
  const i = h('button', { type: 'button', class: 'ic-btn', title: 'Italic', 'aria-label': 'Italic', on: { mousedown: (e) => e.preventDefault(), click: act(() => cmd('italic')) } }, h('i', null, 'I'));
  const colour = iconBtn('colour', 'Text colour', () => menu(colour, [
    ['', 'Usual colour', 'var(--ink)'], ['c-leaf', 'Main colour', 'var(--leaf)'], ['c-soil', 'Earth', 'var(--soil)'], ['c-red', 'Red', 'var(--red)'], ['c-muted', 'Grey', 'var(--muted)'],
  ].map(([cls, label, swatch]) => ({ label, swatch, fn: act((r) => setColour(r, cls)) }))));
  const align = iconBtn('al', 'Left, centre or right', () => menu(align, [['', 'Left', 'al'], ['ta-center', 'Centre', 'ac'], ['ta-right', 'Right', 'ar']].map(([cls, label, ic]) => ({ label, icon: ic, fn: act((r) => setAlign(r, cls)) }))));
  const ul = iconBtn('ul', 'Bulleted list', act((r) => toggleList(r, 'ul')));
  const ol = iconBtn('ol', 'Numbered list', act((r) => toggleList(r, 'ol')));
  const link = iconBtn('link', 'Link', () => { const r = getRoot(); if (r) editLink(r, () => { changed(r); update(); }); });
  const clear = iconBtn('clear', 'Remove formatting', act((r) => { cmd('removeFormat'); setColour(r, ''); }));

  function update() {
    const r = getRoot();
    if (!r || !caretIn(r)) return;
    const first = blocksInSelection(r)[0];
    const tag = first ? (first.closest('blockquote') && r.contains(first.closest('blockquote')) ? 'blockquote' : first.tagName.toLowerCase()) : 'p';
    const st = tag === 'li' ? 'List' : (STYLES.find(([t, c]) => t === tag && (t !== 'p' || (c ? first.classList.contains(c.split(' ')[0]) : !STYLE_CLASSES.slice(0, 2).some((x) => first?.classList.contains(x))))) || STYLES[0])[2];
    styleBtn.firstChild.textContent = st; styleBtn.dataset.v = st;
    b.classList.toggle('is-on', document.queryCommandState('bold') && !/^h/.test(tag));
    i.classList.toggle('is-on', document.queryCommandState('italic'));
    ul.classList.toggle('is-on', !!first?.closest('ul'));
    ol.classList.toggle('is-on', !!first?.closest('ol'));
    link.classList.toggle('is-on', !!linkAtCaret(r));
    const holder = first?.tagName === 'LI' ? first.closest('ul,ol') : first;
    align.replaceChildren(icon(holder?.classList.contains('ta-center') ? 'ac' : holder?.classList.contains('ta-right') ? 'ar' : 'al'));
  }
  const bar = h('div', { class: 'tt', role: 'toolbar', 'aria-label': 'Text formatting' }, styleBtn, b, i, link, ul, ol, align, colour, clear, extra);
  bar.update = update;
  return bar;
}

/** Keys that behave the same in every text box. */
export function onTextKey(e, root, done) {
  if (root.hasAttribute('data-plain')) { if (e.key === 'Enter') e.preventDefault(); return; }
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); editLink(root, done); }
  // "- " or "1. " at the start of a line begins a list.
  if (e.key === ' ' && !e.isComposing) {
    const line = blocksInSelection(root)[0];
    const s = getSelection();
    if (line?.tagName === 'P' && s.isCollapsed && s.anchorNode.nodeType === 3) {
      const upTo = document.createRange(); upTo.setStart(line, 0); upTo.setEnd(s.anchorNode, s.anchorOffset);
      const mark = upTo.toString();
      if (/^([-*•]|1[.)])$/.test(mark)) {
        e.preventDefault(); upTo.deleteContents();
        if (!line.textContent) line.replaceChildren(h('br'));
        s.collapse(line, 0); toggleList(root, /^1/.test(mark) ? 'ol' : 'ul'); done(); return;
      }
    }
  }
  // Enter on an empty line inside a quote leaves the quote.
  if (e.key === 'Enter' && !e.shiftKey) {
    const line = blocksInSelection(root)[0];
    if (line?.tagName === 'BLOCKQUOTE' && !e.isComposing) {
      const r = getSelection().getRangeAt(0);
      const rest = r.cloneRange(); rest.setEndAfter(line.lastChild || line);
      if (!rest.toString().trim()) { e.preventDefault(); const p = h('p', null, h('br')); line.after(p); getSelection().collapse(p, 0); done(); }
    }
  }
}
document.execCommand?.('defaultParagraphSeparator', false, 'p');
