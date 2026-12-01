// Category tree and the extra fields each category asks for.
// Edit freely: add a node, add children, or attach `attrs` to show extra fields.
//
// Node shape: { name, children?: Node[], attrs?: string[], only?: Department[] }
//   attrs: keys from ATTRS below; a node's fields apply to everything beneath it.
//   only:  limit the node to certain departments (e.g. Dresses -> Women, Girls, Baby).

export const DEPARTMENTS = ['Men', 'Women', 'Boys', 'Girls', 'Baby', 'Unisex'];

const F = ['Women', 'Girls', 'Baby']; // departments that get dresses/skirts
const ADULT_F = ['Women'];

// Helper: n('Polo', SLEEVES) or n('Jeans', ['Skinny', 'Slim'], { attrs: ['wash'] })
const n = (name, children = [], extra = {}) => ({
  name,
  children: children.map((c) => (typeof c === 'string' ? { name: c } : c)),
  ...extra,
});

const SLEEVES = ['Short sleeve', 'Long sleeve', 'Sleeveless', '3/4 sleeve'];
const SHORT_LONG = ['Short sleeve', 'Long sleeve'];

export const TREE = [
  n('Shirts & Tops', [
    n('T-shirt', SLEEVES, { attrs: ['graphic'] }),
    n('Polo', SHORT_LONG),
    n('Button-down', SHORT_LONG, { attrs: ['collar'] }),
    n('Dress shirt', SHORT_LONG, { attrs: ['collar', 'neckSleeve'] }),
    n('Flannel', SHORT_LONG),
    n('Henley', SHORT_LONG),
    n('Tank top'),
    n('Blouse', SLEEVES, { only: F }),
    n('Tunic', SLEEVES, { only: ADULT_F }),
    n('Crop top', SLEEVES, { only: ['Women', 'Girls'] }),
    n('Bodysuit', SLEEVES, { only: ['Women', 'Baby'] }),
    n('Jersey', ['Football', 'Basketball', 'Baseball', 'Hockey', 'Soccer'], { attrs: ['team'] }),
  ], { attrs: ['neckline', 'fit'] }),

  n('Sweatshirts & Hoodies', [
    n('Hoodie', ['Pullover', 'Zip-up']),
    n('Crewneck sweatshirt'),
    n('Quarter-zip'),
  ], { attrs: ['graphic', 'fit'] }),

  n('Sweaters', [
    'Crewneck', 'V-neck', 'Cardigan', 'Turtleneck', 'Mock neck', 'Quarter-zip', 'Cable knit', 'Sweater vest',
  ], { attrs: ['knit', 'fit'] }),

  n('Outerwear', [
    n('Jacket', ['Denim', 'Leather', 'Bomber', 'Puffer', 'Fleece', 'Windbreaker', 'Rain', 'Varsity', 'Shacket', 'Moto', 'Utility']),
    n('Coat', ['Trench', 'Peacoat', 'Parka', 'Overcoat', 'Wool', 'Teddy / Sherpa']),
    n('Vest', ['Puffer', 'Fleece', 'Denim', 'Quilted']),
    n('Blazer'),
  ], { attrs: ['closure', 'hood', 'lining'] }),

  n('Jeans', [
    'Skinny', 'Slim', 'Straight', 'Bootcut', 'Relaxed', 'Wide leg', 'Flare', 'Mom', 'Boyfriend', 'Tapered',
  ], { attrs: ['wash', 'rise', 'waist', 'inseam', 'distressed'] }),

  n('Pants', [
    'Chinos / Khakis', 'Dress pants', 'Cargo', 'Joggers', 'Sweatpants', 'Corduroy', 'Linen', 'Wide leg', 'Work pants',
    n('Leggings', [], { only: ['Women', 'Girls'] }),
  ], { attrs: ['rise', 'waist', 'inseam', 'fit'] }),

  n('Shorts', [
    'Denim', 'Chino', 'Athletic', 'Cargo', 'Board / Swim', 'Bike', 'Sweat shorts',
  ], { attrs: ['waist', 'inseam', 'rise'] }),

  n('Skirts', ['Mini', 'Midi', 'Maxi', 'Pencil', 'A-line', 'Pleated', 'Denim', 'Wrap', 'Tennis'], { only: F }),

  n('Dresses', [
    'Casual', 'Sundress', 'Maxi', 'Midi', 'Mini', 'Cocktail', 'Formal / Gown', 'Sweater dress', 'Shirt dress', 'Wrap', 'Slip', 'Bodycon',
  ], { only: F, attrs: ['dressLength', 'sleeve', 'neckline'] }),

  n('Jumpsuits & Rompers', ['Jumpsuit', 'Romper', 'Overalls'], { attrs: ['sleeve'] }),

  n('Suits & Formal', [
    n('Suit', ['2-piece', '3-piece'], { attrs: ['jacketSize', 'waist', 'inseam', 'lapel'] }),
    n('Sport coat', [], { attrs: ['jacketSize', 'lapel'] }),
    n('Tuxedo', [], { attrs: ['jacketSize', 'waist', 'inseam'] }),
    'Dress vest', 'Tie', 'Bow tie',
  ]),

  n('Activewear', [
    'Athletic top', 'Athletic shorts', 'Athletic pants', 'Track jacket', 'Tracksuit',
    n('Sports bra', [], { only: ['Women', 'Girls'] }),
    n('Yoga pants / Leggings', [], { only: ['Women', 'Girls'] }),
  ], { attrs: ['fit'] }),

  n('Swimwear', [
    n('One-piece', [], { only: F }),
    n('Bikini', ['Top', 'Bottom', 'Set'], { only: ['Women', 'Girls'] }),
    n('Swim trunks', [], { only: ['Men', 'Boys', 'Baby'] }),
    'Board shorts', 'Rash guard', 'Cover-up',
  ]),

  n('Sleep & Lounge', ['Pajama set', 'Pajama top', 'Pajama pants', 'Robe', 'Nightgown', 'Lounge set']),

  n('Baby & Toddler', ['Bodysuit / Onesie', 'Footed pajamas', 'Outfit set', 'Romper', 'Snowsuit'], { only: ['Baby'] }),

  n('Shoes', [
    n('Sneakers', ['Low-top', 'High-top', 'Running', 'Basketball', 'Skate', 'Slip-on']),
    n('Boots', [
      'Ankle', 'Chelsea', 'Combat',
      n('Work', [], { attrs: ['safetyToe'] }),
      n('Cowboy / Western', [], { attrs: ['westernHeel'] }),
      'Moc toe', 'Lace-up', 'Knee-high', 'Hiking', 'Snow / Rain',
    ], { attrs: ['toeStyle', 'shaftHeight', 'waterproof'] }),
    n('Dress shoes', ['Oxford', 'Derby', 'Loafer', 'Monk strap', 'Brogue']),
    n('Heels', ['Pumps', 'Stilettos', 'Block heel', 'Wedges', 'Platform', 'Mules'], { only: ['Women'], attrs: ['heelHeight'] }),
    n('Flats', ['Ballet', 'Loafer', 'Mary Jane'], { only: F }),
    n('Sandals', ['Slides', 'Flip-flops', 'Strappy', 'Sport']),
    'Slippers', 'Clogs', 'Boat shoes',
  ], { attrs: ['shoeWidth', 'shoeMaterial'] }),

  n('Bags', [
    'Handbag', 'Shoulder bag', 'Crossbody', 'Tote', 'Clutch', 'Backpack', 'Wallet', 'Belt bag', 'Duffel', 'Messenger',
  ], { attrs: ['bagMaterial', 'hardware', 'dimensions'] }),

  n('Accessories', [
    n('Hat', ['Baseball cap', 'Beanie', 'Bucket', 'Fedora', 'Sun hat', 'Cowboy']),
    'Scarf', 'Belt', 'Sunglasses', 'Gloves', 'Tie',
    n('Jewelry', ['Necklace', 'Bracelet', 'Earrings', 'Ring', 'Watch', 'Brooch']),
  ]),

  n('Other'),
];

// Extra fields. `options` shows tap-to-pick buttons; otherwise it's a text box.
export const ATTRS = {
  neckline: { label: 'Neckline', options: ['Crew', 'V-neck', 'Scoop', 'Collared', 'Mock', 'Turtleneck', 'Boat', 'Square', 'Halter', 'Off-shoulder', 'Hooded'] },
  fit: { label: 'Fit', options: ['Slim', 'Regular', 'Relaxed', 'Oversized', 'Athletic'] },
  graphic: { label: 'Graphic / print', placeholder: 'e.g. band tee, logo, vintage Disney' },
  collar: { label: 'Collar', options: ['Point', 'Button-down', 'Spread', 'Band', 'Camp'] },
  neckSleeve: { label: 'Neck / sleeve size', placeholder: 'e.g. 16 34/35' },
  team: { label: 'Team / player', placeholder: 'e.g. Chicago Bulls #23' },
  knit: { label: 'Knit', options: ['Fine', 'Chunky', 'Cable', 'Ribbed', 'Fair Isle', 'Waffle'] },
  closure: { label: 'Closure', options: ['Zip', 'Button', 'Snap', 'Toggle', 'Open front', 'Pullover'] },
  hood: { label: 'Hood', options: ['Hooded', 'No hood', 'Detachable hood'] },
  lining: { label: 'Lining', options: ['Unlined', 'Lined', 'Insulated', 'Fleece-lined', 'Sherpa-lined'] },
  wash: { label: 'Wash', options: ['Light', 'Medium', 'Dark', 'Black', 'White', 'Colored'] },
  rise: { label: 'Rise', options: ['Low', 'Mid', 'High'] },
  waist: { label: 'Waist', placeholder: 'e.g. 32' },
  inseam: { label: 'Inseam', placeholder: 'e.g. 30' },
  distressed: { label: 'Distressing', options: ['None', 'Light', 'Heavy', 'Raw hem'] },
  dressLength: { label: 'Length', options: ['Mini', 'Knee', 'Midi', 'Maxi'] },
  sleeve: { label: 'Sleeves', options: ['Sleeveless', 'Short', '3/4', 'Long', 'Strapless', 'Spaghetti strap'] },
  jacketSize: { label: 'Jacket size', placeholder: 'e.g. 40R' },
  lapel: { label: 'Lapel', options: ['Notch', 'Peak', 'Shawl'] },
  heelHeight: { label: 'Heel height', options: ['Under 2"', '2-3"', '3-4"', 'Over 4"'] },
  shoeWidth: { label: 'Width', options: ['Narrow', 'Medium', 'Wide', 'Extra wide'] },
  toeStyle: { label: 'Toe', options: ['Round', 'Square', 'Pointed', 'Moc toe', 'Snip toe'] },
  shaftHeight: { label: 'Shaft height', options: ['Ankle', '6"', '8"', '10"+', 'Knee-high'] },
  waterproof: { label: 'Waterproof', options: ['Waterproof', 'Not waterproof'] },
  safetyToe: { label: 'Safety toe', options: ['Steel toe', 'Composite toe', 'Soft toe'] },
  westernHeel: { label: 'Heel', options: ['Riding / Cowboy', 'Walking', 'Roper'] },
  shoeMaterial: { label: 'Upper material', options: ['Leather', 'Suede', 'Canvas', 'Mesh', 'Synthetic', 'Rubber'] },
  bagMaterial: { label: 'Bag material', options: ['Leather', 'Faux leather', 'Canvas', 'Nylon', 'Straw', 'Coated canvas'] },
  hardware: { label: 'Hardware', options: ['Gold', 'Silver', 'Gunmetal', 'None'] },
  dimensions: { label: 'Dimensions', placeholder: 'e.g. 12" x 9" x 4"' },
};

// Fields every item has (in addition to the category-specific ones).
export const SIZE_TYPES = ['Regular', 'Petite', 'Tall', 'Plus', 'Big & Tall', 'Maternity', 'Juniors', 'Husky', 'Slim'];
const SIZE_TYPES_BY_DEPT = {
  Men: ['Regular', 'Big & Tall', 'Tall', 'Slim'],
  Women: ['Regular', 'Petite', 'Tall', 'Plus', 'Maternity', 'Juniors'],
  Boys: ['Regular', 'Slim', 'Husky'],
  Girls: ['Regular', 'Slim', 'Plus'],
  Unisex: ['Regular', 'Tall', 'Plus'],
};

// Which of the general detail fields apply, based on department + top category.
// Keys: size, sizeType, pattern, material. Everything else always shows.
const HIDE_BY_CATEGORY = {
  Shoes: ['sizeType', 'pattern', 'material'], // upper material is asked in the shoe fields
  Bags: ['size', 'sizeType', 'material'], // bag material is asked in the bag fields
  Accessories: ['sizeType'],
  'Baby & Toddler': ['sizeType'],
  Swimwear: ['material'],
};
export function detailFields(dept, top) {
  const hidden = new Set(HIDE_BY_CATEGORY[top] || []);
  if (dept === 'Baby') hidden.add('sizeType');
  const sizeTypes = SIZE_TYPES_BY_DEPT[dept] || [];
  if (!sizeTypes.length) hidden.add('sizeType');
  let sizeLabel = 'Size';
  if (top === 'Shoes') sizeLabel = { Men: "Shoe size (US men's)", Women: "Shoe size (US women's)", Boys: 'Shoe size (US kids)', Girls: 'Shoe size (US kids)', Baby: 'Shoe size (US baby)' }[dept] || 'Shoe size (US)';
  else if (['Jeans', 'Pants', 'Shorts'].includes(top) && dept === 'Men') sizeLabel = 'Size (waist × length, e.g. 32x30)';
  return { hidden, sizeTypes, sizeLabel };
}
export const PATTERNS = ['Solid', 'Striped', 'Plaid', 'Floral', 'Graphic', 'Print', 'Camo', 'Animal print', 'Polka dot', 'Paisley', 'Tie-dye', 'Colorblock'];
export const CONDITIONS = ['New with tags', 'New without tags', 'Excellent', 'Good', 'Fair', 'Poor'];
export const SIZE_PICKS = {
  apparel: ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'],
  womenNumeric: ['0', '2', '4', '6', '8', '10', '12', '14', '16'],
  shoes: ['6', '7', '8', '9', '10', '11', '12', '13'],
  shoesMen: ['7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '11.5', '12', '13'],
  shoesWomen: ['5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', '11'],
  shoesKids: ['10C', '11C', '12C', '13C', '1Y', '2Y', '3Y', '4Y', '5Y', '6Y', '7Y'],
  kids: ['2T', '3T', '4T', '5', '6', '7', '8', '10', '12', '14', '16'],
  baby: ['NB', '0-3M', '3-6M', '6-9M', '12M', '18M', '24M'],
  waist: ['28', '30', '32', '34', '36', '38', '40'],
};

// ---------- Tree helpers ----------
const allowed = (node, dept) => !node.only || !dept || node.only.includes(dept);

// Children of the node at `path` (array of names), filtered by department.
export function childrenAt(path, dept) {
  let nodes = TREE;
  for (const name of path) {
    const next = nodes.find((x) => x.name === name);
    if (!next) return [];
    nodes = next.children || [];
  }
  return nodes.filter((x) => allowed(x, dept));
}

// Attribute keys that apply along a path (inherited from parents, no duplicates).
export function attrsFor(path) {
  const keys = [];
  let nodes = TREE;
  for (const name of path) {
    const node = nodes.find((x) => x.name === name);
    if (!node) break;
    (node.attrs || []).forEach((k) => { if (!keys.includes(k)) keys.push(k); });
    nodes = node.children || [];
  }
  return keys;
}

// Keep only the leading part of a path that exists in the tree (case-insensitive).
export function cleanPath(path, dept) {
  const out = [];
  let nodes = TREE;
  for (const raw of path || []) {
    const node = nodes.filter((x) => allowed(x, dept)).find((x) => x.name.toLowerCase() === String(raw).trim().toLowerCase());
    if (!node) break;
    out.push(node.name);
    nodes = node.children || [];
  }
  return out;
}

// Plain-text outline of the tree, given to the AI so it picks valid categories.
export function treeOutline() {
  const lines = [];
  const walk = (nodes, depth) => {
    for (const x of nodes) {
      const meta = [x.only && `only: ${x.only.join('/')}`, x.attrs && `fields: ${x.attrs.join(', ')}`].filter(Boolean).join('; ');
      lines.push(`${'  '.repeat(depth)}- ${x.name}${meta ? ` (${meta})` : ''}`);
      if (x.children?.length) walk(x.children, depth + 1);
    }
  };
  walk(TREE, 0);
  return lines.join('\n');
}

export function attrsOutline() {
  return Object.entries(ATTRS)
    .map(([k, a]) => `- ${k} (${a.label})${a.options ? `: one of ${a.options.join(' | ')}` : ': free text'}`)
    .join('\n');
}
