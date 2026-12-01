// Brand suggestions for the Brand box.
// POPULAR is roughly ordered by how often each brand shows up in used-clothing resale,
// so better-known brands are suggested first. Brands you add are saved on the device.

const POPULAR = `
Nike, Adidas, Levi's, Ralph Lauren, Polo Ralph Lauren, The North Face, Patagonia, Lululemon, Under Armour,
Tommy Hilfiger, Calvin Klein, Gap, Old Navy, Banana Republic, J.Crew, American Eagle, Abercrombie & Fitch,
Hollister, Columbia, Carhartt, Champion, Puma, New Balance, Reebok, Vans, Converse, Free People, Anthropologie,
Madewell, Lucky Brand, LOFT, Ann Taylor, Express, H&M, Zara, Forever 21, Shein, Michael Kors, Kate Spade, Coach,
Tory Burch, Nautica, Nine West, Steve Madden, Dr. Martens, UGG, Birkenstock, Skechers, Clarks, Sperry, Timberland,
Jordan, Air Jordan, Guess, True Religion, Wrangler, Lee, Dickies, Vineyard Vines, Brooks Brothers, Chaps, Izod,
Van Heusen, Haggar, Dockers, Perry Ellis, Kenneth Cole, Cole Haan, Hugo Boss, Armani Exchange, Lacoste,
Athleta, Fabletics, Alo Yoga, Vuori, Gymshark, Aerie, Victoria's Secret, PINK, Spanx, NYDJ, Torrid, Lane Bryant,
Talbots, Chico's, White House Black Market, J.Jill, Eileen Fisher, Vince, Theory, Liz Claiborne, Jones New York,
Croft & Barrow, St. John's Bay, Arizona Jean Co., Mossimo, Merona, A New Day, Universal Thread, Wild Fable,
Goodfellow & Co, Time and Tru, George, Faded Glory, Cat & Jack, Carter's, OshKosh B'gosh, Gymboree,
The Children's Place, Janie and Jack, Hanna Andersson, Gerber, Garanimals, Disney, Justice, Crazy 8,
Uniqlo, Mango, Urban Outfitters, BDG, Pacsun, Brandy Melville, Aritzia, Wilfred, Babaton, Everlane, Reformation,
Rag & Bone, AllSaints, Lilly Pulitzer, Southern Tide, Peter Millar, Jos. A. Bank, Bonobos, Rhone, Ted Baker,
Ben Sherman, Fred Perry, Psycho Bunny, Arc'teryx, Marmot, Mountain Hardwear, REI, L.L.Bean, Eddie Bauer,
Lands' End, Woolrich, Pendleton, Filson, Barbour, Canada Goose, Moncler, Burberry, Gucci, Louis Vuitton, Prada,
Chanel, Versace, Fendi, Dior, Saint Laurent, Balenciaga, Givenchy, Valentino, Hermès, Bottega Veneta, Celine,
Off-White, Supreme, Stüssy, BAPE, Kith, Fear of God, Essentials, Palace, Carhartt WIP, Obey, HUF, Thrasher,
Volcom, Quiksilver, Billabong, Roxy, Hurley, O'Neill, RVCA, Rip Curl, Element, Oakley, Ray-Ban, Fossil, DKNY,
Anne Klein, Karl Lagerfeld, BCBGMAXAZRIA, Bebe, Max Studio, Adrianna Papell, Betsey Johnson, Diesel,
7 For All Mankind, AG Adriano Goldschmied, Paige, Joe's Jeans, Citizens of Humanity, Mother, Frame, Hudson,
Kut from the Kloth, Silver Jeans, Rock Revival, Miss Me, Good American, Skims, Hanes, Fruit of the Loom, Gildan,
Russell Athletic, Starter, Mitchell & Ness, Fanatics, '47, New Era, Majestic, Hey Dude, Crocs, Hoka, Brooks,
Asics, Saucony, On, Allbirds, Salomon, Mizuno, Fila, Keds, Superga, Golden Goose, Common Projects, Veja,
Sam Edelman, Stuart Weitzman, Jimmy Choo, Christian Louboutin, Aldo, Franco Sarto, Naturalizer, Easy Spirit,
Vionic, Rothy's, Sofft, Born, Ecco, Mephisto, Dansko, Blundstone, Sorel, Hunter, Bogs, Frye, Ariat,
Justin Boots, Lucchese, Red Wing, Wolverine, Keen, Merrell, Teva, Chaco, Toms, Sanuk, Johnston & Murphy,
Allen Edmonds, Florsheim, Longchamp, Dooney & Bourke, Rebecca Minkoff, Marc Jacobs, Vera Bradley, Herschel,
JanSport, Fjällräven, Naturalizer, New York & Company, Neiman Marcus, Nordstrom, Nudie Jeans, NIC+ZOE,
Norma Kamali, Nili Lotan, Nasty Gal, Boohoo, Fashion Nova, ASOS, Princess Polly, Lulus, Hot Topic, Boden,
Mini Boden, Tea Collection, Primary, Outdoor Voices, Ten Thousand, Emporio Armani, Cache, Tibi, Banana Republic Factory,
J.Crew Factory, Gap Kids, Polo by Ralph Lauren, Lauren Ralph Lauren, Tommy Bahama,
Columbia PFG, Magellan, Cinch, Rock & Roll Cowboy, Panhandle Slim,
Red Wing Heritage, Thorogood, Danner, Chippewa, Georgia Boot, Rocky, Durango, Tony Lama, Corral, Dan Post,
Double-H, Irish Setter, Carolina, Caterpillar, CAT, Harley-Davidson, Timberland PRO, Keen Utility, Muck Boot,
Xtratuf, LaCrosse, Kodiak, Stetson, Boulet, Old Gringo, Twisted X, Belleville, Bates, Justin, Nocona, Laredo,
Ferrini, Rios of Mercedes, Anderson Bean, Wolverine 1000 Mile, Alden, Grenson, Tricker's, Viberg, Nisolo,
Thursday Boot Company, Taft, Vasque, Lowa, Zamberlan, Scarpa, Oboz, Northside, Kamik, Baffin, Pajar,
Kuhl, prAna, Smartwool, Icebreaker, Helly Hansen, Spyder, Burton, Obermeyer, Stio, Cotopaxi, Topo Designs,
`;

const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
// Looser form for matching: drop plural/possessive "s" and "the", so
// "red wings" = "Red Wing", "levis" = "Levi's", "north face" = "The North Face".
const loose = (s) => norm(s).split(' ').filter((w) => w !== 'the')
  .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)).join(' ');

// Small typo tolerance (edit distance).
function distance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

const popular = [];
{
  const seen = new Set();
  for (const raw of POPULAR.split(',')) {
    const name = raw.replace(/\s+/g, ' ').trim();
    const key = norm(name);
    if (name && !seen.has(key)) { seen.add(key); popular.push(name); }
  }
}

export const getCustomBrands = () => JSON.parse(localStorage.getItem('customBrands') || '[]');
export function addCustomBrand(name) {
  const clean = String(name).replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  const list = getCustomBrands();
  if (!list.some((b) => norm(b) === norm(clean)) && !popular.some((b) => norm(b) === norm(clean))) {
    list.push(clean);
    localStorage.setItem('customBrands', JSON.stringify(list));
  }
  return clean;
}
export function removeCustomBrand(name) {
  localStorage.setItem('customBrands', JSON.stringify(getCustomBrands().filter((b) => b !== name)));
}
export const setCustomBrands = (list) => localStorage.setItem('customBrands', JSON.stringify(list || []));

// Is this exact brand already known (popular or added)?
export const isKnownBrand = (name) => {
  const k = loose(name);
  return !!k && [...popular, ...getCustomBrands()].some((b) => loose(b) === k);
};

/**
 * Suggestions for what's typed so far.
 * Order: names that start with the text, then names with a word that starts with it
 * (e.g. "lau" → "Lauren Ralph Lauren", "Polo Ralph Lauren"), then names containing it.
 * Within each group, brands you've added come first, then by popularity.
 */
export function suggestBrands(typed, limit = 8) {
  const q = norm(typed);
  if (!q) return [];
  const ql = loose(typed) || q;
  const qs = q.replace(/ /g, '');
  const pool = [...getCustomBrands(), ...popular];
  const seen = new Set();
  const scored = [];
  pool.forEach((name, i) => {
    const n = norm(name);
    if (seen.has(n)) return;
    seen.add(n);
    const nl = loose(name);
    const ns = n.replace(/ /g, '');
    let score = -1;
    if (n.startsWith(q) || nl.startsWith(ql) || ns.startsWith(qs)) score = 0; // "nau" → Nautica, "red wings" → Red Wing
    else if (n.split(' ').some((w) => w.startsWith(q)) || nl.split(' ').some((w) => w.startsWith(ql))) score = 1; // "lauren" → Polo Ralph Lauren
    else if (q.length >= 3 && (n.includes(q) || nl.includes(ql))) score = 2;
    else if (qs.length >= 4) {
      // typo tolerance: compare against the start of the name, same length
      const d = Math.min(distance(qs, ns.slice(0, qs.length)), distance(qs, ns.slice(0, qs.length + 1)), distance(qs, ns));
      if (d <= (qs.length >= 7 ? 2 : 1)) score = 3;
    }
    if (score >= 0) scored.push({ name, score, i });
  });
  return scored.sort((a, b) => a.score - b.score || a.i - b.i).slice(0, limit).map((x) => x.name);
}
