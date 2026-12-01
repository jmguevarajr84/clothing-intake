// Free pricing helpers: rule-based prices and links to sold listings.
import { TREE, CONDITIONS } from './taxonomy.js';

export const DEFAULT_RULES = {
  // Starting price for each top-level category (before brand / condition).
  base: {
    'Shirts & Tops': 10, 'Sweatshirts & Hoodies': 15, 'Sweaters': 15, 'Outerwear': 25, 'Jeans': 15, 'Pants': 12,
    'Shorts': 10, 'Skirts': 10, 'Dresses': 15, 'Jumpsuits & Rompers': 15, 'Suits & Formal': 30, 'Activewear': 12,
    'Swimwear': 10, 'Sleep & Lounge': 8, 'Baby & Toddler': 6, 'Shoes': 20, 'Bags': 20, 'Accessories': 8, 'Other': 8,
  },
  tiers: [
    { name: 'Luxury', mult: 5, brands: 'Gucci, Prada, Louis Vuitton, Chanel, Burberry, Saint Laurent, Balenciaga, Versace, Moncler, Canada Goose, Hermes, Fendi, Dior, Givenchy, Valentino' },
    { name: 'Premium', mult: 2.5, brands: "Patagonia, Arc'teryx, Lululemon, Free People, Anthropologie, Coach, Kate Spade, Michael Kors, Tory Burch, Vineyard Vines, Barbour, AllSaints, Reformation, Filson, Doc Martens, Dr. Martens, Birkenstock, UGG, Hoka, On" },
    { name: 'Mid', mult: 1.5, brands: "Ralph Lauren, Polo, Tommy Hilfiger, Calvin Klein, Levi's, Nike, Adidas, The North Face, Columbia, Carhartt, J.Crew, Madewell, Banana Republic, Gap, Abercrombie, American Eagle, Under Armour, Champion, Wrangler, Lee, Guess, Express, Lucky Brand, Vans, Converse, New Balance, Puma, Dickies, LOFT, Ann Taylor" },
    { name: 'Budget', mult: 0.6, brands: 'Shein, Old Navy, Forever 21, H&M, Primark, Faded Glory, Time and Tru, George, A New Day, Goodfellow, Wild Fable, Cat & Jack, Garanimals, No Boundaries, Mossimo, Merona, Croft & Barrow, Basic Editions' },
  ],
  condition: { 'New with tags': 1.5, 'New without tags': 1.25, 'Excellent': 1, 'Good': 0.8, 'Fair': 0.5, 'Poor': 0.25 },
  kids: 0.6, // Boys / Girls / Baby
  rounding: 'whole', // 'whole' | '99' | 'half'
};

export function getRules() {
  const saved = JSON.parse(localStorage.getItem('priceRules') || 'null');
  if (!saved) return structuredClone(DEFAULT_RULES);
  return {
    ...structuredClone(DEFAULT_RULES), ...saved,
    base: { ...DEFAULT_RULES.base, ...saved.base },
    condition: { ...DEFAULT_RULES.condition, ...saved.condition },
  };
}
export const saveRules = (r) => localStorage.setItem('priceRules', JSON.stringify(r));
export const resetRules = () => localStorage.removeItem('priceRules');
export const TOP_CATEGORIES = TREE.map((n) => n.name);
export { CONDITIONS };

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function brandTier(brand, rules) {
  const b = norm(brand);
  if (!b) return null;
  for (const t of rules.tiers) {
    const list = String(t.brands).split(',').map(norm).filter((x) => x.length >= 2);
    if (list.some((x) => b === x || (x.length >= 3 && b.includes(x)))) return t;
  }
  return null;
}

export function roundPrice(p, mode) {
  if (mode === '99') return Math.max(0.99, Math.round(p) - 0.01);
  if (mode === 'half') return Math.max(0.5, Math.round(p * 2) / 2);
  return Math.max(1, Math.round(p));
}

// Returns { price, steps: [text...] } or null when there's no category yet.
export function rulePrice(item, rules = getRules()) {
  const top = item.path?.[0];
  if (!top) return null;
  const base = Number(rules.base[top]);
  if (!base) return null;
  let p = base;
  const steps = [`${top} $${base}`];
  const tier = brandTier(item.brand, rules);
  if (tier) { p *= tier.mult; steps.push(`${tier.name} brand ×${tier.mult}`); }
  if (['Boys', 'Girls', 'Baby'].includes(item.department) && rules.kids && rules.kids !== 1) { p *= rules.kids; steps.push(`Kids ×${rules.kids}`); }
  const c = item.condition && rules.condition[item.condition];
  if (c && c !== 1) { p *= c; steps.push(`${item.condition} ×${c}`); }
  return { price: roundPrice(p, rules.rounding), steps };
}

// ---------- Market lookups (free; open in Safari) ----------
const DEPT_WORD = { Men: 'mens', Women: 'womens', Boys: 'boys', Girls: 'girls', Baby: 'baby', Unisex: '' };

export function searchQuery(item) {
  const path = item.path || [];
  const kind = path.length > 1 ? path.slice(1).join(' ') : path[0] || '';
  return [item.brand, DEPT_WORD[item.department] ?? '', kind, item.size]
    .filter(Boolean).join(' ').replace(/\s*\/\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

// eBay condition filter: 1000 = New with tags, 1500 = New other, 3000 = Pre-owned
const EBAY_COND = { 'New with tags': '1000', 'New without tags': '1500' };

export function marketLinks(q, item = {}) {
  const e = encodeURIComponent(q);
  const cond = item.condition ? `&LH_ItemCondition=${EBAY_COND[item.condition] || '3000'}` : '';
  return [
    { name: 'eBay sold (90 days)', url: `https://www.ebay.com/sch/i.html?_nkw=${e}&LH_Sold=1&LH_Complete=1${cond}` },
    { name: 'eBay for sale now', url: `https://www.ebay.com/sch/i.html?_nkw=${e}${cond}` },
    { name: 'Poshmark sold', url: `https://poshmark.com/search?query=${e}&availability=sold_out` },
    { name: 'Mercari', url: `https://www.mercari.com/search/?keyword=${e}` },
    { name: 'Depop', url: `https://www.depop.com/search/?q=${e}` },
    { name: 'Google Shopping', url: `https://www.google.com/search?tbm=shop&q=${e}` },
  ];
}

// ---------- Recommended price from sold comps ----------
// Comps on resale sites are mostly Good/Excellent pre-owned; adjust for this item's condition.
// (If you filtered the search by condition already, these still nudge within that range.)
export const COMP_CONDITION = { 'New with tags': 1.2, 'New without tags': 1.1, 'Excellent': 1.05, 'Good': 1, 'Fair': 0.8, 'Poor': 0.55 };

export const parseComps = (s) => (String(s ?? '').match(/\d+(?:\.\d+)?/g) || []).map(Number).filter((n) => n > 0 && n < 100000);

function percentile(sorted, p) {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

// Demand from eBay counts: sell-through = sold in last 90 days / listed now.
// Pick the point in the sold-price range that should sell within ~3 months:
// hot items can be priced above the middle; crowded ones a bit below it.
const DEMAND = [
  { min: 1, name: 'High demand', pct: 0.65, note: 'Sells fast, so it can be priced above the middle and still sell within 3 months.' },
  { min: 0.5, name: 'Good demand', pct: 0.55, note: 'Steady sales; priced just above the middle.' },
  { min: 0.25, name: 'Slow', pct: 0.42, note: 'More listings than buyers; priced a bit under the middle so it sells within about 3 months.' },
  { min: 0, name: 'Very slow', pct: 0.3, note: 'Lots of competition; priced to move within about 3 months instead of sitting.' },
];

export function compPrice(item, rules = getRules()) {
  const all = parseComps(item.comps).sort((a, b) => a - b);
  if (!all.length) return null;
  // Drop the extreme ends once there are enough comps (damaged items, bundles, typos).
  const trim = all.length >= 5 ? Math.max(1, Math.floor(all.length * 0.1)) : 0;
  const used = trim ? all.slice(trim, all.length - trim) : all;

  const sold = parseFloat(item.soldCount);
  const active = parseFloat(item.activeCount);
  let demand = { name: 'Demand unknown', pct: 0.5, note: 'Priced at the middle of sold prices. Add the sold / for-sale counts for a sharper price.' };
  let str = null;
  if (sold >= 0 && active > 0) {
    str = sold / active;
    demand = DEMAND.find((d) => str >= d.min);
  } else if (sold > 0 && active === 0) {
    str = Infinity;
    demand = DEMAND[0];
  }

  const middle = percentile(used, 0.5);
  const target = percentile(used, demand.pct);
  const condMult = COMP_CONDITION[item.condition] ?? 1;
  const price = roundPrice(target * condMult, rules.rounding);
  const confidence = all.length >= 8 ? 'High' : all.length >= 4 ? 'Medium' : 'Low';

  return {
    price, middle, low: used[0], high: used[used.length - 1], count: all.length, trimmed: all.length - used.length,
    str, demand, condMult, confidence,
    offerPrice: roundPrice(price * 1.15, rules.rounding), // if listing online where buyers make offers
  };
}

export function barcodeLinks(code) {
  const e = encodeURIComponent(code);
  return [
    { name: 'UPC database', url: `https://www.upcitemdb.com/upc/${e}` },
    { name: 'Google', url: `https://www.google.com/search?q=${e}` },
    { name: 'eBay', url: `https://www.ebay.com/sch/i.html?_nkw=${e}` },
  ];
}
