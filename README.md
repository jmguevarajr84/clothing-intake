# Clothing Intake

Take a photo of a piece of used clothing. AI fills in the details and an online resale price, and the app prints a price label with a QR code. It runs on iPhone and iPad (Safari → Share → **Add to Home Screen**).

Live site: https://jmguevarajr84.github.io/clothing-intake/

## Free tools (no AI needed)

- **Price rules**: a starting price is filled in automatically from category × brand tier × condition. Edit the rules in Settings → Edit price rules.
- **Check what it sells for**: one-tap links to eBay *sold* listings, Poshmark sold, Mercari, Depop and Google Shopping, pre-searched for the item.
- **🔍 Search by photo**: sends the photo to the share menu; choose the Google app to search with Google Lens.
- **▥ Scan tag barcode**: reads the barcode on store tags (new items) and links to product lookups.
- **▥ Scan** on the home screen: scan one of your printed labels to jump straight to that item.

## With AI (optional)

1. **+ New item**, then take or add photos (include the brand and size tags if you can).
2. **✨ Fill in from photo**: Claude (Anthropic's AI) reads the photos and fills in:
   - the category path, e.g. **Men › Shirts & Tops › Polo › Short sleeve**
   - brand, size, size type, color, pattern, material, condition, flaws
   - extra style fields for that category (neckline and fit for shirts; wash, rise, waist and inseam for jeans; heel height for heels; …)
   - a listing title, a description and style tags
   - an **online resale price** with a typical range (optionally checked against live listings online)
3. Review and adjust anything, then tap **Save & print label**. The label shows the title, size, price and SKU, plus a **QR code containing all the details**.

Everything can also be filled in by hand, with no AI needed.

## Setup for AI

The AI needs an Anthropic API key:
1. Create an account at https://console.anthropic.com and add some credit under Billing.
2. Go to **API Keys** → **Create Key** and copy it.
3. In the app: **Settings** → paste it under **Anthropic API key** → **Save settings**.

The key is stored only on that device. Each photo analysis costs roughly 5–10¢, a little more with the online price check turned on.

## Files

```
index.html             app shell
app.js                 screens, storage, labels/QR
taxonomy.js            category tree + per-category fields (edit this to customize)
ai.js                  the Claude call (photo -> listing JSON)
styles.css             styles, including the print layout for labels
sw.js                  offline support. Bump CACHE after changing files.
vendor/qrcode.mjs      QR code generator (MIT, Kazuhiko Arase)
```

## Customizing categories

Open `taxonomy.js`. Each category is a node with optional `children` (the next level of choices), `attrs` (extra fields shown for it and everything below it) and `only` (limit it to certain departments). The AI automatically uses whatever tree you define.

## Data

Items are stored on the device (IndexedDB). Use **Settings → Back up** regularly; the backup includes photos but never the API key. **Export spreadsheet (CSV)** gives you every field for Excel or Google Sheets.
