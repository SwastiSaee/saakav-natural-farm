// Farm admin → Products & stock: change many products, and add many photos, then save them all at once.
// Only what was changed is sent (see saveProducts in src/product-edit.js).
import { h, api, dialog, btn, ask, toast, oops, whenSignedOut } from './ui.js';
import { shrink } from './photos.js';

const $ = (id) => document.getElementById(id);
const valueOf = (el) => (el.type === 'checkbox' ? (el.checked ? '1' : '') : el.value.trim());
const setValue = (el, v) => { if (el.type === 'checkbox') el.checked = !!v; else el.value = v; };

const rows = [...document.querySelectorAll('.pe-row')].map((el) => {
  const inputs = Object.fromEntries([...el.querySelectorAll('[data-k]')].map((i) => [i.dataset.k, i]));
  const img = el.querySelector('.pe-photo img');
  return { id: Number(el.dataset.id), el, inputs, was: {}, image: img?.getAttribute('src') || null, photo: null, error: el.querySelector('.pe-error') };
});
const remember = (r) => { for (const [k, i] of Object.entries(r.inputs)) r.was[k] = valueOf(i); };
// At first, what the server sent: a browser may already have put back words typed before a reload.
const sent = (i) => (i.type === 'checkbox' ? (i.defaultChecked ? '1' : '') : i.tagName === 'SELECT' ? ([...i.options].find((o) => o.defaultSelected) || i.options[0]).value : i.defaultValue.trim());
for (const r of rows) for (const [k, i] of Object.entries(r.inputs)) r.was[k] = sent(i);

const changed = (r) => Object.fromEntries(Object.entries(r.inputs).filter(([k, i]) => valueOf(i) !== r.was[k]).map(([k, i]) => [k, valueOf(i)]));
const isChanged = (r) => !!r.photo || Object.keys(changed(r)).length > 0;
let saving = false;

// ---------- what is shown ----------
function drawPhoto(r) {
  const src = r.photo ? r.photo.url : r.image;
  r.el.querySelector('.pe-photo').replaceChildren(src ? h('img', { src, alt: '' }) : h('span', null, 'Add photo'));
}
function draw(r) {
  for (const [k, i] of Object.entries(r.inputs)) i.classList.toggle('is-changed', valueOf(i) !== r.was[k]);
  r.el.classList.toggle('is-changed', isChanged(r));
  r.el.classList.toggle('is-hidden', !r.inputs.active.checked);
  r.el.querySelector('.pe-photo').classList.toggle('is-changed', !!r.photo);
  r.inputs.stock.classList.toggle('is-low', !r.inputs.enquire_only.checked && Number(r.inputs.stock.value) <= 5);
  r.inputs.price.placeholder = r.inputs.enquire_only.checked ? 'On request' : '';
}
function drawBar() {
  const n = rows.filter(isChanged).length;
  $('pe-bar').hidden = !n && !saving;
  if (!saving) $('pe-count').textContent = `${n} product${n === 1 ? '' : 's'} changed, not saved yet`;
}
function filter() {
  const show = $('pe-show').value;
  const find = $('pe-find').value.trim().toLowerCase();
  let n = 0;
  for (const r of rows) {
    // By what is saved, so a row does not vanish while it is being changed.
    const inShow = !show || (show === 'no-photo' ? !r.image : show === 'hidden' ? !r.was.active : r.was.category === show || r.was.category.startsWith(show + '/'));
    const inFind = !find || `${r.was.name} ${r.was.name_local}`.toLowerCase().includes(find);
    r.el.hidden = !(inShow && inFind);
    if (!r.el.hidden) n++;
  }
  $('pe-none').hidden = n > 0;
}
$('pe-show').addEventListener('change', filter);
$('pe-find').addEventListener('input', filter);

for (const r of rows) {
  draw(r);
  r.el.addEventListener('input', (e) => {
    // Typing a price means it can be ordered now.
    if (e.target === r.inputs.price && r.inputs.price.value.trim()) r.inputs.enquire_only.checked = false;
    draw(r); drawBar();
  });
  r.el.querySelector('.pe-photo').addEventListener('click', async () => { const [file] = await chooseFiles(false); if (file) await place(r, file); });
}

// ---------- photos ----------
function chooseFiles(multiple) {
  return new Promise((done) => {
    const input = h('input', { type: 'file', accept: 'image/*', multiple, hidden: true });
    input.addEventListener('change', () => { done([...input.files]); input.remove(); });
    input.addEventListener('cancel', () => { done([]); input.remove(); });
    document.body.append(input);
    input.click();
  });
}
const usePhoto = (r, photo) => { if (r.photo && r.photo !== photo) URL.revokeObjectURL(r.photo.url); r.photo = photo; drawPhoto(r); draw(r); drawBar(); };
async function place(r, file) {
  try { const small = await shrink(file); usePhoto(r, { file: small, url: URL.createObjectURL(small) }); } catch (e) { oops(e); }
}

const words = (s) => String(s).toLowerCase().normalize('NFKD').replace(/\.\w{2,5}$/, '').replace(/[^\p{L}\p{M}]+/gu, ' ').split(' ').filter((w) => w.length > 1 && !['seed', 'seeds', 'and', 'the', 'img', 'photo', 'image'].includes(w));
/** The product a file name speaks of ("black-gram.jpg", "उडीद.jpg"), if that is clear. */
function guess(fileName, taken) {
  const f = new Set(words(fileName));
  if (!f.size) return null;
  const best = rows.filter((r) => !taken.has(r)).map((r) => {
    const score = Math.max(...[r.inputs.name.value, ...r.inputs.name_local.value.split('/')].map((name) => {
      const p = new Set(words(name));
      const both = [...p].filter((w) => f.has(w)).length;
      return both ? both / new Set([...p, ...f]).size : 0;
    }));
    return { r, score: score + (r.el.hidden ? 0 : 0.01) }; // what is on the screen goes first
  }).sort((a, b) => b.score - a.score);
  return best[0]?.score >= 0.5 && best[0].score > (best[1]?.score || 0) ? best[0].r : null;
}

async function addMany(files) {
  files = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
  if (!files.length) return;
  const note = h('p', { class: 'ui-hint', role: 'status' });
  const list = h('ul', { class: 'pe-match' });
  const items = [];
  const nameOf = (r) => r.inputs.name.value.trim() + (r.inputs.name_local.value.trim() ? ` (${r.inputs.name_local.value.trim()})` : '');
  const use = btn('Use these photos', () => { use.disabled = true; for (const i of items) if (i.r) { usePhoto(i.r, i.photo); i.used = true; } const n = items.filter((i) => i.used).length; d.close(); if (n) toast(`${n} photo${n === 1 ? '' : 's'} added. Press Save all to put ${n === 1 ? 'it' : 'them'} in the shop.`); }, 'primary');
  const d = dialog({ title: 'Which photo is which?', wide: true, body: [note, list], actions: [use], onClose: () => items.forEach((i) => { if (!i.used) URL.revokeObjectURL(i.photo.url); }) });
  const redraw = () => {
    const taken = new Map(items.filter((i) => i.r).map((i) => [i.r, i]));
    for (const i of items) {
      const option = (r) => h('option', { value: String(r.id), selected: i.r === r }, nameOf(r));
      const free = rows.filter((r) => !taken.has(r) || i.r === r).sort((a, b) => a.el.hidden - b.el.hidden);
      const without = free.filter((r) => !r.image && !(r.photo && i.r !== r));
      i.select.replaceChildren(h('option', { value: '', selected: !i.r }, 'Choose the product'),
        h('optgroup', { label: 'Without a photo' }, without.map(option)), h('optgroup', { label: 'Change the photo of' }, free.filter((r) => !without.includes(r)).map(option)));
      i.li.classList.toggle('is-done', !!i.r);
    }
    const left = items.filter((i) => !i.r).length;
    note.textContent = reading ? `Getting the photos ready: ${items.length} of ${files.length}` : left ? `${left} photo${left === 1 ? '' : 's'} still without a product. Any you leave like that are not used.` : 'All photos have a product.';
    use.disabled = reading || left === items.length;
  };
  let reading = true;
  redraw();
  const bad = [];
  for (const file of files) { // one after another, so a phone does not run out of memory
    if (!d.el.isConnected) return;
    try {
      const small = await shrink(file);
      const i = { photo: { file: small, url: URL.createObjectURL(small) }, r: guess(file.name, new Set(items.map((x) => x.r).filter(Boolean))) };
      i.select = h('select', { 'aria-label': `Product for photo ${items.length + 1}`, on: { change: () => { i.r = rows.find((r) => r.id === Number(i.select.value)) || null; redraw(); } } });
      i.li = h('li', null, h('img', { src: i.photo.url, alt: '' }), i.select);
      items.push(i);
      list.append(i.li);
    } catch (e) { bad.push(e.message); }
    redraw();
  }
  reading = false;
  redraw();
  if (bad.length) list.after(h('p', { class: 'ui-error' }, `${bad.length} could not be used. ${bad[0]}`));
}
$('pe-photos').addEventListener('click', async () => addMany(await chooseFiles(true)));

// Photos dragged from the computer: one onto a product, or many anywhere on the page.
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (saving || document.querySelector('dialog[open]')) return;
  const files = [...e.dataTransfer.files];
  const r = files.length === 1 && rows.find((x) => x.el.contains(e.target));
  if (r) place(r, files[0]); else addMany(files);
});

// ---------- the same for many ----------
$('pe-fill-go').addEventListener('click', async () => {
  const k = $('pe-fill-key').value;
  const v = $('pe-fill-value').value.trim();
  const shown = rows.filter((r) => !r.el.hidden);
  if (!v) return toast('Please type what to fill in.', { error: true });
  if (!shown.length) return;
  const label = $('pe-fill-key').selectedOptions[0].textContent;
  if (!(await ask({ title: `Fill in ${shown.length} product${shown.length === 1 ? '' : 's'}?`, text: `${label} becomes ${v} for every product in the list below. Use "Show" to choose which ones. Nothing is saved until you press Save all.`, ok: 'Fill in' }))) return;
  for (const r of shown) { setValue(r.inputs[k], v); if (k === 'price') r.inputs.enquire_only.checked = false; draw(r); }
  drawBar();
});

// ---------- saving ----------
const showError = (r, problems) => {
  r.error.hidden = !problems;
  r.error.textContent = problems ? Object.values(problems).join('. ') : '';
  for (const [k, i] of Object.entries(r.inputs)) i.classList.toggle('is-wrong', !!problems?.[k]);
  if (problems && Object.keys(problems).some((k) => r.inputs[k]?.closest('.pe-more'))) r.el.querySelector('.pe-more').open = true;
};

$('pe-save').addEventListener('click', async () => {
  const todo = rows.filter(isChanged);
  if (!todo.length || saving) return;
  saving = true;
  $('pe-save').disabled = $('pe-undo').disabled = true;
  document.querySelector('#pe-list').inert = true;
  const say = (t) => { $('pe-count').textContent = t; };
  let failed = null;
  let wrong = 0;
  let good = 0;
  try {
    // The photos first, two at a time. One that has gone up is not sent again if something later fails.
    const photos = todo.filter((r) => r.photo && !r.photo.saved);
    let up = 0;
    const queue = [...photos];
    if (photos.length) say(`Sending photo 1 of ${photos.length}…`);
    await Promise.all([0, 1].map(async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        const fd = new FormData();
        fd.append('image', r.photo.file);
        try { r.photo.saved = (await api('/photo', fd)).url; } catch (e) { failed ||= e; queue.length = 0; return; }
        up++;
        if (up < photos.length) say(`Sending photo ${up + 1} of ${photos.length}…`);
      }
    }));
    if (failed) throw failed;
    say('Saving…');
    for (let i = 0; i < todo.length; i += 20) {
      const part = todo.slice(i, i + 20);
      const { saved, problems } = await api('/products', { rows: part.map((r) => ({ id: r.id, set: { ...changed(r), ...(r.photo ? { image: r.photo.saved } : {}) } })) });
      for (const r of part) {
        showError(r, problems[r.id]);
        if (saved.includes(r.id)) {
          good++;
          if (r.photo) { r.image = r.photo.saved; URL.revokeObjectURL(r.photo.url); r.photo = null; drawPhoto(r); }
          remember(r);
        } else wrong++;
      }
    }
  } catch (e) { failed = e; }
  saving = false;
  $('pe-save').disabled = $('pe-undo').disabled = false;
  document.querySelector('#pe-list').inert = false;
  rows.forEach(draw);
  drawBar();
  if (failed) oops(failed);
  else if (wrong) {
    toast(`${good ? `${good} saved. ` : ''}${wrong} need${wrong === 1 ? 's' : ''} a correction, shown in red.`, { error: true, stay: 7000 });
    const first = todo.find((r) => !r.error.hidden);
    if (first.el.hidden) { $('pe-show').value = ''; $('pe-find').value = ''; filter(); }
    first.el.scrollIntoView({ block: 'center' });
  } else toast(`Saved ${good} product${good === 1 ? '' : 's'}.`);
});

$('pe-undo').addEventListener('click', async () => {
  const n = rows.filter(isChanged).length;
  if (!(await ask({ title: 'Undo all changes?', text: `${n} product${n === 1 ? '' : 's'} will go back to how ${n === 1 ? 'it was' : 'they were'} last saved.`, ok: 'Undo all', danger: true }))) return;
  for (const r of rows) {
    for (const [k, i] of Object.entries(r.inputs)) setValue(i, r.was[k]);
    if (r.photo) { URL.revokeObjectURL(r.photo.url); r.photo = null; drawPhoto(r); }
    showError(r, null);
    draw(r);
  }
  drawBar();
});

whenSignedOut(() => toast('You have been signed out. Sign in again in another tab, then press Save all here.', { error: true, stay: 15000 }));
addEventListener('beforeunload', (e) => { if (rows.some(isChanged)) e.preventDefault(); });
// The browser may bring back what was typed before a reload.
addEventListener('pageshow', () => { rows.forEach(draw); drawBar(); filter(); });
