// The journal entry form: the same text tools as the page editor, plus photos inside the text.
import { h, iconBtn, menu, dialog, btn, oops, ask, field, textInput } from './ui.js';
import { textTools, onPaste, onTextKey, tidy, startLine, caretIn } from './text.js';
import { pickPhotos } from './photos.js';

const root = document.querySelector('[data-rich-for]');
const form = root.closest('form');
const out = form.elements[root.dataset.richFor];
let dirty = false;
const changed = () => { dirty = true; };

const line = () => h('p', null, h('br'));
const figure = (p) => h('figure', { class: 'inline-photo' }, h('img', { src: p.src, alt: p.alt || '' }));
let last = null; // where the cursor was, for when the toolbar or a dialog took over
document.addEventListener('selectionchange', () => { if (caretIn(root)) { last = getSelection().getRangeAt(0).cloneRange(); tools.update(); } });

function placePhotos(pics) {
  let at = last && root.contains(last.startContainer) ? last.startContainer : root.lastChild;
  while (at && at.parentNode !== root) at = at.parentNode;
  const figs = pics.map(figure);
  if (at) at.after(...figs); else root.append(...figs);
  if (at?.tagName === 'P' && !at.textContent.trim() && !at.querySelector('img')) at.remove();
  let after = figs.at(-1).nextElementSibling;
  if (!after || after.tagName === 'FIGURE') { after = line(); figs.at(-1).after(after); }
  root.focus();
  getSelection().collapse(after, 0);
  changed();
}
async function addPhotos(files = null) {
  const pics = await pickPhotos({ multiple: true, files });
  if (pics.length) placePhotos(pics);
}

const tools = textTools(() => root, changed, [iconBtn('photo', 'Add photos', () => addPhotos())]);
root.before(tools);
root.contentEditable = 'true';
root.spellcheck = true;
startLine(root);

root.addEventListener('focus', () => startLine(root));
root.addEventListener('input', () => { startLine(root); tidy(root); changed(); tools.update(); });
root.addEventListener('keydown', (e) => onTextKey(e, root, () => { changed(); tools.update(); }));
root.addEventListener('paste', (e) => {
  const pics = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
  if (pics.length) { e.preventDefault(); addPhotos(pics); } else { onPaste(e, root); changed(); }
});
root.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
root.addEventListener('drop', (e) => {
  const pics = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
  if (!pics.length) return;
  e.preventDefault();
  const r = document.caretRangeFromPoint?.(e.clientX, e.clientY);
  if (r) last = r;
  addPhotos(pics);
});

/** A photo in the text: click it to change it, describe it, caption it, move it or take it out. */
root.addEventListener('click', (e) => {
  if (e.target.closest('a')) e.preventDefault();
  const img = e.target.closest('img');
  if (!img) return;
  const fig = img.closest('figure') || img;
  const cap = fig.querySelector?.('figcaption');
  menu(img, [
    { label: 'Change photo', icon: 'photo', fn: async () => { const [p] = await pickPhotos(); if (p) { img.src = p.src; img.alt = p.alt; changed(); } } },
    { label: 'Describe the photo', icon: 'text', note: 'Read aloud to people who cannot see it', fn: () => describe(img) },
    fig.tagName === 'FIGURE' && !cap && { label: 'Add words under it', icon: 'text', fn: () => { const c = h('figcaption', null, h('br')); fig.append(c); root.focus(); getSelection().collapse(c, 0); changed(); } },
    '-',
    fig.previousElementSibling && { label: 'Move up', icon: 'up', fn: () => { fig.previousElementSibling.before(fig); changed(); } },
    fig.nextElementSibling && { label: 'Move down', icon: 'down', fn: () => { fig.nextElementSibling.after(fig); changed(); } },
    { label: 'Take it out', icon: 'bin', danger: true, fn: () => { fig.remove(); startLine(root); changed(); } },
  ]);
});
function describe(img) {
  let v = img.alt;
  const d = dialog({
    title: 'Describe the photo',
    body: field('What does it show?', textInput(v, (x) => { v = x; })),
    actions: [btn('Cancel', () => d.close()), btn('Save', () => { img.alt = v.trim(); changed(); d.close(); }, 'primary')],
  });
}

form.addEventListener('input', changed);
form.addEventListener('submit', () => {
  root.querySelectorAll('figcaption').forEach((c) => { if (!c.textContent.trim()) c.remove(); });
  out.value = root.innerHTML;
  dirty = false;
});
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
