// Sales history: importing POS sales, judging how well each item was priced,
// and learning price adjustments for similar items.
import { brandTier, getRules } from './pricing.js';

export const DAY = 86400000;
export const TARGET_DAYS = 90; // aim: sell in about 3 months

// ---------- Settings for the learning loop ----------
const DEFAULT_POLICY = {
  tooFastDays: 60, // sold in 60 days or less → priced too low
  tooSlowDays: 120, // sold after 120 days (or still unsold) → priced too high
  markdown1Days: 90, markdown1Pct: 25,
  markdown2Days: 150, markdown2Pct: 50,
};
export const getPolicy = () => ({ ...DEFAULT_POLICY, ...JSON.parse(localStorage.getItem('salesPolicy') || '{}') });
export const savePolicy = (p) => localStorage.setItem('salesPolicy', JSON.stringify(p));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const listedAt = (p) => p.listedAt || p.createdAt;
export const daysBetween = (a, b) => Math.max(0, Math.round((b - a) / DAY));
export const originalPrice = (p) => p.originalPrice ?? p.price;

/**
 * How was this item priced, judged by how long it took to sell?
 * Returns { days, verdict: 'low'|'right'|'high', label, mult, pending } or null if no price.
 * mult = how much the price "should" have been, relative to the original price
 * (sold fast → >1, sold slow or still sitting → <1).
 */
export function outcome(p, now = Date.now(), policy = getPolicy()) {
  if (!originalPrice(p)) return null;
  if (p.status === 'removed') return null;
  const start = listedAt(p);
  if (p.status === 'sold' && p.soldAt) {
    const days = daysBetween(start, p.soldAt);
    const mult = clamp(1 + 0.25 * (TARGET_DAYS - days) / TARGET_DAYS, 0.7, 1.3);
    if (days <= policy.tooFastDays) return { days, verdict: 'low', label: 'Priced too low', mult, sold: true };
    if (days <= policy.tooSlowDays) return { days, verdict: 'right', label: 'Priced right', mult, sold: true };
    return { days, verdict: 'high', label: 'Priced too high', mult, sold: true };
  }
  const days = daysBetween(start, now);
  if (days > policy.tooSlowDays) {
    return { days, verdict: 'high', label: 'Priced too high (unsold)', mult: clamp(1 - 0.25 * (days - TARGET_DAYS) / TARGET_DAYS, 0.7, 1), sold: false };
  }
  return { days, verdict: null, label: `On the floor ${days} day${days === 1 ? '' : 's'}`, mult: null, sold: false, pending: true };
}

// ---------- "Similar items" ----------
const condGroup = (c) => (/^New/.test(c || '') ? 'new' : ['Fair', 'Poor'].includes(c) ? 'worn' : 'used');
const tierOf = (p, rules) => brandTier(p.brand, rules)?.name || 'Other brands';

// From most to least specific; the first level with enough history is used.
function levels(p, rules) {
  const path = p.path || [];
  return [
    { label: `${[p.department, ...path].join(' › ')}, ${tierOf(p, rules)}, ${condGroup(p.condition) === 'new' ? 'new' : condGroup(p.condition) === 'worn' ? 'worn' : 'used'}`,
      match: (o) => o.department === p.department && (o.path || []).join('>') === path.join('>') && tierOf(o, rules) === tierOf(p, rules) && condGroup(o.condition) === condGroup(p.condition) },
    { label: [p.department, ...path.slice(0, 2)].join(' › '),
      match: (o) => o.department === p.department && (o.path || [])[0] === path[0] && (o.path || [])[1] === path[1] },
    { label: [p.department, path[0]].join(' › '),
      match: (o) => o.department === p.department && (o.path || [])[0] === path[0] },
    { label: path[0], match: (o) => (o.path || [])[0] === path[0] },
  ].filter((l) => path.length || l.label);
}

/**
 * Learn from similar items you've already sold (or that sat too long).
 * Returns null when there isn't enough history yet (needs 3 finished items).
 */
export function historyAdjust(p, items, now = Date.now()) {
  if (!p.path?.length) return null;
  const rules = getRules();
  const policy = getPolicy();
  const finished = items
    .filter((o) => o.id !== p.id)
    .map((o) => ({ o, r: outcome(o, now, policy) }))
    .filter(({ r }) => r && r.verdict);
  for (const level of levels(p, rules)) {
    const group = finished.filter(({ o }) => level.match(o));
    if (group.length < 3) continue;
    const mults = group.map(({ r }) => r.mult).sort((a, b) => a - b);
    const median = mults[Math.floor(mults.length / 2)];
    const n = group.length;
    const mult = 1 + (median - 1) * (n / (n + 3)); // trust grows with more history
    const sold = group.filter(({ r }) => r.sold);
    const avgDays = sold.length ? Math.round(sold.reduce((s, { r }) => s + r.days, 0) / sold.length) : null;
    const counts = { low: 0, right: 0, high: 0 };
    group.forEach(({ r }) => { counts[r.verdict]++; });
    const examples = sold
      .sort((a, b) => b.o.soldAt - a.o.soldAt).slice(0, 5)
      .map(({ o, r }) => ({ title: o.title, sku: o.sku, price: originalPrice(o), soldPrice: o.soldPrice, days: r.days, verdict: r.verdict }));
    return { mult: Math.round(mult * 100) / 100, n, soldCount: sold.length, avgDays, counts, level: level.label, examples };
  }
  return null;
}

// ---------- Markdowns ----------
export function markdownSuggestion(p, now = Date.now(), policy = getPolicy()) {
  if (p.status && p.status !== 'active') return null;
  const orig = originalPrice(p);
  if (!orig) return null;
  const days = daysBetween(listedAt(p), now);
  const step = days >= policy.markdown2Days ? { pct: policy.markdown2Pct, stage: 2 } : days >= policy.markdown1Days ? { pct: policy.markdown1Pct, stage: 1 } : null;
  if (!step) return null;
  const target = Math.max(1, Math.round(orig * (1 - step.pct / 100)));
  if (p.price != null && p.price <= target) return null; // already marked down this far
  return { days, pct: step.pct, stage: step.stage, price: target };
}

// ---------- CSV ----------
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  text = String(text).replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

// Find the header row and guess which columns hold SKU, date, price, quantity.
export function guessColumns(rows) {
  const headerIdx = rows.findIndex((r) => r.filter((x) => x.trim()).length >= 2 && r.some((x) => /sku|barcode|upc|gtin|item|product/i.test(x)));
  const hi = headerIdx >= 0 ? headerIdx : 0;
  const header = rows[hi].map((h) => h.trim());
  const find = (...res) => {
    for (const re of res) { const i = header.findIndex((h) => re.test(h)); if (i >= 0) return i; }
    return -1;
  };
  return {
    headerIdx: hi,
    header,
    sku: find(/^sku$/i, /variant sku|item sku|lineitem sku/i, /sku/i, /barcode|upc|gtin/i, /item code|product code/i),
    date: find(/^date$/i, /sale date|sold date|paid at|created at|transaction date/i, /date/i, /time/i),
    price: find(/^gross sales$/i, /lineitem price/i, /^price$/i, /item price|sale price|unit price/i, /net sales/i, /amount|total/i),
    qty: find(/^qty$|^quantity$/i, /lineitem quantity|items? sold|quantity|qty/i),
  };
}

export function parseDate(s) {
  const t = String(s ?? '').trim();
  if (!t) return null;
  const m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/); // 3/14/2026 or 03-14-26
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(y, Number(m[1]) - 1, Number(m[2]), 12);
    return isNaN(d) ? null : d.getTime();
  }
  const d = Date.parse(t);
  return isNaN(d) ? null : d;
}
const money = (s) => { const n = parseFloat(String(s ?? '').replace(/[^0-9.-]/g, '')); return isNaN(n) ? null : n; };

/** Match sales rows to items. Returns { matches: [{item, soldAt, soldPrice}], unmatched, skipped } */
export function matchSales(rows, cols, items) {
  const bySku = new Map(items.map((p) => [String(p.sku).toUpperCase(), p]));
  const matches = [];
  let unmatched = 0;
  let skipped = 0;
  const seen = new Set();
  for (const r of rows.slice(cols.headerIdx + 1)) {
    const raw = String(r[cols.sku] ?? '').trim().replace(/^="?|"$/g, '').toUpperCase();
    if (!raw) { skipped++; continue; }
    const qty = cols.qty >= 0 ? money(r[cols.qty]) : 1;
    const price = cols.price >= 0 ? money(r[cols.price]) : null;
    if ((qty != null && qty <= 0) || (price != null && price < 0)) { skipped++; continue; } // refunds / voids
    const item = bySku.get(raw) || bySku.get((raw.match(/[A-Z0-9]+-\d{3,}/) || [])[0]);
    if (!item) { unmatched++; continue; }
    if (seen.has(item.id)) { skipped++; continue; }
    seen.add(item.id);
    const unit = price != null && qty > 1 ? price / qty : price;
    matches.push({ item, soldAt: parseDate(r[cols.date]) || Date.now(), soldPrice: unit ?? item.price });
  }
  return { matches, unmatched, skipped };
}
