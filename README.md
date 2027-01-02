# Scountrini

A static, installable web app (PWA) for photographing receipts and archiving them in a shared OneDrive folder, built for AGESCI scout groups.

```text
scontrini/
└── 2026-2027/                    ← associative year (Oct 1 → Sep 30)
    ├── Spese 2026-2027.xlsx      ← auto-updated expense log
    ├── LC/
    ├── EG/
    │   ├── 2026-11-14_18-42_EG_Lidl.webp
    │   └── 2026-11-21_10-05_EG_Cadoro.webp
    ├── RS/
    ├── GRUPPO/
    └── CDG/

```

There is no server and no database—just static files. One person owns the OneDrive folder and shares it with edit permissions; everyone else signs in with their own Microsoft account, snaps receipts on their phone (even offline), and the app cleans, stitches, reads, and uploads them straight to OneDrive.

*(Per i capi che devono solo usare l'app, vedi la [guida rapida in italiano](https://www.google.com/search?q=GUIDA.md).)*

## What it does

* **Scan, crop, and clean on the device.** Capture from camera, gallery, files, clipboard paste (`Ctrl`/`⌘`+V), or drag-and-drop. Corners are detected automatically and adjustable with a magnifier (or keyboard), then perspective-corrected at native resolution, de-shadowed, and balanced to consistent black-and-white ink contrast (colour is optional; press and hold to compare with the original).
* **Stitch long receipts automatically.** Take overlapping photos of a long receipt in any order and Scountrini joins them into a single clean image, routing seams away from text. Unrelated photos are placed side by side.
* **Offline Italian OCR.** Reads date, time, merchant, and total locally using rules tailored to the Italian *documento commerciale*. Previously used merchants are recognised (including by P.IVA) and autocompleted, and suggestions never overwrite manual edits.
* **Automatic naming, metadata, and Excel logging.** Files are sorted by associative year and branch (`LC`, `EG`, `RS`, `GRUPPO`, `CDG`) as `DATE_HH-MM_BRANCA_MERCHANT.webp`, with Italian EXIF/XMP fields and GPS embedded. Each uploaded receipt also appends a row to `Spese YYYY-YYYY.xlsx` in that year's folder.
* **Safe offline queue and duplicate handling.** Drafts survive app restarts, and receipts queue locally when offline (with optional Wi-Fi-only uploads on Android) and retry with backoff. Existing files are **never overwritten**: if a filename already exists, the app compares the image pixels—silently marking lost confirmations as uploaded, or flagging genuine conflicts as *Da controllare* with a side-by-side comparison.
* **Built-in phone diagnostics.** *Impostazioni → Il tuo dispositivo* checks sign-in, real folder write access (by opening and cancelling an upload session), PWA installation, persistent storage, and stuck uploads, with one-tap fixes where possible.

---

## Setup: two roles

Setup is split into two roles, which can be the same person or two different people:

|  | **App owner** (publishes the app) | **Folder owner** (owns the receipts) |
| --- | --- | --- |
| **Needs** | A Microsoft Entra directory + GitHub Pages (or any static HTTPS host) | A OneDrive with the `scontrini` folder |
| **Does** | Registers the app with Microsoft, publishes it, sends the URL to the folder owner | Shares the folder, sends invite links |
| **Access to receipts** | **None.** Files go straight from each phone to the folder owner's OneDrive | Full |

The app owner never needs access to the folder, and the folder owner never touches the code. The client ID compiled into the build is public, not a secret.

### 1. App owner: register the app with Microsoft (free)

A plain personal Microsoft account can no longer create app registrations on its own—you need a Microsoft Entra **directory (tenant)**. Your group's Microsoft 365 tenant works, or you can create one for free via an Azure free account.

1. Sign up at [https://azure.microsoft.com/free](https://azure.microsoft.com/free), then go to [https://entra.microsoft.com](https://entra.microsoft.com) → *Applications* → *App registrations* → **New registration**.
2. Name: `Scountrini`. Supported account types: **"Accounts in any organizational directory and personal Microsoft accounts"**.
3. Redirect URI: platform **Single-page application (SPA)**, set to your published URL **with the trailing slash** (e.g. `https://<user>.github.io/scountrini/`). Add `http://localhost:5173/` for local development.
4. Under *API permissions*, add the Microsoft Graph **delegated** permissions `User.Read` and `Files.ReadWrite.All`. Each user consents for themselves on first sign-in; the app only ever acts as the signed-in user.
5. Copy the **Application (client) ID**.

Users will see the app listed as an *unverified publisher* on the consent screen. Personal Microsoft accounts can still consent; work/school tenants may require an admin to approve it once, or you can complete [publisher verification](https://learn.microsoft.com/entra/identity-platform/publisher-verification-overview).

### 2. App owner: build and publish

Requires **Node.js 24 LTS** (or 22.12+); see `.nvmrc`. Odd-numbered Node versions such as 23 are rejected by `npm install`.

```sh
cp .env.example .env.local    # set VITE_MS_CLIENT_ID=<client id>
npm install
npm run dev                   # http://localhost:5173

```

Any static HTTPS host works (HTTPS is required for the camera and service worker), and the build uses relative paths so it can live under any sub-path as long as the exact URL is registered as a redirect URI.

* **GitHub Pages** (`.github/workflows/deploy.yml` is included):
1. In the repository, go to *Settings → Pages → Source: **GitHub Actions***.
2. Go to *Settings → Secrets and variables → Actions → **Secrets** → **New repository secret*** and add `VITE_MS_CLIENT_ID` with the Application (client) ID. It must be a **repository** secret—an environment secret (such as on `github-pages`) is not visible to the build job.
3. Trigger a build by pushing to `main` or running *Actions → Deploy to GitHub Pages → Run workflow*.


* **Manual deploy:** run `npm run build` and upload `dist/`.

The client ID is not confidential—it ships in the compiled JavaScript, and the app is a public SPA client protected by PKCE and registered redirect URIs. Keeping it in a secret simply keeps it out of git and lets you change it without a commit.

*Optional:* if the deployment serves a single group, set `VITE_SHARE_URL` to the folder owner's sharing link so the plain app URL pre-fills the folder automatically.

### 3. Folder owner: share the folder and invite people

In OneDrive, open **Share** → *link settings* on the `scontrini` folder, keep **Can edit**, and choose who can use the link:

|  | **Specific people** (recommended) | **Anyone with the link** |
| --- | --- | --- |
| **Who can upload** | Only the addresses you add | Anyone holding the link, signed in with any Microsoft account |
| **Adding someone** | Add their address in OneDrive, then send the invite | Just send the invite |
| **Removing someone** | Remove their address; access ends immediately | Delete the link and send a new one to everyone |
| **If the link leaks** | Useless to others | Anyone with it can modify or delete the folder |

In both cases, **everyone signs in with their own Microsoft account** (the OneDrive API requires a signed-in user even for "anyone" links).

1. With *Specific people*, add the exact Microsoft account address each leader signs in with.
2. Open the app, paste the sharing link, and tap *Collega cartella* (or choose *"La cartella è nel mio OneDrive"* if you will upload receipts yourself).
3. Go to *Impostazioni → Invita qualcuno* to share an **invite link** via WhatsApp or the system share sheet. Anyone already set up can forward invites the same way.
4. Recipients open the invite with the folder link pre-filled, tap *Collega cartella*, sign in, and are ready to go. (Without the app, an invite is just `<app URL>?cartella=<URL-encoded sharing link>`.)

#### Access errors

If someone signs in with an account that doesn't have permission on the folder, Scountrini detects it during setup, device checks, or failed uploads and opens a **Non hai accesso** screen showing their signed-in address, a **Richiedi accesso su OneDrive** button (which opens OneDrive's own request form, since Microsoft Graph has no API to request access on a user's behalf), and **Cambia account**.

---

## Excel expense log

Each archived receipt queues a row in `Spese YYYY-YYYY.xlsx` inside its associative year folder, with one worksheet per branch (`LC`, `EG`, `RS`, `GRUPPO`, `CDG`). It is a working list to review saved expenses—not official accounting (no income, balances, or refunds). It inherits the folder's sharing permissions, so no extra setup is needed.

* Updates use Microsoft Graph upload sessions with `If-Match` and conflict retries; a locked workbook (`423`) stays queued until free.
* `Scountrini-spese.json` in the year folder stores the workbook ID so devices keep updating it even if the file is renamed. Keep both files together in the year folder; moving or deleting the workbook pauses updates until restored.
* Each sheet contains one Excel table with a positive amount per receipt and two hidden ID columns for duplicate detection. Keep the original sheet names, headings, and hidden IDs, and leave the Excel totals row off. Scountrini extends the table by one row as needed and stops rather than overwriting data below it.

---

## Platform notes and limits

* **24-hour SPA token limit:** Microsoft caps SPA refresh tokens at 24 hours. The app renews silently when possible; otherwise an *"Accesso scaduto → Accedi"* banner appears and one tap resumes the queue without losing anything.
* **iPhone storage:** Install the app to the Home Screen first (*Share → Add to Home Screen*). Safari may evict local data (including queued receipts) after 7 days of inactivity, and installed PWAs have separate storage from Safari—so iOS setup offers an install-first box with *Copia il link della cartella* and an *Incolla* button inside the installed app.
* **Foreground uploads:** Uploads run while the app is open (on launch, on reconnect, and every 45 seconds), as browsers don't support reliable background uploads with Microsoft tokens.
* **Browser pickers:** Each browser only shows pickers it can actually distinguish (for instance, Firefox for Android shows a single *Aggiungi foto* button since it opens the same chooser for camera and gallery).
* **WebP on Safari:** Because Safari can't encode WebP from canvas, a WebAssembly encoder loads on demand, falling back to JPEG with identical metadata if needed.
* **Resolution caps:** Individual photos cap at 4000 px on the long side and final stitched images at 16 Mpx / 16 000 px per side (iOS canvas and WebP limits), keeping receipt text sharp.
* **OneDrive for Business:** External users must be invited as guests of the tenant. Scountrini signs in against the tenant inferred from the folder link (`contoso-my.sharepoint.com` → `contoso.onmicrosoft.com`). If user consent is blocked, an admin must approve the app once.

---

## Under the hood

### Image pipeline and duplicate check

* **Corner detection (`scanic`):** Loads the DocCornerNet ML model in the background at startup, falling back to classical edge detection while loading or on low-confidence detections.
* **Stitching:** ORB feature matching + RANSAC similarity transform + maximum spanning tree (so photo order doesn't matter), followed by dynamic programming to find a seam where frames agree and avoid text, with soft blending.
* **Metadata:** Writes EXIF (including Windows *Title/Comments/Author/Tags*) and custom Italian XMP fields (`Esercente`, `DataOperazione`, `Importo`, `Branca`, `AnnoAssociativo`, `Compilatore`, `AccountMicrosoft`, `Dispositivo`, `Posizione`, `NumeroFoto`, `Composizione`, `IdDocumento`, …) plus GPS.
* **Conflict check:** On a filename collision, the app downloads the existing file and compares image data only (ignoring metadata). Identical image = previously uploaded; different image = queued under *Da controllare* with options to mark as duplicate, edit date/time/merchant, or upload as `-2`, `-3`, …

### How Italian OCR parsing works

Tesseract runs locally with the Italian model. `src/ocr/layout.js` reconstructs printed lines from bounding-box heights so columns align back with their labels, then `src/ocr/receipt-parser.js` parses the layout of the Italian *documento commerciale* (post-2020 *registratore telematico*):

* **Date and time:** Scores all detected dates, favouring those followed by a time, near `DOCUMENTO N.`, or after `data`/`del`. Drops future dates, down-ranks dates older than 6 years, and fixes common OCR slips (`O` → `0`, trailing `)` → `0`).
* **Total:** Ranks amounts by label (`TOTALE COMPLESSIVO` / `TOTALE EURO` → `TOTALE` → cash minus change → electronic payment → cash handed over), ignoring subtotals, discounts, `DI CUI IVA`, change, and item counts, and handling amounts wrapped onto the next line. If a candidate matches the **sum of line items** above the total, it overrides the ranking (catching misreads like `69,00` → `89,00`).
* **Merchant:** Looks in the header (before address, P.IVA, or `documento commerciale`), skipping legal owner lines (`sas di…`, `snc di…`). Priority order:
1. Previously saved name for the same **P.IVA** (validated via check digit—recognises shops even when their name is a logo).
2. A previously used merchant name appearing in the header.
3. The tallest header line (plus the next line if equally tall), using layout heights.
4. Fallback to the first header line, deprioritising legal forms (`S.r.l.`, `snc`, …).
Printed websites or emails also repair common article slips (e.g. `Trattoria I Gabbiano` → `Trattoria Il Gabbiano` via `trattoriailgabbiano.it`).



Each parsing rule is covered in `tests/receipt-parser.test.js`—add a test with the raw OCR text whenever a receipt parses wrong.

### Design and accessibility

* **AGESCI 2016 palette:** Viola AGESCI (`#462678`), sand neutrals, and branch indicator dots (L/C `#FDC500`, E/G `#21A067`, R/S `#E74030`), all meeting WCAG 2.2 AA (4.5:1 text, 3:1 control outlines) in both light and dark themes (auto/light/dark applied before first paint).
* **Adaptive Material 3 layout:** Bottom navigation on phones (< 600 px), navigation rail on tablets/desktop, and two-column views from 1024 px.
* **Usability:** 44–48 px touch targets, system fonts (Roboto on Android, SF on iOS) scaled in `rem` for Dynamic Type / system font scaling, predictable back-gesture stack (close overlay → return to *Nuovo* → exit), visible focus rings, `prefers-reduced-motion`, forced-colours support, and screen-reader labels with `aria-current`.

---

## Development

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start Vite dev server |
| `npm run build` | Production build into `dist/` (manifest, icons, Workbox service worker) |
| `npm run preview` | Serve `dist/` locally |
| `npm test` | Unit tests (dates/associative year, naming, OCR parser, EXIF/XMP, WebP muxing) |
| `npm run test:e2e` | Headless Chrome smoke test of the real image pipeline (`E2E_OUT=<dir>` saves output images) |
| `npm run lint` / `npm run format` | ESLint / Prettier |

### Project structure

```text
index.html                 view markup (Italian UI)
src/
  main.js                  bootstrap and view routing
  pwa.js                   service worker registration and install prompt
  config.js                branches, limits, quality, Microsoft scopes
  core/                    pure logic: dates/associative year, branches, naming, settings, device
  storage/db.js            IndexedDB: upload queue/log and active draft
  cloud/                   MSAL auth, Graph client, folder/invites, upload queue, Excel updates
  imaging/                 OpenCV loader, detection, perspective, enhancement, stitching, encoding
  metadata/                EXIF/XMP read-write, WebP/JPEG container muxing, Italian fields
  ocr/                     Tesseract wrapper, layout reconstruction, receipt parser
  document/                page processing (photo → crop → enhance) and job archiving
  ui/                      views (setup, composer, log, settings), scanner, corner editor, viewer,
                           status bar, device checklist, access request, pickers, dialogs
  styles/                  tokens (light/dark), base, components, layout, views, overlays
  sw/sw.js                 Workbox service worker (precache + offline)
public/icon.svg            source icon (all PNG/ICO sizes generated at build)
tests/                     unit tests (Vitest) + e2e/ (puppeteer-core)

```

### Dependencies

All dependencies are pinned in `package-lock.json`; no third-party code is vendored into `src/`.

* **Bundled by Vite:** MSAL, `scanic`, and the WebP encoder (`tesseract.js` loads on demand).
* **PWA (`vite-plugin-pwa`):** Manifest, icons generated from `public/icon.svg`, and the Workbox service worker with update prompts.
* **Static assets (`vite-plugin-static-copy`):** OpenCV.js, `scanic`'s ML model and ONNX runtime (`scanic-ml`), and the Tesseract worker, cores, and Italian model are copied from `node_modules` (see `vite.config.js`), cached offline, and updated via npm.
* **Install scripts:** npm 11 runs only scripts listed in `allowScripts` in `package.json` (currently only `esbuild`; `tesseract.js` only prints a funding notice).