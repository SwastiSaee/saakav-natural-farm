// Editing the website in place, for signed-in admins only (the server only sends this file to them).
//  - On farm pages: "Edit this page" makes the marked text editable and photos replaceable.
//  - In the journal entry form: a small word-processor box for the entry.
(() => {
  'use strict';

  const post = async (url, body) => {
    const opts = { method: 'POST', credentials: 'same-origin', headers: {} };
    if (body instanceof FormData) opts.body = body;
    else { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || 'Could not save. Are you still signed in?');
    return data;
  };

  const choosePhoto = () => new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.addEventListener('change', () => resolve(input.files[0] || null));
    input.click();
  });

  const uploadPhoto = async (file) => {
    if (file.size > 4 * 1024 * 1024) throw new Error('That photo is too large (4 MB at most). Try a smaller copy.');
    const fd = new FormData();
    fd.append('image', file);
    return (await post('/admin/site/photo', fd)).url;
  };

  const cmd = (name, value = null) => document.execCommand(name, false, value);
  const INLINE_TAGS = ['P', 'H1', 'H2', 'H3', 'H4', 'LI', 'SPAN', 'A'];
  const isInline = (el) => INLINE_TAGS.includes(el.tagName);

  // Paste as plain text, so styles from other websites or Word don't come along.
  const plainPaste = (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    cmd('insertText', text);
  };

  // ---------- toolbar ----------
  function makeToolbar(getTarget, { onRestore } = {}) {
    const bar = document.createElement('div');
    bar.className = 'edit-toolbar';
    bar.setAttribute('role', 'toolbar');
    const button = (label, title, fn, cls = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = label;
      b.title = title;
      b.className = cls;
      b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the text selection
      b.addEventListener('click', () => fn(getTarget()));
      bar.appendChild(b);
      return b;
    };
    const blockOnly = [];
    blockOnly.push(button('Heading', 'Make this line a heading', () => cmd('formatBlock', 'H2')));
    blockOnly.push(button('Text', 'Make this line normal text', () => cmd('formatBlock', 'P')));
    button('<b>B</b>', 'Bold', () => cmd('bold'));
    button('<i>I</i>', 'Italic', () => cmd('italic'));
    blockOnly.push(button('• List', 'Bulleted list', () => cmd('insertUnorderedList')));
    blockOnly.push(button('1. List', 'Numbered list', () => cmd('insertOrderedList')));
    button('Link', 'Turn the selected words into a link', () => {
      const url = prompt('Link to (a web address, or an email address):', 'https://');
      if (!url || url === 'https://') return;
      cmd('createLink', /^[^/:]+@[^/:]+$/.test(url) ? 'mailto:' + url : url);
    });
    button('Unlink', 'Remove a link', () => cmd('unlink'));
    const photoBtn = button('Photo', 'Add a photo here', async (target) => {
      const sel = window.getSelection();
      const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      const file = await choosePhoto();
      if (!file) return;
      photoBtn.disabled = true;
      photoBtn.textContent = 'Uploading…';
      try {
        const url = await uploadPhoto(file);
        target.focus();
        if (range) { sel.removeAllRanges(); sel.addRange(range); }
        const alt = (prompt('Describe the photo in a few words (for people who cannot see it):', '') || '').replace(/[<>"&]/g, '');
        cmd('insertHTML', `<figure class="inline-photo"><img src="${url}" alt="${alt}"></figure><p><br></p>`);
      } catch (e) { alert(e.message); }
      photoBtn.disabled = false;
      photoBtn.textContent = 'Photo';
    });
    blockOnly.push(photoBtn);
    button('Clear', 'Remove bold, italics and other formatting from the selection', () => cmd('removeFormat'));
    let restoreBtn = null;
    if (onRestore) restoreBtn = button('Restore original', 'Throw away the saved changes to this part and go back to the original text', () => onRestore(getTarget()), 'edit-restore');
    bar.update = (target) => {
      const inline = target && isInline(target);
      blockOnly.forEach((b) => { b.hidden = inline; });
      if (restoreBtn) restoreBtn.hidden = !(target && target.dataset.edited);
    };
    return bar;
  }

  // ---------- the journal entry box ----------
  document.querySelectorAll('[data-rich-for]').forEach((box) => {
    box.contentEditable = 'true';
    const form = box.closest('form');
    const hidden = form.querySelector(`input[name="${box.dataset.richFor}"]`);
    const bar = makeToolbar(() => box);
    bar.update(box);
    box.before(bar);
    box.addEventListener('paste', plainPaste);
    let dirty = false;
    box.addEventListener('input', () => { dirty = true; });
    form.addEventListener('input', () => { dirty = true; });
    form.addEventListener('submit', () => { hidden.value = box.innerHTML; dirty = false; });
    window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  });

  // ---------- editing a farm page ----------
  const toggle = document.querySelector('[data-edit-toggle]');
  const blocks = [...document.querySelectorAll('[data-edit]')];
  const photos = [...document.querySelectorAll('[data-edit-img]')];
  if (!toggle || (!blocks.length && !photos.length)) return;
  toggle.hidden = false;

  const adminBar = document.querySelector('[data-admin-bar]');
  const original = new Map();
  const newPhotos = {};
  let active = null;
  let editing = false;
  let popover = null;

  const changedTexts = () => {
    const out = {};
    for (const el of blocks) {
      if (el.innerHTML !== original.get(el)) out[el.dataset.edit] = { html: el.innerHTML, inline: isInline(el) };
    }
    return out;
  };
  const hasChanges = () => Object.keys(changedTexts()).length || Object.keys(newPhotos).length;

  const status = document.createElement('span');
  status.className = 'admin-bar-status';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'admin-bar-btn primary';
  saveBtn.textContent = 'Save changes';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'admin-bar-btn';
  cancelBtn.textContent = 'Cancel';

  const restore = async (el) => {
    if (!el || !confirm('Go back to the original version of this part? Your saved changes to it will be removed.')) return;
    try {
      await post('/admin/site/save', { reset: [el.dataset.edit || el.dataset.editImg] });
      location.reload();
    } catch (e) { alert(e.message); }
  };

  const toolbar = makeToolbar(() => active, { onRestore: restore });
  toolbar.classList.add('page-toolbar');
  toolbar.hidden = true;

  function closePopover() { if (popover) { popover.remove(); popover = null; } }

  async function replacePhoto(el) {
    closePopover();
    const file = await choosePhoto();
    if (!file) return;
    el.classList.add('edit-uploading');
    try {
      const url = await uploadPhoto(file);
      newPhotos[el.dataset.editImg] = url;
      document.querySelectorAll(`[data-edit-img="${el.dataset.editImg}"]`).forEach((same) => {
        if (same.tagName === 'IMG') { same.src = url; same.removeAttribute('srcset'); }
        else same.style.backgroundImage = `url('${url}')`;
      });
      status.textContent = 'Photo ready. Press Save changes to keep it.';
    } catch (e) { alert(e.message); }
    el.classList.remove('edit-uploading');
  }

  function photoMenu(el, e) {
    closePopover();
    popover = document.createElement('div');
    popover.className = 'edit-popover';
    const choose = document.createElement('button');
    choose.type = 'button';
    choose.textContent = 'Choose a new photo';
    choose.addEventListener('click', () => replacePhoto(el));
    popover.appendChild(choose);
    if (el.dataset.edited) {
      const back = document.createElement('button');
      back.type = 'button';
      back.textContent = 'Restore the original photo';
      back.addEventListener('click', () => { closePopover(); restore(el); });
      popover.appendChild(back);
    }
    document.body.appendChild(popover);
    popover.style.left = Math.min(e.pageX, window.scrollX + document.documentElement.clientWidth - 240) + 'px';
    popover.style.top = e.pageY + 8 + 'px';
  }

  const onPhotoClick = (e) => {
    if (!editing) return;
    const el = e.target.closest('[data-edit-img]');
    // For a background photo (the big picture at the top), only clicks outside the text count.
    if (!el || (el.tagName !== 'IMG' && e.target.closest('[data-edit]'))) return;
    e.preventDefault();
    e.stopPropagation();
    photoMenu(el, e);
  };

  const keepLinksStill = (e) => {
    if (editing && e.target.closest('[data-edit] a, [data-edit-img]')) e.preventDefault();
  };

  function start() {
    editing = true;
    document.body.classList.add('is-editing');
    blocks.forEach((el) => {
      original.set(el, el.innerHTML);
      el.contentEditable = 'true';
      el.spellcheck = true;
      el.addEventListener('paste', plainPaste);
      el.addEventListener('focus', () => { active = el; toolbar.hidden = false; toolbar.update(el); });
      el.addEventListener('keydown', (e) => { if (isInline(el) && e.key === 'Enter') e.preventDefault(); });
    });
    photos.forEach((el) => el.setAttribute('title', 'Click to change this photo'));
    toggle.hidden = true;
    adminBar.querySelector('.admin-bar-label').textContent = 'Editing: click any outlined text to change it, or a photo to replace it';
    adminBar.querySelector('.admin-bar-actions').prepend(status, cancelBtn, saveBtn);
    adminBar.after(toolbar);
  }

  toggle.addEventListener('click', start);
  document.addEventListener('click', onPhotoClick, true);
  document.addEventListener('click', keepLinksStill);
  document.addEventListener('click', (e) => { if (popover && !popover.contains(e.target) && !e.target.closest('[data-edit-img]')) closePopover(); });

  cancelBtn.addEventListener('click', () => {
    if (hasChanges() && !confirm('Throw away the changes you have not saved?')) return;
    window.onbeforeunload = null;
    editing = false;
    location.reload();
  });

  saveBtn.addEventListener('click', async () => {
    const texts = changedTexts();
    if (!Object.keys(texts).length && !Object.keys(newPhotos).length) { status.textContent = 'Nothing has changed yet.'; return; }
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      await post('/admin/site/save', { texts, images: newPhotos });
      editing = false;
      location.reload();
    } catch (e) {
      alert(e.message);
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save changes';
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (editing && hasChanges()) { e.preventDefault(); e.returnValue = ''; }
  });
})();
