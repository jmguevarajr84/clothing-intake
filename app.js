// Clothing Intake: photo -> AI details & price -> QR price label.
// Offline-first; all records live on the device in IndexedDB.
import {
  DEPARTMENTS, ATTRS, PATTERNS, CONDITIONS, SIZE_PICKS, childrenAt, attrsFor, cleanPath, detailFields,
} from './taxonomy.js';
import qrcode from './vendor/qrcode.mjs';
import { suggestBrands, isKnownBrand, addCustomBrand, getCustomBrands, setCustomBrands } from './brands.js';
import {
  getRules, saveRules, resetRules, rulePrice, compPrice, searchQuery, marketLinks, barcodeLinks, TOP_CATEGORIES, DEFAULT_RULES,
} from './pricing.js';

// ---------- Barcode / QR reading (loaded on first use) ----------
let zxingReady;
function loadDecoder() {
  return (zxingReady ??= new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = 'vendor/zxing-reader.js';
    sc.onload = () => {
      window.ZXingWASM.prepareZXingModule({
        overrides: {
          locateFile: (path, prefix) => (path.endsWith('.wasm') ? new URL('vendor/zxing_reader.wasm', location.href).href : prefix + path),
        },
      });
      res(window.ZXingWASM);
    };
    sc.onerror = () => { zxingReady = null; rej(new Error('Could not load the barcode reader')); };
    document.head.append(sc);
  }));
}
async function readCode(file) {
  const Z = await loadDecoder();
  const results = await Z.readBarcodes(file, { tryHarder: true, tryRotate: true, maxNumberOfSymbols: 1 });
  return results.find((r) => r.isValid)?.text || null;
}
const linkButtons = (links) => links.map((l) => `<a class="btn sm" href="${l.url}" target="_blank" rel="noopener">${esc(l.name)} ↗</a>`).join('');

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
    'Pattern', 'Material', 'Condition', 'Details', 'Style tags', 'Flaws', 'Price', 'Price low', 'Price high', 'Description', 'Source', 'Notes', 'Photos', 'Created', 'Barcode', 'Price based on', 'Sold prices found', 'Sold count', 'For sale count'];
  const rows = items.sort((a, b) => a.createdAt - b.createdAt).map((p) => [
    p.sku, p.title, p.department, p.path?.[0], p.path?.[1], p.path?.slice(2).join(' > '), pathText(p), p.brand, p.size, p.sizeType, p.color, p.color2,
    p.pattern, p.material, p.condition, attrText(p), (p.styleTags || []).join(', '), p.flaws, p.price ?? '', p.priceLow ?? '', p.priceHigh ?? '',
    p.description, p.source, p.notes, (p.photos || []).length, new Date(p.createdAt).toLocaleString(), p.upc ? `="${p.upc}"` : '',
    { comps: 'Sold listings', rule: 'Price rules', ai: 'AI', manual: 'Entered by hand' }[p.priceSource] || '', p.comps, p.soldCount, p.activeCount,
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

  view.innerHTML = `
    <div class="stats">
      <div class="stat"><b>${items.filter((p) => new Date(p.createdAt).toDateString() === today).length}</b><span>Added today</span></div>
      <div class="stat"><b>${items.length}</b><span>Items</span></div>
      <div class="stat"><b>${money(total) || '$0.00'}</b><span>Total value</span></div>
    </div>
    <div class="searchrow">
      <input type="search" id="q" placeholder="Search title, SKU, brand, size, color…" autocomplete="off">
      <label class="btn" title="Scan a price label">▥ Scan<input type="file" id="scanlabel" accept="image/*" capture="environment" hidden></label>
    </div>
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

  // Scan one of our labels (QR) or a tag barcode to find an item.
  $('#scanlabel').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    toast('Reading code…');
    let text = null;
    try { text = await readCode(file); } catch (err) { console.error(err); }
    if (!text) { toast("Couldn't read a code. Try a closer, sharper photo.", 3000); return; }
    const sku = text.match(/SKU:\s*(\S+)/)?.[1];
    const hit = items.find((p) => (sku && p.sku === sku) || p.upc === text.trim());
    if (hit) { location.hash = `#/item/${hit.id}`; return; }
    $('#q').value = sku || text.trim();
    draw($('#q').value);
    toast('No saved item with that code', 2500);
  });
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
  if (f.price != null && !f.priceSource) f.priceSource = 'manual'; // keep prices saved before price rules existed
  setBar(existing ? existing.sku : 'New item', existing ? '#/' : '#/');

  view.innerHTML = `
    <form id="f" autocomplete="off">
      <div class="card">
        <div class="photos" id="photos"></div>
        <div class="btns tools">
          <button type="button" class="btn" id="lens">🔍 Google Lens</button>
          <label class="btn">▥ Scan tag barcode<input type="file" id="scanupc" accept="image/*" capture="environment" hidden></label>
        </div>
        <p class="small muted" style="margin:8px 0 0">Google Lens opens in the free Google app. Point it at the item or its tag to find the brand and similar items.
          <button type="button" class="linkbtn" id="sharephoto">Or send this photo</button></p>
        <div id="upcbox"></div>
        ${s.apiKey
    ? `<button type="button" class="btn ai block" id="analyze">✨ Fill in with AI</button>`
    : `<p class="small muted" style="margin:12px 0 0">Optional: add an AI key in <a href="#/settings">Settings</a> to fill everything in from the photo automatically.</p>`}
        <div id="aistatus" class="small muted"></div>
      </div>

      <div class="section-title">Brand</div>
      <div class="card">
        <div class="ac">
          <input type="text" id="brand" name="brand" value="${esc(f.brand)}" placeholder="Start typing, e.g. Nike" aria-label="Brand"
            autocapitalize="words" autocomplete="off" autocorrect="off" spellcheck="false"
            role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="brandlist">
          <div class="ac-list" id="brandlist" role="listbox" hidden></div>
        </div>
      </div>

      <div class="section-title">Category</div>
      <div class="card" id="catsec"></div>

      <div id="catprompt" class="card catprompt">👆 Pick the department and category first. The questions below change to fit the item.</div>
      <div id="aftercat">
      <div class="section-title">Details</div>
      <div class="card">
        <div class="field" data-f="size"><label for="size" id="sizelabel">Size</label>${input('size', f.size)}<div id="sizepicks"></div></div>
        <div class="field" data-f="sizeType"><span class="label">Size type</span><div id="sizetypes"></div></div>
        <div class="grid2">
          ${field('Color', input('color', f.color, 'autocapitalize="words"'), 'color')}
          ${field('Secondary color', input('color2', f.color2, 'autocapitalize="words"'), 'color2')}
        </div>
        <div data-f="pattern">${field('Pattern', chipRow('pattern', PATTERNS, f.pattern, 'sm'))}</div>
        <div data-f="material">${field('Material', input('material', f.material, 'placeholder="e.g. 100% Cotton"'), 'material')}</div>
        ${field('Condition', chipRow('condition', CONDITIONS, f.condition))}
        ${field('Flaws', input('flaws', f.flaws, 'placeholder="e.g. small stain on cuff"'), 'flaws')}
      </div>

      <div id="attrwrap">
        <div class="section-title">Style details</div>
        <div class="card" id="attrsec"></div>
      </div>

      <div class="section-title">Price</div>
      <div class="card">
        <div class="field"><label for="mq"><span class="stepnum">1</span> Look up what it sold for</label>
          <input type="search" id="mq" placeholder="Pick a category and brand first">
          <div class="btns market" id="market"></div>
          <p class="small muted" style="margin:8px 0 0">eBay sold shows the last 90 days. Note the prices of items most like yours, plus how many results each eBay search shows.</p></div>
        <div class="field"><label for="comps"><span class="stepnum">2</span> Enter the sold prices you found</label>
          <input type="text" id="comps" name="comps" inputmode="decimal" value="${esc(f.comps)}" placeholder="e.g. 18 22 15 25 20 19">
          <div class="grid2 counts">
            <div><label for="soldCount" class="small muted">How many sold (eBay sold results)</label>
              <input type="number" id="soldCount" name="soldCount" inputmode="numeric" min="0" value="${esc(f.soldCount)}" placeholder="e.g. 120"></div>
            <div><label for="activeCount" class="small muted">How many for sale now (eBay results)</label>
              <input type="number" id="activeCount" name="activeCount" inputmode="numeric" min="0" value="${esc(f.activeCount)}" placeholder="e.g. 300"></div>
          </div></div>
        <div id="recbox"></div>
        <div class="field"><label for="price"><span class="stepnum">3</span> Price</label>
          <div class="money"><input type="text" id="price" name="price" inputmode="decimal" value="${f.price ?? ''}" placeholder="0.00"></div>
          <div id="rulehint" class="small muted"></div>
          <div id="pricehint" class="small muted"></div></div>
      </div>

      <div class="section-title">Listing</div>
      <div class="card">
        ${field('Title', input('title', f.title, 'maxlength="80" placeholder="Filled in automatically if left blank"'), 'title')}
        <div class="field"><label for="description">Description</label>
          <textarea id="description" name="description" rows="6">${esc(f.description)}</textarea>
          <button type="button" class="linkbtn" id="copydesc">Copy title + description</button></div>
        ${field('Style tags', input('styleTags', (f.styleTags || []).join(', '), 'placeholder="e.g. Vintage, Y2K, Streetwear"'), 'styleTags')}
        ${field('Source (optional)', input('source', f.source, 'placeholder="Who it came from"'), 'source')}
        ${field('Notes', `<textarea id="notes" name="notes" rows="2">${esc(f.notes)}</textarea>`, 'notes')}
      </div>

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
    if ($('#analyze')) $('#analyze').disabled = !f.photos.length;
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
  // --- show only the detail fields that fit this department + category ---
  const drawFields = () => {
    const top = f.path[0];
    const ready = !!(f.department && top);
    $('#catprompt').hidden = ready;
    $('#aftercat').hidden = !ready;
    const { hidden, sizeTypes, sizeLabel } = detailFields(f.department, top);
    form.querySelectorAll('[data-f]').forEach((el) => { el.hidden = hidden.has(el.dataset.f); });
    $('#sizelabel').textContent = sizeLabel;
    if (f.sizeType && !sizeTypes.includes(f.sizeType)) f.sizeType = sizeTypes.includes('Regular') ? 'Regular' : '';
    $('#sizetypes').innerHTML = sizeTypes.length ? chipRow('sizeType', sizeTypes, f.sizeType, 'sm') : '';
  };

  const drawSizes = () => {
    drawFields();
    const top = f.path[0];
    let picks = SIZE_PICKS.apparel;
    if (top === 'Shoes') {
      picks = { Men: SIZE_PICKS.shoesMen, Women: SIZE_PICKS.shoesWomen, Boys: SIZE_PICKS.shoesKids, Girls: SIZE_PICKS.shoesKids }[f.department] || SIZE_PICKS.shoes;
    }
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

  // --- price: sold comps (best) > price rules (fallback); a price you type always wins ---
  const setPrice = (v, source) => { f.price = v; f.priceSource = source; form.elements.price.value = v.toFixed(2); };
  const drawRule = () => {
    const rec = compPrice(f);
    const rp = rulePrice(f);
    if (rec && f.priceSource !== 'manual') setPrice(rec.price, 'comps');
    else if (!rec && rp && (!f.priceSource || f.priceSource === 'rule' || f.priceSource === 'comps')) setPrice(rp.price, 'rule');

    // Recommendation card
    if (rec) {
      const str = rec.str == null ? '' : rec.str === Infinity ? ' · nothing else listed' : ` · sell-through ${Math.round(rec.str * 100)}%`;
      $('#recbox').innerHTML = `
        <div class="rec">
          <div class="rec-top"><span>Recommended price</span><b>${money(rec.price)}</b></div>
          <div class="rec-line"><span class="badge ${rec.demand.pct >= 0.55 ? 'ok' : rec.demand.pct >= 0.42 ? 'warn' : 'bad'}">${esc(rec.demand.name)}</span>${str}</div>
          <div class="rec-line">${esc(rec.demand.note)}</div>
          <div class="rec-line muted">Sold ${money(rec.low)} – ${money(rec.high)}, middle ${money(rec.middle)} · ${rec.count} sold price${rec.count === 1 ? '' : 's'}${rec.trimmed ? ` (${rec.trimmed} outliers ignored)` : ''} · ${rec.confidence} confidence${rec.count < 5 ? ': add 5+ prices for a better estimate' : ''}</div>
          ${rec.condMult !== 1 ? `<div class="rec-line muted">Adjusted ${rec.condMult > 1 ? '+' : ''}${Math.round((rec.condMult - 1) * 100)}% for ${esc(f.condition)} condition.</div>` : ''}
          <div class="rec-line muted">Selling online where buyers make offers? List at about ${money(rec.offerPrice)} so you land near ${money(rec.price)}.</div>
          ${f.priceSource === 'manual' ? `<button type="button" class="linkbtn" id="userec">Use ${money(rec.price)}</button>` : ''}
        </div>`;
      $('#userec')?.addEventListener('click', () => { setPrice(rec.price, 'comps'); drawRule(); });
    } else {
      $('#recbox').innerHTML = '';
    }

    // Small explanation under the price box
    let hint = '';
    if (f.priceSource === 'comps') hint = 'Using the recommended price from sold listings.';
    else if (rp) {
      hint = `Price rules: <b>${money(rp.price)}</b> <span class="steps">(${esc(rp.steps.join(' · '))})</span>`;
      if (f.priceSource === 'rule') hint += ' · Enter sold prices above for a market-based price.';
      else if (!rec) hint += ` <button type="button" class="linkbtn" id="userule">Use ${money(rp.price)}</button>`;
    }
    $('#rulehint').innerHTML = hint;
    $('#userule')?.addEventListener('click', () => { setPrice(rp.price, 'rule'); drawRule(); });
  };

  // --- links to sold listings ---
  let mqEdited = false;
  const drawMarket = () => {
    const mq = $('#mq');
    if (!mqEdited) mq.value = searchQuery(f);
    const q = mq.value.trim();
    $('#market').innerHTML = q ? linkButtons(marketLinks(q, f)) : '';
  };
  $('#mq').addEventListener('input', () => { mqEdited = true; drawMarket(); });

  const drawUpc = () => {
    $('#upcbox').innerHTML = f.upc
      ? `<div class="upc"><div>Barcode <b>${esc(f.upc)}</b> <button type="button" class="linkbtn" id="clearupc">Remove</button></div>
         <div class="btns market">${linkButtons(barcodeLinks(f.upc))}</div></div>`
      : '';
    $('#clearupc')?.addEventListener('click', () => { f.upc = ''; drawUpc(); });
  };

  const refreshDerived = () => { drawRule(); drawMarket(); };
  const redrawAll = () => { drawCategory(); drawAttrs(); drawSizes(); drawPriceHint(); drawUpc(); refreshDerived(); };
  drawPhotos();
  redrawAll();

  // --- Brand suggestions while typing ---
  {
    const box = $('#brand');
    const list = $('#brandlist');
    const close = () => { list.hidden = true; box.setAttribute('aria-expanded', 'false'); };
    const pick = (name) => {
      box.value = name;
      f.brand = name;
      close();
      refreshDerived();
    };
    const highlight = (name, typed) => {
      const i = name.toLowerCase().indexOf(typed.toLowerCase());
      return i < 0 ? esc(name) : `${esc(name.slice(0, i))}<b>${esc(name.slice(i, i + typed.length))}</b>${esc(name.slice(i + typed.length))}`;
    };
    const open = () => {
      const typed = box.value.trim();
      if (!typed) { close(); return; }
      const hits = suggestBrands(typed);
      const exact = isKnownBrand(typed);
      list.innerHTML = hits.map((b) => `<button type="button" class="ac-item" role="option" data-brand="${esc(b)}">${highlight(b, typed)}</button>`).join('')
        + (exact || (hits.length && typed.length < 3) ? '' : `<button type="button" class="ac-item ac-add" data-add="1">+ Add “${esc(typed)}” as a new brand</button>`);
      list.hidden = !list.innerHTML;
      box.setAttribute('aria-expanded', String(!list.hidden));
    };
    box.addEventListener('input', open);
    box.addEventListener('focus', open);
    box.addEventListener('blur', () => setTimeout(close, 200));
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
      if (e.key === 'Enter' && !list.hidden) {
        e.preventDefault();
        list.querySelector('.ac-item')?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      }
    });
    // pointerdown fires before the box loses focus, so the tap always registers
    list.addEventListener('pointerdown', (e) => {
      const item = e.target.closest('.ac-item');
      if (!item) return;
      e.preventDefault();
      if (item.dataset.add) {
        const added = addCustomBrand(box.value);
        if (added) { pick(added); toast(`Added “${added}” to your brands`); }
      } else {
        pick(item.dataset.brand);
      }
    });
  }

  // --- Google Lens: open the Google app's Lens camera; fall back to Lens on the web ---
  $('#lens').addEventListener('click', () => {
    const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document;
    if (!isApple) { window.open('https://lens.google.com/', '_blank', 'noopener'); return; }
    let left = false;
    const onHide = () => { left = true; };
    document.addEventListener('visibilitychange', onHide, { once: true });
    location.href = 'googleapp://lens';
    setTimeout(() => {
      document.removeEventListener('visibilitychange', onHide);
      if (!left && !document.hidden) {
        toast('Google app not found. Opening Lens in Safari.', 2500);
        window.open('https://lens.google.com/', '_blank', 'noopener');
      }
    }, 1500);
  });
  // Share the photo (e.g. to the Google app, or "Save Image" to Photos so Lens can pick it).
  $('#sharephoto').addEventListener('click', async () => {
    if (!f.photos.length) { toast('Add a photo first'); return; }
    const file = new File([f.photos[0]], 'item.jpg', { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch {}
    } else {
      toast('Sharing photos is not supported in this browser');
    }
  });

  // --- scan the barcode on a store tag ---
  $('#scanupc').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    toast('Reading barcode…');
    let code = null;
    try { code = await readCode(file); } catch (err) { console.error(err); }
    if (!code) code = prompt("Couldn't read a barcode from that photo. Type the numbers under the barcode instead (or tap Cancel):")?.replace(/\D/g, '') || null;
    if (!code) return;
    f.upc = code;
    drawUpc();
    toast(`Barcode ${code}`);
  });

  // --- chip taps ---
  form.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    const group = c.parentElement;
    const v = c.dataset.v;
    if (group.dataset.fill) { form.elements[group.dataset.fill].value = v; f[group.dataset.fill] = v; refreshDerived(); return; }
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
    refreshDerived();
  });

  // --- typing ---
  form.addEventListener('input', (e) => {
    const { name, value } = e.target;
    if (!name || e.target.type === 'file') return;
    if (name.startsWith('attr:')) f.attrs[name.slice(5)] = value;
    else if (name === 'styleTags') f.styleTags = value.split(',').map((t) => t.trim()).filter(Boolean);
    else if (name === 'price') { f.priceSource = value.trim() ? 'manual' : ''; drawRule(); return; }
    else f[name] = value;
    if (name === 'brand' || name === 'size') refreshDerived();
    else if (['comps', 'soldCount', 'activeCount'].includes(name)) drawRule();
  });

  // --- AI (optional) ---
  $('#analyze')?.addEventListener('click', async () => {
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
      btn.innerHTML = '✨ Fill in with AI';
    }
  });

  // --- save ---
  const save = async () => {
    if (!f.department || !f.path.length) { toast('Pick a department and category'); $('#catsec').scrollIntoView({ behavior: 'smooth' }); return null; }
    f.price = parsePrice(form.elements.price.value);
    for (const k of ['brand', 'size', 'color', 'color2', 'material', 'flaws', 'title', 'description', 'source', 'notes']) f[k] = String(f[k] ?? '').trim();
    if (!f.title) f.title = autoTitle(f);
    detailFields(f.department, f.path[0]).hidden.forEach((k) => { f[k] = ''; }); // drop fields that don't apply (e.g. size type on boots)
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
  if (r.price_suggested > 0) { f.price = Math.round(r.price_suggested * 100) / 100; f.priceSource = 'ai'; }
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
      <div class="section-title">Pricing</div>
      <div class="card">
        <p class="small muted" style="margin-top:0">Price rules fill in a starting price automatically from the category, brand and condition. No AI needed.</p>
        <a class="btn block" href="#/rules">Edit price rules</a>
      </div>

      <div class="section-title">AI (optional: photo → details & price)</div>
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
    const json = JSON.stringify({ app: 'clothing-intake', version: 2, exportedAt: new Date().toISOString(), settings: safeSettings, priceRules: getRules(), customBrands: getCustomBrands(), items });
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
      if (data.priceRules) saveRules(data.priceRules);
      if (Array.isArray(data.customBrands)) setCustomBrands([...new Set([...getCustomBrands(), ...data.customBrands])]);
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

function rulesScreen() {
  setBar('Price rules', '#/settings');
  const r = getRules();
  const numIn = (name, v, step = '1') => `<input type="number" name="${name}" value="${v}" step="${step}" min="0" inputmode="decimal">`;
  view.innerHTML = `
    <form id="f" autocomplete="off">
      <p class="small muted">Price = <b>category starting price</b> × <b>brand tier</b> × <b>condition</b> (× kids factor), then rounded.
        Example: Shirts $10 × Mid brand 1.5 × Good 0.8 = <b>$12</b>.</p>

      <div class="section-title">Starting price by category</div>
      <div class="card rulegrid">
        ${TOP_CATEGORIES.map((c) => `<label>${esc(c)}<div class="money">${numIn(`base:${c}`, r.base[c] ?? 0, '0.5')}</div></label>`).join('')}
      </div>

      <div class="section-title">Brand tiers</div>
      ${r.tiers.map((t, i) => `
        <div class="card">
          <div class="grid2">
            ${field('Tier name', `<input type="text" name="tname:${i}" value="${esc(t.name)}">`)}
            ${field('Multiply price by', numIn(`tmult:${i}`, t.mult, '0.05'))}
          </div>
          ${field('Brands (separate with commas)', `<textarea name="tbrands:${i}" rows="3">${esc(t.brands)}</textarea>`)}
        </div>`).join('')}
      <p class="small muted">Brands not in any list use the starting price as is. The first matching tier wins.</p>

      <div class="section-title">Condition</div>
      <div class="card rulegrid">
        ${Object.keys(DEFAULT_RULES.condition).map((c) => `<label>${esc(c)} ×${numIn(`cond:${c}`, r.condition[c], '0.05')}</label>`).join('')}
        <label>Kids &amp; baby ×${numIn('kids', r.kids, '0.05')}</label>
      </div>

      <div class="section-title">Rounding</div>
      <div class="card">
        <div class="chips" data-name="rounding">
          ${[['whole', 'Whole dollars ($12)'], ['99', 'Ends in .99 ($11.99)'], ['half', 'Nearest 50¢ ($12.50)']]
    .map(([k, l]) => `<button type="button" class="chip${r.rounding === k ? ' on' : ''}" data-v="${k}">${l}</button>`).join('')}
        </div>
      </div>

      <div class="btns" style="margin-top:16px"><button type="button" class="btn" id="reset">Reset to defaults</button></div>
      <div class="savebar"><div class="btns"><button class="btn primary" type="submit">Save price rules</button></div></div>
    </form>`;

  const form = $('#f');
  let rounding = r.rounding;
  form.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    rounding = c.dataset.v;
    c.parentElement.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c));
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const num = (v, fallback) => { const n = parseFloat(v); return isNaN(n) ? fallback : n; };
    const next = { base: {}, tiers: [], condition: {}, kids: num(d.kids, 1), rounding };
    TOP_CATEGORIES.forEach((c) => { next.base[c] = num(d[`base:${c}`], 0); });
    Object.keys(DEFAULT_RULES.condition).forEach((c) => { next.condition[c] = num(d[`cond:${c}`], 1); });
    r.tiers.forEach((t, i) => next.tiers.push({ name: d[`tname:${i}`].trim() || t.name, mult: num(d[`tmult:${i}`], 1), brands: d[`tbrands:${i}`] }));
    saveRules(next);
    toast('Price rules saved');
    location.hash = '#/settings';
  });
  $('#reset').onclick = () => {
    if (!confirm('Reset all price rules to the defaults?')) return;
    resetRules();
    toast('Price rules reset');
    rulesScreen();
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
  [/^#\/rules$/, () => rulesScreen()],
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
