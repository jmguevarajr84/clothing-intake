// Clothing Intake — offline-first PWA. All data lives on the device in IndexedDB.

// ---------- Vocabulary (edit these lists to fit your shop) ----------
const INTAKE_TYPES = ['Donation', 'Consignment', 'Purchase'];
const DEPTS = ['Women', 'Men', 'Kids', 'Unisex'];
const CATEGORIES = ['Tops', 'Bottoms', 'Dresses', 'Sweaters', 'Outerwear', 'Activewear', 'Suits', 'Shoes', 'Bags', 'Accessories', 'Other'];
const CONDITIONS = ['New w/ tags', 'Like new', 'Good', 'Fair', 'Poor'];
const DECISIONS = ['Accept', 'Reject', 'Return to owner'];
const SIZES = {
  apparel: ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', 'One size'],
  shoes: ['5', '6', '7', '8', '9', '10', '11', '12', '13'],
  kids: ['0-3M', '6M', '12M', '2T', '3T', '4T', '5', '6', '8', '10', '12', '14'],
};

// ---------- Tiny helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const money = (n) => (n == null || n === '' || isNaN(n) ? '' : '$' + Number(n).toFixed(2));
const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const parsePrice = (v) => { const n = parseFloat(String(v).replace(/[^0-9.]/g, '')); return isNaN(n) ? null : Math.round(n * 100) / 100; };

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

// Object URLs for photo previews; released whenever the screen changes.
let objUrls = [];
const objURL = (blob) => { const u = URL.createObjectURL(blob); objUrls.push(u); return u; };
const releaseUrls = () => { objUrls.forEach(URL.revokeObjectURL); objUrls = []; };

// ---------- Settings ----------
const settings = {
  get() { return { prefix: 'UC', next: 1, ...JSON.parse(localStorage.getItem('settings') || '{}') }; },
  set(s) { localStorage.setItem('settings', JSON.stringify(s)); },
};
function nextSku() {
  const s = settings.get();
  const sku = `${s.prefix}-${String(s.next).padStart(5, '0')}`;
  settings.set({ ...s, next: s.next + 1 });
  return sku;
}

// ---------- IndexedDB ----------
let dbPromise;
function db() {
  return (dbPromise ??= new Promise((res, rej) => {
    const r = indexedDB.open('clothing-intake', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('intakes', { keyPath: 'id' });
      d.createObjectStore('items', { keyPath: 'id' }).createIndex('intakeId', 'intakeId');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    let out;
    const req = fn(t.objectStore(store));
    if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const getAll = (store) => tx(store, 'readonly', (s) => s.getAll());
const getOne = (store, id) => tx(store, 'readonly', (s) => s.get(id));
const put = (store, v) => tx(store, 'readwrite', (s) => s.put(v));
const del = (store, id) => tx(store, 'readwrite', (s) => s.delete(id));
const itemsFor = (intakeId) => tx('items', 'readonly', (s) => s.index('intakeId').getAll(intakeId));
async function deleteIntake(id) {
  for (const it of await itemsFor(id)) await del('items', it.id);
  await del('intakes', id);
}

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
// Downscale camera photos so storage stays small (a 12MP photo becomes ~200KB).
async function shrink(file, max = 1280) {
  const img = await loadImage(file);
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
}
const blobToDataURL = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
const dataURLToBlob = (u) => fetch(u).then((r) => r.blob());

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
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function toCSV(intakes, items) {
  const byId = Object.fromEntries(intakes.map((i) => [i.id, i]));
  const head = ['SKU', 'Intake date', 'Source', 'Intake type', 'Department', 'Category', 'Brand', 'Size', 'Color', 'Material', 'Condition', 'Decision', 'Qty', 'Price', 'Notes', 'Photos', 'Logged at'];
  const rows = items
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((it) => {
      const ik = byId[it.intakeId] || {};
      return [it.sku, ik.createdAt ? fmtDate(ik.createdAt) : '', ik.name, ik.type, it.department, it.category, it.brand, it.size, it.color, it.material,
        it.condition, it.decision, it.qty, it.price ?? '', it.notes, (it.photos || []).length, new Date(it.createdAt).toLocaleString()];
    });
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}
const stamp = () => new Date().toISOString().slice(0, 10);

// ---------- UI building blocks ----------
function setBar(title, backHref) {
  $('#title').textContent = title;
  document.title = title;
  const back = $('#back');
  back.hidden = !backHref;
  if (backHref) back.href = backHref;
  $('#gear').hidden = !!backHref;
}
// A row of tap-to-select chips. Tap the selected chip again to clear it.
const chips = (name, options, value) =>
  `<div class="chips" data-name="${name}">${options.map((o) => `<button type="button" class="chip${o === value ? ' on' : ''}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
// Chips that fill a text input (for quick picks with free-text fallback).
const fillChips = (target, options) =>
  `<div class="chips sub" data-fill="${target}">${options.map((o) => `<button type="button" class="chip" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;

document.addEventListener('click', (e) => {
  const c = e.target.closest('.chip');
  if (!c) return;
  const group = c.parentElement;
  if (group.dataset.fill) {
    const input = group.closest('form').elements[group.dataset.fill];
    input.value = c.dataset.v;
    return;
  }
  const was = c.classList.contains('on');
  group.querySelectorAll('.chip').forEach((x) => x.classList.remove('on'));
  if (!was) c.classList.add('on');
  group.dispatchEvent(new Event('chipchange', { bubbles: true }));
});

function readForm(form) {
  const d = Object.fromEntries(new FormData(form));
  form.querySelectorAll('.chips[data-name]').forEach((g) => { d[g.dataset.name] = g.querySelector('.chip.on')?.dataset.v || ''; });
  return d;
}

const decisionBadge = (d) => `<span class="badge ${d === 'Reject' ? 'bad' : d === 'Accept' ? 'ok' : 'warn'}">${esc(d)}</span>`;
const statusBadge = (s) => `<span class="badge ${s === 'Complete' ? 'grey' : ''}">${s === 'Complete' ? 'Complete' : 'Open'}</span>`;
const itemSummary = (it) => [it.brand, it.department, it.category, it.size && `Size ${it.size}`].filter(Boolean).join(' · ');
const itemRow = (it) => `
  <a class="row" href="#/item/${it.id}">
    ${it.photos?.length ? `<img class="thumb" src="${objURL(it.photos[0])}" alt="">` : `<div class="thumb">No photo</div>`}
    <div class="grow">
      <div class="t1">${esc(it.sku)}${it.qty > 1 ? ` <span class="muted">×${it.qty}</span>` : ''}</div>
      <div class="t2">${esc(itemSummary(it)) || '&nbsp;'}</div>
    </div>
    <div class="right">
      <div>${money(it.price)}</div>
      ${decisionBadge(it.decision)}
    </div>
  </a>`;
const intakeRow = (ik, count) => `
  <a class="row" href="#/intake/${ik.id}">
    <div class="grow">
      <div class="t1">${esc(ik.name)}</div>
      <div class="t2">${esc(ik.type)} · ${fmtDate(ik.createdAt)} · ${count} item${count === 1 ? '' : 's'}</div>
    </div>
    ${statusBadge(ik.status)}
    <span class="chev">›</span>
  </a>`;

// ---------- Screens ----------
async function home() {
  setBar('Clothing Intake');
  const [intakes, items] = await Promise.all([getAll('intakes'), getAll('items')]);
  const counts = {};
  items.forEach((i) => { counts[i.intakeId] = (counts[i.intakeId] || 0) + 1; });
  const today = new Date().toDateString();
  intakes.sort((a, b) => b.createdAt - a.createdAt);

  view.innerHTML = `
    <div class="stats">
      <div class="stat"><b>${items.filter((i) => new Date(i.createdAt).toDateString() === today).length}</b><span>Items today</span></div>
      <div class="stat"><b>${intakes.filter((i) => i.status !== 'Complete').length}</b><span>Open intakes</span></div>
      <div class="stat"><b>${items.length}</b><span>Total items</span></div>
    </div>
    <input type="search" id="q" class="search" placeholder="Search name, SKU, brand, color…" autocomplete="off">
    <div id="results"></div>
    <a class="fab" href="#/intake/new">+ New intake</a>`;

  const draw = (q) => {
    releaseUrls();
    q = q.trim().toLowerCase();
    if (!q) {
      $('#results').innerHTML = intakes.length
        ? `<div class="list">${intakes.map((ik) => intakeRow(ik, counts[ik.id] || 0)).join('')}</div>`
        : `<div class="empty"><p><b>No intakes yet.</b></p><p>Tap <b>+ New intake</b> when a bag or box of clothes comes in.</p></div>`;
      return;
    }
    const hit = (...f) => f.some((v) => String(v ?? '').toLowerCase().includes(q));
    const ik = intakes.filter((i) => hit(i.name, i.phone, i.email, i.notes));
    const it = items.filter((i) => hit(i.sku, i.brand, i.category, i.color, i.size, i.notes)).slice(0, 100);
    $('#results').innerHTML =
      (ik.length ? `<div class="section-title">Intakes</div><div class="list">${ik.map((i) => intakeRow(i, counts[i.id] || 0)).join('')}</div>` : '') +
      (it.length ? `<div class="section-title">Items</div><div class="list">${it.map(itemRow).join('')}</div>` : '') +
      (!ik.length && !it.length ? `<div class="empty">No matches.</div>` : '');
  };
  draw('');
  $('#q').addEventListener('input', (e) => draw(e.target.value));
}

async function intakeForm(id) {
  const ik = id ? await getOne('intakes', id) : null;
  if (id && !ik) return notFound();
  setBar(ik ? 'Edit intake' : 'New intake', ik ? `#/intake/${id}` : '#/');
  view.innerHTML = `
    <form id="f" autocomplete="off">
      <div class="field"><label for="name">Name (person or organization) *</label>
        <input type="text" id="name" name="name" required value="${esc(ik?.name)}" autocapitalize="words"></div>
      <div class="grid2">
        <div class="field"><label for="phone">Phone</label><input type="tel" id="phone" name="phone" value="${esc(ik?.phone)}"></div>
        <div class="field"><label for="email">Email</label><input type="email" id="email" name="email" value="${esc(ik?.email)}" autocapitalize="off"></div>
      </div>
      <div class="field"><span class="label">Intake type</span>${chips('type', INTAKE_TYPES, ik?.type || 'Donation')}</div>
      <div class="field"><label for="notes">Notes</label><textarea id="notes" name="notes" placeholder="e.g. 2 bags + 1 box, payout terms, pickup details">${esc(ik?.notes)}</textarea></div>
      <div class="savebar"><div class="btns"><button class="btn primary" type="submit">${ik ? 'Save' : 'Start intake'}</button></div></div>
    </form>`;
  if (!ik) $('#name').focus();
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = readForm(e.target);
    if (!d.name.trim()) return toast('Name is required');
    const rec = ik || { id: uid(), createdAt: Date.now(), status: 'Open' };
    Object.assign(rec, { name: d.name.trim(), phone: d.phone.trim(), email: d.email.trim(), type: d.type || 'Donation', notes: d.notes.trim(), updatedAt: Date.now() });
    await put('intakes', rec);
    location.hash = `#/intake/${rec.id}`;
  });
}

async function intakeDetail(id) {
  const ik = await getOne('intakes', id);
  if (!ik) return notFound();
  const items = (await itemsFor(id)).sort((a, b) => b.createdAt - a.createdAt);
  setBar(ik.name, '#/');
  const accepted = items.filter((i) => i.decision === 'Accept');
  const qty = (arr) => arr.reduce((n, i) => n + (i.qty || 1), 0);
  const value = accepted.reduce((n, i) => n + (i.price || 0) * (i.qty || 1), 0);
  const contact = [ik.phone, ik.email].filter(Boolean).map(esc).join(' · ');

  view.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:start;gap:8px">
        <div><h2>${esc(ik.name)}</h2>
          <div class="muted small">${esc(ik.type)} · ${fmtDate(ik.createdAt)}${contact ? ` · ${contact}` : ''}</div></div>
        <a href="#/intake/${id}/edit" class="barbtn">Edit</a>
      </div>
      ${ik.notes ? `<p class="small" style="white-space:pre-wrap;margin:10px 0 0">${esc(ik.notes)}</p>` : ''}
    </div>
    <div class="stats">
      <div class="stat"><b>${qty(items)}</b><span>Pieces logged</span></div>
      <div class="stat"><b>${qty(accepted)}</b><span>Accepted</span></div>
      <div class="stat"><b>${money(value) || '$0.00'}</b><span>Est. value</span></div>
    </div>
    ${ik.status === 'Complete' ? '' : `<a class="btn primary block" href="#/intake/${id}/item/new" style="margin-bottom:16px">+ Add item</a>`}
    ${items.length ? `<div class="list">${items.map(itemRow).join('')}</div>` : `<div class="empty">No items yet. Tap <b>+ Add item</b> for each piece.</div>`}
    <div class="section-title">Actions</div>
    <div class="btns">
      <button class="btn" id="export">Export CSV</button>
      <button class="btn" id="status">${ik.status === 'Complete' ? 'Reopen intake' : 'Mark complete'}</button>
      <button class="btn danger" id="delete">Delete intake</button>
    </div>`;

  $('#export').onclick = () => saveFile(`intake-${ik.name.replace(/\W+/g, '-')}-${stamp()}.csv`, new Blob([toCSV([ik], items)], { type: 'text/csv' }));
  $('#status').onclick = async () => {
    ik.status = ik.status === 'Complete' ? 'Open' : 'Complete';
    await put('intakes', ik);
    toast(ik.status === 'Complete' ? 'Intake completed' : 'Intake reopened');
    route();
  };
  $('#delete').onclick = async () => {
    if (!confirm(`Delete "${ik.name}" and its ${items.length} item(s)? This cannot be undone.`)) return;
    await deleteIntake(id);
    toast('Intake deleted');
    location.hash = '#/';
  };
}

let carry = null; // values kept between "Save & add another" rounds

async function itemForm(intakeId, itemId) {
  const it = itemId ? await getOne('items', itemId) : null;
  if (itemId && !it) return notFound();
  intakeId ||= it.intakeId;
  const ik = await getOne('intakes', intakeId);
  if (!ik) return notFound();
  const f = it || { department: carry?.department || '', decision: 'Accept', qty: 1 };
  carry = null;
  let photos = [...(it?.photos || [])];

  const brands = [...new Set((await getAll('items')).map((i) => i.brand).filter(Boolean))].sort();
  setBar(it ? it.sku : `New item · ${ik.name}`, `#/intake/${intakeId}`);

  view.innerHTML = `
    <form id="f" autocomplete="off">
      <div class="field"><span class="label">Photos</span><div class="photos" id="photos"></div></div>
      <div class="field"><span class="label">Department</span>${chips('department', DEPTS, f.department)}</div>
      <div class="field"><span class="label">Category *</span>${chips('category', CATEGORIES, f.category)}</div>
      <div class="grid2">
        <div class="field"><label for="brand">Brand</label>
          <input type="text" id="brand" name="brand" list="brandlist" value="${esc(f.brand)}" autocapitalize="words">
          <datalist id="brandlist">${brands.map((b) => `<option value="${esc(b)}">`).join('')}</datalist></div>
        <div class="field"><label for="size">Size</label>
          <input type="text" id="size" name="size" value="${esc(f.size)}"><div id="sizechips"></div></div>
        <div class="field"><label for="color">Color</label><input type="text" id="color" name="color" value="${esc(f.color)}" autocapitalize="words"></div>
        <div class="field"><label for="material">Material</label><input type="text" id="material" name="material" value="${esc(f.material)}" placeholder="e.g. 100% cotton"></div>
      </div>
      <div class="field"><span class="label">Condition</span>${chips('condition', CONDITIONS, f.condition)}</div>
      <div class="field"><span class="label">Decision</span>${chips('decision', DECISIONS, f.decision)}</div>
      <div class="grid2">
        <div class="field"><label for="price">Price</label><div class="money"><input type="text" id="price" name="price" inputmode="decimal" value="${f.price ?? ''}" placeholder="0.00"></div></div>
        <div class="field"><label for="qty">Quantity</label><input type="number" id="qty" name="qty" inputmode="numeric" min="1" value="${f.qty || 1}"></div>
      </div>
      <div class="field"><label for="notes">Notes</label><textarea id="notes" name="notes" placeholder="Flaws, measurements, reason for rejection…">${esc(f.notes)}</textarea></div>
      ${it ? `<button type="button" class="btn danger block" id="delete">Delete item</button>` : ''}
      <div class="savebar"><div class="btns">
        ${it ? '' : `<button class="btn" type="button" id="another">Save & add another</button>`}
        <button class="btn primary" type="submit">Save</button>
      </div></div>
    </form>`;

  const form = $('#f');

  const drawPhotos = () => {
    $('#photos').innerHTML =
      photos.map((p, i) => `<div class="photo"><img src="${objURL(p)}" alt="Photo ${i + 1}"><button type="button" data-rm="${i}" aria-label="Remove photo">×</button></div>`).join('') +
      `<label class="addphoto">+ Add<br>photo<input type="file" accept="image/*" multiple></label>`;
  };
  drawPhotos();
  $('#photos').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) { photos.splice(+rm.dataset.rm, 1); drawPhotos(); }
  });
  $('#photos').addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    for (const file of files) {
      try { photos.push(await shrink(file)); } catch { toast('Could not read that photo'); }
    }
    drawPhotos();
  });

  const drawSizes = () => {
    const d = readForm(form);
    const list = d.category === 'Shoes' ? SIZES.shoes : d.department === 'Kids' ? SIZES.kids : SIZES.apparel;
    $('#sizechips').innerHTML = ['Bags', 'Accessories'].includes(d.category) ? '' : fillChips('size', list);
  };
  drawSizes();
  form.addEventListener('chipchange', drawSizes);

  const save = async (addAnother) => {
    const d = readForm(form);
    if (!d.category) { toast('Pick a category'); return; }
    const rec = it || { id: uid(), intakeId, createdAt: Date.now(), sku: nextSku() };
    Object.assign(rec, {
      department: d.department, category: d.category, brand: d.brand.trim(), size: d.size.trim(),
      color: d.color.trim(), material: d.material.trim(), condition: d.condition, decision: d.decision || 'Accept',
      price: parsePrice(d.price), qty: Math.max(1, parseInt(d.qty, 10) || 1), notes: d.notes.trim(),
      photos, updatedAt: Date.now(),
    });
    await put('items', rec);
    toast(`Saved ${rec.sku}`);
    if (addAnother) {
      carry = { department: d.department };
      window.scrollTo(0, 0);
      route();
    } else {
      location.hash = `#/intake/${intakeId}`;
    }
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); save(false); });
  $('#another')?.addEventListener('click', () => save(true));
  $('#delete')?.addEventListener('click', async () => {
    if (!confirm(`Delete item ${it.sku}?`)) return;
    await del('items', it.id);
    toast('Item deleted');
    location.hash = `#/intake/${intakeId}`;
  });
}

async function settingsScreen() {
  setBar('Settings', '#/');
  const s = settings.get();
  let usage = '';
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.usage != null) usage = `${(est.usage / 1048576).toFixed(1)} MB used on this device`;
  } catch {}
  view.innerHTML = `
    <form id="f" class="card" autocomplete="off">
      <div class="grid2">
        <div class="field"><label for="prefix">SKU prefix</label><input type="text" id="prefix" name="prefix" value="${esc(s.prefix)}" autocapitalize="characters"></div>
        <div class="field"><label for="next">Next SKU number</label><input type="number" id="next" name="next" inputmode="numeric" min="1" value="${s.next}"></div>
      </div>
      <p class="muted small" style="margin-top:0">Next SKU will be <b id="preview"></b>. If you use more than one device, give each its own prefix (e.g. IPAD, IPH1) so SKUs never collide.</p>
      <button class="btn primary block" type="submit">Save settings</button>
    </form>
    <div class="section-title">Data</div>
    <div class="btns">
      <button class="btn" id="csv">Export all items (CSV)</button>
      <button class="btn" id="backup">Back up (with photos)</button>
      <label class="btn">Restore backup<input type="file" id="restore" accept="application/json,.json" hidden></label>
    </div>
    <p class="muted small">${usage ? usage + '. ' : ''}Data is stored only on this device. Back up regularly, and add the app to your Home Screen so iOS keeps its data.</p>
    <div class="section-title">Danger zone</div>
    <button class="btn danger block" id="wipe">Erase all data on this device</button>`;

  const form = $('#f');
  const pv = () => { const d = readForm(form); $('#preview').textContent = `${d.prefix.trim() || 'UC'}-${String(Math.max(1, parseInt(d.next, 10) || 1)).padStart(5, '0')}`; };
  pv();
  form.addEventListener('input', pv);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = readForm(form);
    settings.set({ prefix: d.prefix.trim().toUpperCase() || 'UC', next: Math.max(1, parseInt(d.next, 10) || 1) });
    toast('Settings saved');
    route();
  });

  $('#csv').onclick = async () => {
    const [intakes, items] = await Promise.all([getAll('intakes'), getAll('items')]);
    saveFile(`clothing-intake-${stamp()}.csv`, new Blob([toCSV(intakes, items)], { type: 'text/csv' }));
  };
  $('#backup').onclick = async () => {
    toast('Preparing backup…');
    const [intakes, items] = await Promise.all([getAll('intakes'), getAll('items')]);
    for (const it of items) it.photos = await Promise.all((it.photos || []).map(blobToDataURL));
    const json = JSON.stringify({ app: 'clothing-intake', version: 1, exportedAt: new Date().toISOString(), settings: settings.get(), intakes, items });
    saveFile(`clothing-intake-backup-${stamp()}.json`, new Blob([json], { type: 'application/json' }));
  };
  $('#restore').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'clothing-intake') throw new Error('Not a Clothing Intake backup');
      if (!confirm(`Restore ${data.intakes.length} intake(s) and ${data.items.length} item(s)? Records with the same ID will be replaced.`)) return;
      for (const ik of data.intakes) await put('intakes', ik);
      for (const it of data.items) { it.photos = await Promise.all((it.photos || []).map(dataURLToBlob)); await put('items', it); }
      const cur = settings.get();
      if ((data.settings?.next || 0) > cur.next) settings.set({ ...cur, next: data.settings.next });
      toast('Backup restored');
      location.hash = '#/';
    } catch (err) {
      alert('Restore failed: ' + err.message);
    }
  };
  $('#wipe').onclick = async () => {
    if (!confirm('Erase ALL intakes, items and photos on this device?')) return;
    if (prompt('Type ERASE to confirm') !== 'ERASE') return;
    for (const ik of await getAll('intakes')) await deleteIntake(ik.id);
    for (const it of await getAll('items')) await del('items', it.id);
    toast('All data erased');
    location.hash = '#/';
  };
}

function notFound() {
  setBar('Not found', '#/');
  view.innerHTML = `<div class="empty">That record doesn't exist anymore. <a href="#/">Go home</a></div>`;
}

// ---------- Router ----------
const routes = [
  [/^#?\/?$/, () => home()],
  [/^#\/intake\/new$/, () => intakeForm()],
  [/^#\/intake\/([^/]+)\/edit$/, (id) => intakeForm(id)],
  [/^#\/intake\/([^/]+)\/item\/new$/, (id) => itemForm(id)],
  [/^#\/intake\/([^/]+)$/, (id) => intakeDetail(id)],
  [/^#\/item\/([^/]+)$/, (id) => itemForm(null, id)],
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

// Ask the browser not to evict our data, and enable offline use (needs HTTPS).
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
