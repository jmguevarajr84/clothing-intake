// Clothing Intake: photo -> AI details & price -> QR price label.
// Offline-first; all records live on the device in IndexedDB.
import {
  DEPARTMENTS, ATTRS, SIZE_TYPES, PATTERNS, CONDITIONS, SIZE_PICKS, childrenAt, attrsFor, cleanPath,
} from './taxonomy.js';
import qrcode from './vendor/qrcode.mjs';

// ---------- Tiny helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const money = (n) => (n == null || n === '' || isNaN(n) ? '' : '$' + Number(n).toFixed(2));
const parsePrice = (v) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')); return isNaN(n) ? null : Math.round(n * 100) / 100; };
const stamp = () => new Date().toISOString().slice(0, 10);
const LEVEL_NAMES = ['Category', 'Type', 'Style', 'Detail', 'Detail'];

let toastTimer;
function toast(msg, ms = 2000) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

let objUrls = [];
const objURL = (blob) => { const u = URL.createObjectURL(blob); objUrls.push(u); return u; };
const releaseUrls = () => { objUrls.forEach(URL.revokeObjectURL); objUrls = []; };

// ---------- Settings ----------
const DEFAULTS = { prefix: 'UC', next: 1, apiKey: '', webSearch: true, labelSize: '2.25x1.25', qrMode: 'full' };
const settings = {
  get() { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('settings') || '{}') }; },
  set(s) { localStorage.setItem('settings', JSON.stringify(s)); },
};
function nextSku() {
  const s = settings.get();
  const sku = `${s.prefix}-${String(s.next).padStart(5, '0')}`;
  settings.set({ ...s, next: s.next + 1 });
  return sku;
}
const LABEL_SIZES = { '2x1': '2" × 1"', '2.25x1.25': '2.25" × 1.25"', '3x2': '3" × 2"', '4x6': '4" × 6"' };

// ---------- IndexedDB ----------
let dbPromise;
function db() {
  return (dbPromise ??= new Promise((res, rej) => {
    const r = indexedDB.open('clothing-intake', 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('products')) d.createObjectStore('products', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('products', mode);
    let out;
    const req = fn(t.objectStore('products'));
    if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const getAll = () => tx('readonly', (s) => s.getAll());
const getOne = (id) => tx('readonly', (s) => s.get(id));
const put = (v) => tx('readwrite', (s) => s.put(v));
const del = (id) => tx('readwrite', (s) => s.delete(id));
const clearAll = () => tx('readwrite', (s) => s.clear());

// ---------- Photos ----------
function loadImage(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(u); res(img); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Could not read image')); };
    img.src = u;
  });
}
async function shrink(file, max = 1280) {
  const img = await loadImage(file);
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
}
const blobToDataURL = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
const dataURLToBlob = (u) => fetch(u).then((r) => r.blob());

// ---------- Item text helpers ----------
const fullPath = (p) => [p.department, ...(p.path || [])].filter(Boolean);
const pathText = (p) => fullPath(p).join(' > ');
const attrText = (p) => Object.entries(p.attrs || {}).filter(([, v]) => v).map(([k, v]) => `${ATTRS[k]?.label || k}: ${v}`).join('; ');
function autoTitle(p) {
  const leaf = (p.path || []).slice(1).join(' ') || (p.path || [])[0] || 'Item';
  const dept = p.department && p.department !== 'Unisex' ? `${p.department}'s` : '';
  return [p.brand, dept, leaf, p.color, p.size && `Size ${p.size}`].filter(Boolean).join(' ').slice(0, 80);
}
const ascii = (s) => String(s ?? '').normalize('NFKD').replace(/[^\x20-\x7E\n]/g, '');
function qrText(p) {
  const s = settings.get();
  const lines = [`SKU: ${p.sku}`, `Price: ${money(p.price) || 'n/a'}`, `Item: ${p.title || autoTitle(p)}`];
  if (s.qrMode === 'full') {
    lines.push(
      `Category: ${pathText(p)}`,
      p.size && `Size: ${p.size}${p.sizeType && p.sizeType !== 'Regular' ? ` (${p.sizeType})` : ''}`,
      p.color && `Color: ${[p.color, p.color2].filter(Boolean).join(' / ')}`,
      p.pattern && `Pattern: ${p.pattern}`,
      p.material && `Material: ${p.material}`,
      p.condition && `Condition: ${p.condition}`,
      attrText(p),
    );
  }
  return ascii(lines.filter(Boolean).join('\n'));
}
function qrSvg(text) {
  const qr = qrcode(0, 'L');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

// ---------- Files out ----------
async function saveFile(name, blob) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function toCSV(items) {
  const head = ['SKU', 'Title', 'Department', 'Category', 'Type', 'Style', 'Full category', 'Brand', 'Size', 'Size type', 'Color', 'Secondary color',
    'Pattern', 'Material', 'Condition', 'Details', 'Style tags', 'Flaws', 'Price', 'Price low', 'Price high', 'Description', 'Source', 'Notes', 'Photos', 'Created'];
  const rows = items.sort((a, b) => a.createdAt - b.createdAt).map((p) => [
    p.sku, p.title, p.department, p.path?.[0], p.path?.[1], p.path?.slice(2).join(' > '), pathText(p), p.brand, p.size, p.sizeType, p.color, p.color2,
    p.pattern, p.material, p.condition, attrText(p), (p.styleTags || []).join(', '), p.flaws, p.price ?? '', p.priceLow ?? '', p.priceHigh ?? '',
    p.description, p.source, p.notes, (p.photos || []).length, new Date(p.createdAt).toLocaleString(),
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

// ---------- UI building blocks ----------
function setBar(title, backHref) {
  $('#title').textContent = title;
  document.title = title;
  $('#back').hidden = !backHref;
  if (backHref) $('#back').href = backHref;
  $('#gear').hidden = !!backHref;
}
const chipRow = (name, options, value, cls = '') =>
  `<div class="chips ${cls}" data-name="${esc(name)}">${options.map((o) => `<button type="button" class="chip${o === value ? ' on' : ''}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
const field = (label, inner, id) => `<div class="field">${id ? `<label for="${id}">${label}</label>` : `<span class="label">${label}</span>`}${inner}</div>`;
const input = (name, value, attrs = '') => `<input type="text" id="${name}" name="${name}" value="${esc(value)}" ${attrs}>`;

const thumb = (p) => (p.photos?.length ? `<img class="thumb" src="${objURL(p.photos[0])}" alt="">` : `<div class="thumb">No photo</div>`);
const productRow = (p) => `
  <a class="row" href="#/item/${p.id}">
    ${thumb(p)}
    <div class="grow">
      <div class="t1">${esc(p.title || autoTitle(p))}</div>
      <div class="t2">${esc(p.sku)}${p.size ? ` · Size ${esc(p.size)}` : ''}${p.condition ? ` · ${esc(p.condition)}` : ''}</div>
    </div>
    <div class="right"><b>${money(p.price)}</b></div>
  </a>`;

// ---------- Screens ----------
async function home() {
  setBar('Clothing Intake');
  const items = (await getAll()).sort((a, b) => b.createdAt - a.createdAt);
  const today = new Date().toDateString();
  const total = items.reduce((n, p) => n + (p.price || 0), 0);
  const noKey = !settings.get().apiKey;

  view.innerHTML = `
    ${noKey ? `<a class="card notice" href="#/settings"><b>AI pricing is off.</b> Add your Anthropic API key in Settings to fill items in from a photo. You can still add items by hand.</a>` : ''}
    <div class="stats">
      <div class="stat"><b>${items.filter((p) => new Date(p.createdAt).toDateString() === today).length}</b><span>Added today</span></div>
      <div class="stat"><b>${items.length}</b><span>Items</span></div>
      <div class="stat"><b>${money(total) || '$0.00'}</b><span>Total value</span></div>
    </div>
    <input type="search" id="q" class="search" placeholder="Search title, SKU, brand, size, color…" autocomplete="off">
    <div id="results"></div>
    <a class="fab" href="#/new">+ New item</a>`;

  const draw = (q) => {
    releaseUrls();
    q = q.trim().toLowerCase();
    const list = q
      ? items.filter((p) => [p.title, p.sku, p.brand, p.size, p.color, p.color2, pathText(p), p.material, (p.styleTags || []).join(' ')].some((v) => String(v ?? '').toLowerCase().includes(q)))
      : items;
    $('#results').innerHTML = list.length
      ? `<div class="list">${list.map(productRow).join('')}</div>`
      : q ? `<div class="empty">No matches.</div>`
        : `<div class="empty"><p><b>No items yet.</b></p><p>Tap <b>+ New item</b> and take a photo of a piece of clothing.</p></div>`;
  };
  draw('');
  $('#q').addEventListener('input', (e) => draw(e.target.value));
}

async function itemScreen(id) {
  const existing = id ? await getOne(id) : null;
  if (id && !existing) return notFound();
  const s = settings.get();
  const f = existing ? structuredClone(existing) : {
    id: uid(), department: '', path: [], attrs: {}, photos: [], styleTags: [], condition: '', sizeType: 'Regular',
  };
  f.attrs ||= {};
  f.path ||= [];
  setBar(existing ? existing.sku : 'New item', existing ? '#/' : '#/');

  view.innerHTML = `
    <form id="f" autocomplete="off">
      <div class="card">
        <div class="photos" id="photos"></div>
        <button type="button" class="btn ai block" id="analyze">✨ Fill in from photo</button>
        <div id="aistatus" class="small muted"></div>
      </div>

      <div class="section-title">Category</div>
      <div class="card" id="catsec"></div>

      <div class="section-title">Details</div>
      <div class="card">
        <div class="grid2">
          ${field('Brand', input('brand', f.brand, 'autocapitalize="words"'), 'brand')}
          <div class="field"><label for="size">Size</label>${input('size', f.size)}<div id="sizepicks"></div></div>
        </div>
        ${field('Size type', chipRow('sizeType', SIZE_TYPES, f.sizeType, 'sm'))}
        <div class="grid2">
          ${field('Color', input('color', f.color, 'autocapitalize="words"'), 'color')}
          ${field('Secondary color', input('color2', f.color2, 'autocapitalize="words"'), 'color2')}
        </div>
        ${field('Pattern', chipRow('pattern', PATTERNS, f.pattern, 'sm'))}
        ${field('Material', input('material', f.material, 'placeholder="e.g. 100% Cotton"'), 'material')}
        ${field('Condition', chipRow('condition', CONDITIONS, f.condition))}
        ${field('Flaws', input('flaws', f.flaws, 'placeholder="e.g. small stain on cuff"'), 'flaws')}
      </div>

      <div id="attrwrap">
        <div class="section-title">Style details</div>
        <div class="card" id="attrsec"></div>
      </div>

      <div class="section-title">Listing &amp; price</div>
      <div class="card">
        ${field('Title', input('title', f.title, 'maxlength="80" placeholder="Filled in automatically if left blank"'), 'title')}
        <div class="field"><label for="description">Description</label>
          <textarea id="description" name="description" rows="6">${esc(f.description)}</textarea>
          <button type="button" class="linkbtn" id="copydesc">Copy title + description</button></div>
        ${field('Style tags', input('styleTags', (f.styleTags || []).join(', '), 'placeholder="e.g. Vintage, Y2K, Streetwear"'), 'styleTags')}
        <div class="grid2">
          <div class="field"><label for="price">Price</label><div class="money"><input type="text" id="price" name="price" inputmode="decimal" value="${f.price ?? ''}" placeholder="0.00"></div>
            <div id="pricehint" class="small muted"></div></div>
          ${field('Source (optional)', input('source', f.source, 'placeholder="Who it came from"'), 'source')}
        </div>
        ${field('Notes', `<textarea id="notes" name="notes" rows="2">${esc(f.notes)}</textarea>`, 'notes')}
      </div>

      ${existing ? `<button type="button" class="btn danger block" id="delete">Delete item</button>` : ''}
      <div class="savebar"><div class="btns">
        <button class="btn" type="submit">Save</button>
        <button class="btn primary" type="button" id="savelabel">Save &amp; print label</button>
      </div></div>
    </form>`;

  const form = $('#f');

  // --- photos ---
  const drawPhotos = () => {
    releaseUrls();
    $('#photos').innerHTML =
      f.photos.map((p, i) => `<div class="photo"><img src="${objURL(p)}" alt="Photo ${i + 1}"><button type="button" data-rm="${i}" aria-label="Remove photo">×</button></div>`).join('') +
      `<label class="addphoto">📷<br>${f.photos.length ? 'Add more' : 'Take / add photo'}<input type="file" accept="image/*" multiple></label>`;
    $('#analyze').disabled = !f.photos.length;
  };
  $('#photos').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { f.photos.splice(+rm.dataset.rm, 1); drawPhotos(); }
  });
  $('#photos').addEventListener('change', async (e) => {
    for (const file of [...(e.target.files || [])]) {
      try { f.photos.push(await shrink(file)); } catch { toast('Could not read that photo'); }
    }
    drawPhotos();
    if (f.photos.length && s.apiKey && !existing && !f.aiAt) $('#aistatus').textContent = 'Add a photo of the tag too for better results, then tap “Fill in from photo”.';
  });

  // --- category (cascading) ---
  const drawCategory = () => {
    let html = field('Department', chipRow('department', DEPARTMENTS, f.department));
    if (f.department) {
      for (let i = 0; i < 5; i++) {
        const opts = childrenAt(f.path.slice(0, i), f.department);
        if (!opts.length) break;
        html += field(LEVEL_NAMES[i], chipRow(`path:${i}`, opts.map((o) => o.name), f.path[i]));
        if (!f.path[i]) break;
      }
    }
    if (fullPath(f).length) html += `<div class="crumb">${fullPath(f).map(esc).join(' <span>›</span> ')}</div>`;
    $('#catsec').innerHTML = html;
  };

  // --- dynamic style fields ---
  const drawAttrs = () => {
    const keys = attrsFor(f.path);
    $('#attrwrap').hidden = !keys.length;
    $('#attrsec').innerHTML = keys.map((k) => {
      const a = ATTRS[k];
      if (!a) return '';
      return a.options
        ? field(a.label, chipRow(`attr:${k}`, a.options, f.attrs[k], 'sm'))
        : field(a.label, `<input type="text" id="attr-${k}" name="attr:${k}" value="${esc(f.attrs[k])}" placeholder="${esc(a.placeholder || '')}">`, `attr-${k}`);
    }).join('');
  };

  // --- size quick picks depend on department/category ---
  const drawSizes = () => {
    const top = f.path[0];
    let picks = SIZE_PICKS.apparel;
    if (top === 'Shoes') picks = SIZE_PICKS.shoes;
    else if (f.department === 'Baby') picks = SIZE_PICKS.baby;
    else if (f.department === 'Boys' || f.department === 'Girls') picks = SIZE_PICKS.kids;
    else if (['Jeans', 'Pants', 'Shorts'].includes(top)) picks = [...SIZE_PICKS.waist, ...(f.department === 'Women' ? SIZE_PICKS.womenNumeric : [])];
    else if (f.department === 'Women' && ['Dresses', 'Skirts', 'Suits & Formal'].includes(top)) picks = [...SIZE_PICKS.apparel, ...SIZE_PICKS.womenNumeric];
    $('#sizepicks').innerHTML = ['Bags', 'Accessories'].includes(top) ? '' : `<div class="chips sub" data-fill="size">${picks.map((o) => `<button type="button" class="chip" data-v="${o}">${o}</button>`).join('')}</div>`;
  };

  const drawPriceHint = () => {
    const parts = [];
    if (f.priceLow != null && f.priceHigh != null) parts.push(`Typical online resale: ${money(f.priceLow)} – ${money(f.priceHigh)}`);
    if (f.priceNotes) parts.push(esc(f.priceNotes));
    $('#pricehint').innerHTML = parts.join('<br>');
  };

  const redrawAll = () => { drawCategory(); drawAttrs(); drawSizes(); drawPriceHint(); };
  drawPhotos();
  redrawAll();

  // --- chip taps ---
  form.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    const group = c.parentElement;
    const v = c.dataset.v;
    if (group.dataset.fill) { form.elements[group.dataset.fill].value = v; f[group.dataset.fill] = v; return; }
    const name = group.dataset.name;
    const toggled = group.querySelector('.chip.on') === c ? '' : v; // tap again to clear
    if (name === 'department') {
      f.department = toggled;
      f.path = cleanPath(f.path, f.department);
      drawCategory(); drawAttrs(); drawSizes();
    } else if (name.startsWith('path:')) {
      const i = +name.split(':')[1];
      f.path = f.path.slice(0, i);
      if (toggled) f.path.push(toggled);
      const keep = attrsFor(f.path);
      Object.keys(f.attrs).forEach((k) => { if (!keep.includes(k)) delete f.attrs[k]; });
      drawCategory(); drawAttrs(); drawSizes();
    } else if (name.startsWith('attr:')) {
      f.attrs[name.slice(5)] = toggled;
      group.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c && !!toggled));
    } else {
      f[name] = toggled;
      group.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c && !!toggled));
    }
  });

  // --- typing ---
  form.addEventListener('input', (e) => {
    const { name, value } = e.target;
    if (!name || e.target.type === 'file') return;
    if (name.startsWith('attr:')) f.attrs[name.slice(5)] = value;
    else if (name === 'styleTags') f.styleTags = value.split(',').map((t) => t.trim()).filter(Boolean);
    else f[name] = value;
  });

  // --- AI ---
  $('#analyze').addEventListener('click', async () => {
    const cur = settings.get();
    if (!cur.apiKey) {
      if (confirm('AI needs an Anthropic API key. Open Settings to add one?')) location.hash = '#/settings';
      return;
    }
    const btn = $('#analyze');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Looking at your photos…';
    $('#aistatus').textContent = cur.webSearch ? 'Checking comparable listings online too. This can take up to a minute.' : 'This usually takes 10–30 seconds.';
    try {
      const { analyzePhotos } = await import('./ai.js');
      const hints = [f.brand && `brand ${f.brand}`, f.size && `size ${f.size}`, f.notes].filter(Boolean).join('; ');
      const r = await analyzePhotos(f.photos, { apiKey: cur.apiKey, webSearch: cur.webSearch, hints });
      applyAI(f, r);
      for (const k of ['brand', 'size', 'color', 'color2', 'material', 'flaws', 'title', 'description', 'styleTags']) {
        if (form.elements[k]) form.elements[k].value = k === 'styleTags' ? (f.styleTags || []).join(', ') : (f[k] ?? '');
      }
      form.elements.price.value = f.price ?? '';
      for (const k of ['sizeType', 'pattern', 'condition']) {
        form.querySelectorAll(`.chips[data-name="${k}"] .chip`).forEach((x) => x.classList.toggle('on', x.dataset.v === f[k]));
      }
      redrawAll();
      $('#aistatus').innerHTML = `Filled in by AI (${esc(r.confidence)} confidence). Check everything, then save.`;
      toast('Details filled in. Please review.');
    } catch (err) {
      $('#aistatus').innerHTML = `<span class="err">${esc(err.message)}</span>`;
    } finally {
      btn.disabled = !f.photos.length;
      btn.innerHTML = '✨ Fill in from photo';
    }
  });

  // --- save ---
  const save = async () => {
    if (!f.department || !f.path.length) { toast('Pick a department and category'); $('#catsec').scrollIntoView({ behavior: 'smooth' }); return null; }
    f.price = parsePrice(form.elements.price.value);
    for (const k of ['brand', 'size', 'color', 'color2', 'material', 'flaws', 'title', 'description', 'source', 'notes']) f[k] = String(f[k] ?? '').trim();
    if (!f.title) f.title = autoTitle(f);
    f.sku ||= nextSku();
    f.createdAt ||= Date.now();
    f.updatedAt = Date.now();
    await put(f);
    return f;
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await save();
    if (r) { toast(`Saved ${r.sku}`); location.hash = '#/'; }
  });
  $('#savelabel').addEventListener('click', async () => {
    const r = await save();
    if (r) location.hash = `#/label/${r.id}`;
  });
  $('#copydesc').addEventListener('click', async () => {
    const text = [f.title || autoTitle(f), '', f.description || ''].join('\n');
    try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Could not copy'); }
  });
  $('#delete')?.addEventListener('click', async () => {
    if (!confirm(`Delete ${existing.sku}?`)) return;
    await del(existing.id);
    toast('Item deleted');
    location.hash = '#/';
  });
}

// Copy the AI answer into the form state (only non-empty values).
function applyAI(f, r) {
  const set = (k, v) => { if (v !== undefined && v !== null && v !== '') f[k] = v; };
  set('department', r.department);
  const path = cleanPath(r.category_path, f.department);
  if (path.length) f.path = path;
  const allowedKeys = attrsFor(f.path);
  for (const { key, value } of r.attributes || []) {
    if (!allowedKeys.includes(key) || !value) continue;
    const opts = ATTRS[key]?.options;
    const match = opts ? opts.find((o) => o.toLowerCase() === value.toLowerCase()) : value;
    if (match) f.attrs[key] = match;
  }
  set('brand', r.brand); set('size', r.size); set('sizeType', r.size_type);
  set('color', r.color); set('color2', r.secondary_color); set('pattern', r.pattern);
  set('material', r.material); set('condition', r.condition); set('flaws', r.flaws);
  set('title', r.title?.slice(0, 80)); set('description', r.description);
  if (r.style_tags?.length) f.styleTags = r.style_tags.slice(0, 6);
  if (r.price_suggested > 0) f.price = Math.round(r.price_suggested * 100) / 100;
  if (r.price_low >= 0 && r.price_high > 0) { f.priceLow = r.price_low; f.priceHigh = r.price_high; }
  set('priceNotes', r.price_notes);
  f.aiAt = Date.now();
  f.aiModel = r._model;
  f.aiConfidence = r.confidence;
}

async function labelScreen(id) {
  const p = await getOne(id);
  if (!p) return notFound();
  setBar(`Label · ${p.sku}`, `#/item/${id}`);
  const s = settings.get();
  const [w, h] = s.labelSize.split('x').map(Number);
  const meta = [p.size && `Size ${p.size}`, p.color, p.condition].filter(Boolean).join(' · ');
  view.innerHTML = `
    <style id="pagesize">@page { size: ${w}in ${h}in; margin: 0; }</style>
    <div class="noprint card small muted">Label size: <b>${LABEL_SIZES[s.labelSize]}</b> (change in Settings). Tap Print, then choose your label printer.
      Scan the QR code with a phone camera to see the item details.</div>
    <div class="labelwrap">
      <div class="tag ${h >= 2 ? 'tall' : ''}" style="width:${w}in;height:${h}in">
        <div class="l-text">
          <div class="l-title">${esc(p.title || autoTitle(p))}</div>
          <div class="l-meta">${esc(meta)}</div>
          <div class="l-price">${money(p.price) || ''}</div>
          <div class="l-sku">${esc(p.sku)}</div>
        </div>
        <div class="l-qr">${qrSvg(qrText(p))}</div>
      </div>
    </div>
    <div class="noprint btns" style="margin-top:16px">
      <button class="btn primary" id="print">Print label</button>
      <a class="btn" href="#/new">+ Next item</a>
    </div>
    <details class="noprint card small" style="margin-top:16px"><summary>What’s inside the QR code</summary><pre class="qrtext">${esc(qrText(p))}</pre></details>`;
  $('#print').onclick = () => window.print();
}

async function settingsScreen() {
  setBar('Settings', '#/');
  const s = settings.get();
  let usage = '';
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.usage != null) usage = `${(est.usage / 1048576).toFixed(1)} MB used on this device. `;
  } catch {}
  view.innerHTML = `
    <form id="f" autocomplete="off">
      <div class="section-title">AI (photo → details & price)</div>
      <div class="card">
        <div class="field"><label for="apiKey">Anthropic API key</label>
          <div class="keyrow"><input type="password" id="apiKey" name="apiKey" value="${esc(s.apiKey)}" placeholder="sk-ant-…" autocapitalize="off" spellcheck="false">
          <button type="button" class="btn" id="showkey">Show</button></div></div>
        <p class="small muted">Get a key at <b>console.anthropic.com</b> → API Keys. It's saved only on this device. Anyone using this device can use it, so don't share the device with people you don't trust.
          Each photo analysis costs about 5–10¢ on your Anthropic bill (a few cents more with online price checks).</p>
        <label class="toggle"><input type="checkbox" name="webSearch" ${s.webSearch ? 'checked' : ''}> Check comparable listings online for pricing (more accurate, slower)</label>
      </div>

      <div class="section-title">Labels</div>
      <div class="card">
        ${field('Label size', `<div class="chips" data-name="labelSize">${Object.entries(LABEL_SIZES).map(([k, label]) => `<button type="button" class="chip${k === s.labelSize ? ' on' : ''}" data-v="${k}">${label}</button>`).join('')}</div>`)}
        ${field('QR code contains', `<div class="chips" data-name="qrMode"><button type="button" class="chip${s.qrMode === 'full' ? ' on' : ''}" data-v="full">All details</button><button type="button" class="chip${s.qrMode === 'compact' ? ' on' : ''}" data-v="compact">SKU, price & title only</button></div>`)}
        <p class="small muted" style="margin-top:0">Use “SKU, price & title only” if your labels are small and the code is hard to scan.</p>
        <div class="grid2">
          ${field('SKU prefix', `<input type="text" id="prefix" name="prefix" value="${esc(s.prefix)}" autocapitalize="characters">`, 'prefix')}
          ${field('Next SKU number', `<input type="number" id="next" name="next" inputmode="numeric" min="1" value="${s.next}">`, 'next')}
        </div>
        <p class="small muted" style="margin-top:0">Next SKU: <b id="preview"></b>. Using more than one device? Give each its own prefix so SKUs never repeat.</p>
      </div>
      <button class="btn primary block" type="submit">Save settings</button>
    </form>

    <div class="section-title">Data</div>
    <div class="btns">
      <button class="btn" id="csv">Export spreadsheet (CSV)</button>
      <button class="btn" id="backup">Back up (with photos)</button>
      <label class="btn">Restore backup<input type="file" id="restore" accept="application/json,.json" hidden></label>
    </div>
    <p class="muted small">${usage}Items are stored only on this device. Back up regularly, and add the app to your Home Screen so iOS keeps its data.</p>
    <div class="section-title">Danger zone</div>
    <button class="btn danger block" id="wipe">Erase all items on this device</button>`;

  const form = $('#f');
  const picks = { labelSize: s.labelSize, qrMode: s.qrMode };
  form.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    const g = c.parentElement;
    picks[g.dataset.name] = c.dataset.v;
    g.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c));
  });
  const pv = () => { $('#preview').textContent = `${(form.elements.prefix.value.trim() || 'UC').toUpperCase()}-${String(Math.max(1, parseInt(form.elements.next.value, 10) || 1)).padStart(5, '0')}`; };
  pv();
  form.addEventListener('input', pv);
  $('#showkey').onclick = () => {
    const k = form.elements.apiKey;
    k.type = k.type === 'password' ? 'text' : 'password';
    $('#showkey').textContent = k.type === 'password' ? 'Show' : 'Hide';
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    settings.set({
      ...settings.get(),
      apiKey: form.elements.apiKey.value.trim(),
      webSearch: form.elements.webSearch.checked,
      prefix: form.elements.prefix.value.trim().toUpperCase() || 'UC',
      next: Math.max(1, parseInt(form.elements.next.value, 10) || 1),
      ...picks,
    });
    toast('Settings saved');
    location.hash = '#/';
  });

  $('#csv').onclick = async () => saveFile(`clothing-items-${stamp()}.csv`, new Blob([toCSV(await getAll())], { type: 'text/csv' }));
  $('#backup').onclick = async () => {
    toast('Preparing backup…');
    const items = await getAll();
    for (const p of items) p.photos = await Promise.all((p.photos || []).map(blobToDataURL));
    const { apiKey, ...safeSettings } = settings.get(); // never put the API key in a backup file
    const json = JSON.stringify({ app: 'clothing-intake', version: 2, exportedAt: new Date().toISOString(), settings: safeSettings, items });
    saveFile(`clothing-backup-${stamp()}.json`, new Blob([json], { type: 'application/json' }));
  };
  $('#restore').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'clothing-intake' || !Array.isArray(data.items)) throw new Error('This is not a Clothing Intake backup (version 2).');
      if (!confirm(`Restore ${data.items.length} item(s)? Items with the same ID will be replaced.`)) return;
      for (const p of data.items) { p.photos = await Promise.all((p.photos || []).map(dataURLToBlob)); await put(p); }
      const cur = settings.get();
      if ((data.settings?.next || 0) > cur.next) settings.set({ ...cur, next: data.settings.next });
      toast('Backup restored');
      location.hash = '#/';
    } catch (err) {
      alert('Restore failed: ' + err.message);
    }
  };
  $('#wipe').onclick = async () => {
    if (!confirm('Erase ALL items and photos on this device?')) return;
    if (prompt('Type ERASE to confirm') !== 'ERASE') return;
    await clearAll();
    toast('All items erased');
    location.hash = '#/';
  };
}

function notFound() {
  setBar('Not found', '#/');
  view.innerHTML = `<div class="empty">That item doesn't exist anymore. <a href="#/">Go home</a></div>`;
}

// ---------- Router ----------
const routes = [
  [/^#?\/?$/, () => home()],
  [/^#\/new$/, () => itemScreen()],
  [/^#\/item\/([^/]+)$/, (id) => itemScreen(id)],
  [/^#\/label\/([^/]+)$/, (id) => labelScreen(id)],
  [/^#\/settings$/, () => settingsScreen()],
];
async function route() {
  releaseUrls();
  const h = location.hash || '#/';
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) {
      try { await fn(...m.slice(1)); }
      catch (err) { console.error(err); view.innerHTML = `<div class="empty">Something went wrong: ${esc(err.message)}</div>`; }
      return;
    }
  }
  notFound();
}
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); route(); });
route();

navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
