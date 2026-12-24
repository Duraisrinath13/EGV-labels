# EGV Order Labels

Parcel labels for Erode Ganapathy Vilas train-food orders (YatriBhojan, YatriRestro, Rajbhog Khana).
Runs in Chrome on the Android tablet. No server, no login. Orders are kept on the tablet for 15 days (change in Settings).

## Put it online (GitHub Pages, free)
1. On github.com, create a new public repository, e.g. `egv-labels`.
2. Upload every file in this folder (keep the `icons` folder).
3. Settings → Pages → Source: "Deploy from a branch" → branch `main`, folder `/ (root)` → Save.
4. After a minute the app is at `https://<your-username>.github.io/egv-labels/`.

## Install on the tablet
1. Open that link in **Chrome** on the tablet.
2. ⋮ menu → **Add to Home screen** → Install.
3. Now in WhatsApp: long-press an order → Share → **EGV Labels**. (Copy → Paste also works.)

## Printer
1. Install **RawBT** from the Play Store, pair the Bluetooth printer inside RawBT.
2. Android Settings → Connected devices → Printing → turn on **RawBT print service**.
3. In the app: Settings → choose the label size that matches the printer's paper.
4. Tap Print → choose RawBT. Before the printer arrives, choose "Save as PDF" to check labels.

## Updating
After changing any file, edit `VERSION` in `sw.js` (e.g. `egv-v2`) so the tablet loads the new version.

## Adding another app's format
Add a start marker in `MARKERS` and a parse function in `parsers.js`, following the three existing ones.
