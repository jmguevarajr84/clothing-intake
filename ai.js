// Photo -> listing details, using Claude (Anthropic API) straight from the browser.
// The API key is entered in Settings and stays on this device.
import { DEPARTMENTS, CONDITIONS, SIZE_TYPES, PATTERNS, treeOutline, attrsOutline } from './taxonomy.js';

const SDK_URL = 'https://esm.sh/@anthropic-ai/sdk@1.15.0';
export const MODEL = 'claude-opus-5-5';

const str = (description) => ({ type: 'string', description });
const num = (description) => ({ type: 'number', description });

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'department', 'category_path', 'attributes', 'brand', 'size', 'size_type', 'color', 'secondary_color',
    'pattern', 'material', 'condition', 'flaws', 'style_tags', 'title', 'description',
    'price_suggested', 'price_low', 'price_high', 'price_notes', 'confidence',
  ],
  properties: {
    department: { type: 'string', enum: DEPARTMENTS },
    category_path: { type: 'array', items: { type: 'string' }, description: 'Node names from the category tree, top level first, as deep as the photos allow.' },
    attributes: {
      type: 'array',
      description: 'Values for the fields listed on the chosen category path. Skip fields you cannot tell.',
      items: { type: 'object', additionalProperties: false, required: ['key', 'value'], properties: { key: str('Field key, e.g. neckline'), value: str('One of the listed options when the field has options') } },
    },
    brand: str('Brand from the tag or logo; empty string if unknown'),
    size: str('Size exactly as on the tag (e.g. M, 32x30, 8.5, 40R); empty if not visible'),
    size_type: { type: 'string', enum: [...SIZE_TYPES, ''] },
    color: str('Main color, plain name (e.g. Navy, Heather gray)'),
    secondary_color: str('Second color or empty'),
    pattern: { type: 'string', enum: [...PATTERNS, ''] },
    material: str('Fabric content from the care tag if visible (e.g. 100% Cotton), otherwise best guess or empty'),
    condition: { type: 'string', enum: CONDITIONS },
    flaws: str('Visible flaws (stains, pilling, holes, fading) or empty'),
    style_tags: { type: 'array', items: { type: 'string' }, description: 'Up to 6 searchable style keywords (e.g. Vintage, Y2K, Streetwear, Western, Preppy, Made in USA)' },
    title: str('Resale listing title, max 80 characters: Brand + Department + Type + key details + Size'),
    description: str('Listing description: 2-4 friendly sentences, then key details (size, measurements if known, material, condition, flaws). Plain text, no markdown.'),
    price_suggested: num('Suggested online resale list price in USD'),
    price_low: num('Low end of typical sold prices in USD'),
    price_high: num('High end of typical sold prices in USD'),
    price_notes: str('One or two sentences on what the price is based on'),
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
  },
};

const SYSTEM = `You are an expert used-clothing appraiser and online reseller. You look at photos of one clothing item (or pair of shoes / bag / accessory) and fill in a listing.

How to work:
- Read every tag and label you can see: brand, size, fabric content, country of origin, RN number. Prefer what the tag says over guesses.
- Classify the item with the category tree below. category_path holds node names exactly as written, from the top level down (for example ["Shirts & Tops", "Polo", "Short sleeve"]). Go as deep as the photos support. Respect "only:" department limits.
- For attributes, use only the field keys listed on the nodes along your chosen path, and when a field has options, use one of those options exactly.
- Price: base it on ONLINE RESALE sold prices in US dollars (eBay, Poshmark, Mercari, Depop) for comparable items in similar condition. Not the original retail price, and not a thrift-rack price. price_low and price_high are the typical sold range. price_suggested is the most prudent price: the one that balances revenue against holding time, so the item should sell within about 3 months. It is not the cheapest or the highest. For high-demand items (brand, style or size that sells fast), price above the middle of the range; for crowded, slow categories, price a little below the middle. Adjust for this item's exact condition and flaws. Say in price_notes how demand and condition shaped the price.
- Be honest about condition and flaws. If you cannot tell something, leave it empty rather than inventing it.
- confidence reflects how sure you are about brand, category and price together.

Category tree:
${treeOutline()}

Field keys and their options:
${attrsOutline()}`;

const WEB_SEARCH_NOTE = 'You may use web search (at most 3 searches) to check recent sold or listed prices for comparable items when the brand or item is identifiable. Then give the final answer.';

function friendlyError(err, Anthropic) {
  if (err instanceof Anthropic.AuthenticationError) return 'Your API key was rejected. Check it in Settings.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'This API key is not allowed to use this model.';
  if (err instanceof Anthropic.RateLimitError) return 'Too many requests or out of credit. Check your Anthropic account billing, then try again.';
  if (err instanceof Anthropic.BadRequestError) return 'The request was rejected: ' + (err.error?.error?.message || err.message);
  if (err instanceof Anthropic.InternalServerError) return 'Anthropic had a temporary problem. Try again in a minute.';
  if (err instanceof Anthropic.APIConnectionError) return 'Could not reach the AI service. Check your internet connection.';
  return err?.message || String(err);
}

const toBase64 = (blob) => new Promise((res) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]);
  r.readAsDataURL(blob);
});

/**
 * Analyze photos and return listing fields.
 * @param {Blob[]} photos  JPEG blobs (already downsized)
 * @param {{apiKey:string, webSearch:boolean, hints?:string}} opts
 */
export async function analyzePhotos(photos, { apiKey, webSearch, hints }) {
  const { default: Anthropic } = await import(SDK_URL);
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });

  const images = await Promise.all(photos.slice(0, 5).map(async (p) => ({
    type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await toBase64(p) },
  })));
  const text = [
    `Here ${images.length === 1 ? 'is 1 photo' : `are ${images.length} photos`} of one item. Fill in the listing.`,
    webSearch ? WEB_SEARCH_NOTE : '',
    hints ? `Staff notes (treat as facts): ${hints}` : '',
  ].filter(Boolean).join('\n\n');

  const params = {
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: [...images, { type: 'text', text }] }],
  };
  if (webSearch) params.tools = [{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 }];

  let msg;
  try {
    msg = await client.beta.messages.create(params);
    // Web search can pause a long turn; continue it (a few times at most).
    for (let i = 0; msg.stop_reason === 'pause_turn' && i < 3; i++) {
      params.messages = [...params.messages, { role: 'assistant', content: msg.content }];
      msg = await client.beta.messages.create(params);
    }
  } catch (err) {
    throw new Error(friendlyError(err, Anthropic));
  }

  if (msg.stop_reason === 'refusal') throw new Error('The AI declined to analyze these photos. Fill the item in by hand.');
  if (msg.stop_reason === 'max_tokens') throw new Error('The AI response was cut off. Try again.');
  const textBlocks = msg.content.filter((b) => b.type === 'text');
  const last = textBlocks[textBlocks.length - 1];
  if (!last) throw new Error('The AI returned no answer. Try again.');
  try {
    return { ...JSON.parse(last.text), _model: msg.model, _usage: msg.usage };
  } catch {
    throw new Error('Could not read the AI answer. Try again.');
  }
}
