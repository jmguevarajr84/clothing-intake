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

function roundPrice(p, mode) {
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
  return [item.brand, DEPT_WORD[item.department] ?? '', kind]
    .filter(Boolean).join(' ').replace(/\s*\/\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

export function marketLinks(q) {
  const e = encodeURIComponent(q);
  return [
    { name: 'eBay sold', url: `https://www.ebay.com/sch/i.html?_nkw=${e}&LH_Sold=1&LH_Complete=1` },
    { name: 'Poshmark sold', url: `https://poshmark.com/search?query=${e}&availability=sold_out` },
    { name: 'Mercari', url: `https://www.mercari.com/search/?keyword=${e}` },
    { name: 'Depop', url: `https://www.depop.com/search/?q=${e}` },
    { name: 'Google Shopping', url: `https://www.google.com/search?tbm=shop&q=${e}` },
  ];
}

export function barcodeLinks(code) {
  const e = encodeURIComponent(code);
  return [
    { name: 'UPC database', url: `https://www.upcitemdb.com/upc/${e}` },
    { name: 'Google', url: `https://www.google.com/search?q=${e}` },
    { name: 'eBay', url: `https://www.ebay.com/sch/i.html?_nkw=${e}` },
  ];
}
