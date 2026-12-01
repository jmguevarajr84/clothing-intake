# Clothing Intake

An app for logging used clothing as it comes in. It runs on iPhone and iPad and works offline. Once you add it to the Home Screen, it opens full screen like a native app.

## What it does

- **Intakes**: one per bag, box or person (donation, consignment or purchase), with contact details and notes.
- **Items**: photos taken with the camera, department, category, brand (suggests brands you've entered before), size (quick-pick chips that change for shoes and kids' sizes), color, material, condition, accept/reject decision, price, quantity and notes.
- **Automatic SKUs**: `UC-00001`, `UC-00002`, … You can change the prefix and next number in Settings.
- **Save & add another**: logs piece after piece quickly. The department carries over to the next item.
- **Search**: finds intakes and items by name, SKU, brand, color or size.
- **Export**: a CSV per intake or for everything. On iOS it opens the share sheet, so you can send it to Files, Mail, AirDrop and so on.
- **Backup/restore**: a JSON file that includes the photos.

All data is stored **on the device** (IndexedDB). Nothing is sent to a server.

## Project layout

```
index.html             app shell
styles.css             mobile-first styles (light and dark mode)
app.js                 all app logic: storage, screens, router
sw.js                  service worker (offline support)
manifest.webmanifest   lets you install it to the Home Screen
icons/                 app icons (regenerate with scripts/make-icons.ps1)
```

There's no build step and there are no dependencies. To change the categories, conditions or size lists, edit the lists at the top of `app.js`.

## Try it on your iPhone/iPad (same Wi-Fi as this PC)

```powershell
.\scripts\serve.ps1
```

Then open the `http://192.168.x.x:8080` address it prints in Safari on your phone. The app works over this connection. Offline mode and installing to the Home Screen need HTTPS (see below).

If your phone can't connect, allow Python through Windows Firewall when prompted, on private networks.

## Put it on the internet (HTTPS) to install it

Any static host works. The easiest options:

1. **Netlify Drop**: go to https://app.netlify.com/drop and drag the `clothing-intake` folder onto the page. You get an `https://…netlify.app` link.
2. **GitHub Pages**: push this folder to a GitHub repo, then go to Settings → Pages → Deploy from branch.

Then on the iPhone or iPad: open the link in **Safari** → **Share** → **Add to Home Screen**.

> Install it to the Home Screen. Safari can clear storage for websites you haven't visited in a while; Home Screen apps are exempt. Use **Settings → Back up** regularly anyway.

## Updating the app

After you change any file, bump `CACHE` in `sw.js` (for example `intake-v2`) so installed copies pick up the new version. They update the next time the app is opened twice.

## Possible next steps

- Sync across devices or with a team (needs a backend such as Supabase or Firebase)
- Print price tags or barcode labels
- Consignor payout tracking and signed intake receipts
