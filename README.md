# ÉCHO — Wear Your Own Story

A refined coming-soon brand site for **ÉCHO**, a new Indian fashion house. On first open, every visitor is greeted by the supplied ÉCHO poster in a full-screen invitation, then steps into the story, the ethos, a Chapter 01 waitlist and share tools.

Built with a small zero-framework Node.js HTTP server + a static, self-hosted-font editorial site. The same server also powers the **ÉCHO Employee** staff Android app (API under `/api/employee/*`, download page at `/employee-app`).

> **Live website (always on):** **https://echo-fashion.onrender.com**
> Hosted on Render's free plan from the public GitHub repo **https://github.com/shubhmittal120810-pixel/echo-fashion**. Closing the laptop no longer stops the site. Waitlist signups are stored durably in a free **Neon Postgres** database (project `echo-waitlist`, Oregon), so they survive restarts and redeploys. The only free-plan caveat left: Render sleeps after ~15 minutes without visitors, so the next visit may take ~30–60 seconds to wake. For a temporary laptop-hosted preview, double-click `START-PUBLIC.bat`.

### ÉCHO Employee Android app (staff only)

- **Download page:** **https://echo-fashion.onrender.com/employee-app** (APK button, QR code, version, checksum, install steps)
- **Stable APK link:** **https://github.com/shubhmittal120810-pixel/echo-fashion/releases/latest/download/echo-employee.apk**
- **App source:** [`mobile/`](mobile/) — React Native + Expo (SDK 58) Android app, package `com.echofashion.employee`
- **Backend:** [`lib/employee/`](lib/employee/) — staff auth/RBAC, attendance & leave, inventory, orders, tasks, notifications, announcements, admin, all stored in Neon tables prefixed `echo_`
- **Roles:** 86 roles in **12 influence tiers and 12 departments**, built from the ÉCHO organisational hierarchy (Board of Directors → Founder/Owner → CEO → C-Suite COO/CFO/CTO/CCO/CMO/CHRO/CPO/CSO/CLO/CDO → EVPs/Presidents → Directors/HODs → Department Managers → Team Leaders → Senior/Professionals/Junior Professionals → Interns/Support). Covers every fashion-house function (design, production, quality, merchandising, buying, styling, retail, e-commerce, logistics, creative, PR, makeup) plus corporate and technology roles such as **Technology Sales Executive**, Software Engineer, Data Scientist, Finance Manager, HR Manager, Legal Counsel and R&D Manager. **Higher positions inherit and can operate every lower position**; Owner accounts remain exclusively manageable by the Owner. See [`docs/EMPLOYEE_APP.md`](docs/EMPLOYEE_APP.md#1-roles-hierarchy-and-permissions) for the full catalogue and permission matrix.
- **Full guide:** [`docs/EMPLOYEE_APP.md`](docs/EMPLOYEE_APP.md) — roles & permissions, security model, environment variables, API summary, APK release checklist and manual handover steps.

Staff accounts are created inside the app by the Owner or any administrator with `employees.manage` (HR Manager, Directors/HODs, C-Suite, CEO, Board); Owner accounts remain exclusively manageable by Owners. There is no public sign-up. The customer website, waitlist API and `waitlist` table are untouched.

### Open it on any other PC (no setup)

- **Single portable file:** [`ECHO-standalone.html`](ECHO-standalone.html) — every style, script, font and the poster are embedded inside this one file. Copy it to any PC and double-click it; it opens in Chrome/Edge/Firefox with no Node, server or internet. It shows the full site and poster opening; the waitlist explains it needs the live site, and share buttons copy a ready-to-send message. A copy also sits at `C:\Users\Dell\Desktop\jarvis\ECHO-standalone.html`. Rebuild after edits with `npm run build:standalone`.
- **Full site in one ZIP:** `C:\Users\Dell\Desktop\jarvis\ECHO-website-portable.zip` — unzip anywhere. On a PC with Node.js installed, double-click `START-ECHO.bat` (or run `npm start`) to get the complete site with working waitlist at `http://localhost:3001`. Without Node, open `ECHO-standalone.html` inside it.

---

## Run it locally

```powershell
cd C:\Users\Dell\Desktop\jarvis\echo-fashion
npm start
# → http://localhost:3001
```

- **Node 18+** required. The only runtime dependencies are `@neondatabase/serverless` (Postgres waitlist + employee data) and `qrcode` (employee app QR code); run `npm install` once if `node_modules` is missing.
- Default port **3001** (the existing `echo-app` uses 3000). Override with `PORT=…`.

### Temporary public link (laptop must stay on)

Double-click **`START-PUBLIC.bat`** in the project folder. It starts the local server, opens the browser and launches a Cloudflare quick tunnel (downloading `cloudflared` automatically if missing), then prints a `https://….trycloudflare.com` address. Keep both windows open and the laptop awake.

A quick tunnel is **not permanent**: if the laptop sleeps/closes, the server is restarted, or the tunnel stops, the old link dies (Cloudflare **Error 1033**) and a new run produces a different random address. Do not submit it to Google.

---

## Keep it online when your laptop is off

A website has to live on an always-on computer (a cloud host), not on a laptop that gets closed.

**Status: deployed on Render — https://echo-fashion.onrender.com** (service `echo-fashion`, workspace "My Workspace", region Oregon, free plan; deployed by CLI — see the auto-deploy note below). `PUBLIC_URL` is set to `https://echo-fashion.onrender.com`, so canonical/OG/robots/sitemap URLs use that address. `DATABASE_URL` points to the free Neon Postgres project `echo-waitlist` (Oregon); the `waitlist` table is created automatically on first use. No custom domain has been purchased yet — the site runs on the `onrender.com` address.

To update the live site later:

```powershell
cd C:\Users\Dell\Desktop\jarvis\echo-fashion
git add .
git commit -m "Describe your change"
git push
.\.tools\render\extracted\render.exe deploys create srv-dcmiv3ss728c7392ug9g --confirm
```

**Auto-deploy note:** this service was created through the Render CLI from the public GitHub URL, and in testing a `git push` alone did **not** trigger a deploy — the manual `deploys create` step above did. To enable push-to-deploy, open the service in the Render Dashboard → Settings → Build & Deploy and connect the GitHub repository, or click **Manual Deploy → Deploy latest commit**. (If the Render CLI is not downloaded, use the dashboard button.)

**Keep-alive (free):** Render's free plan sleeps after ~15 minutes without traffic, which can make Google's live checks time out. The `.github/workflows/keepalive.yml` GitHub Action pings `/api/health` and `/robots.txt` every 5 minutes so the service stays warm (24/7 uses ~744 of Render's 750 free instance-hours/month). You can also trigger it manually from the repo's **Actions** tab. GitHub may pause scheduled workflows after 60 days without repository activity; push any commit or re-enable the workflow if that happens.

### Option A — Render (redeploy / recreate from scratch)

1. **Put the project on GitHub.** Create a free GitHub account/empty repository, then upload the contents of this `echo-fashion` folder (or push via Git). Keep `render.yaml` in the repository root.
2. **Create the web service.** Go to [render.com](https://render.com) → sign in → **New → Blueprint** → connect the repository. Render reads `render.yaml` automatically (Node runtime, `npm start`, health check `/api/health`). Alternatively choose **New → Web Service** with Build command `npm install`, Start command `npm start`.
3. **Set `PUBLIC_URL`.** In the service's **Environment** tab add `PUBLIC_URL = https://<your-service>.onrender.com` (Render shows the exact URL after the first deploy; use your custom domain instead if you have one). Save/redeploy so canonical, OG, robots and sitemap URLs point to the live address.
4. **Wait for the first deploy**, then open `https://<your-service>.onrender.com`. The laptop can now be shut down — the site stays online.
5. **Optional custom domain / search:** add your domain in Render's Settings → Custom Domains and follow the DNS instructions; then submit `https://yourdomain.com/sitemap.xml` in Google Search Console / Bing Webmaster Tools.

**Free-plan caveats (important):**
- A free Render web service **sleeps after ~15 minutes of inactivity**; the next visitor waits ~30–60 seconds while it wakes. The site and waitlist are unaffected.
- Render's free filesystem is **temporary**, which is why production does **not** use `data/waitlist.json`: when `DATABASE_URL` is set, signups go to Neon Postgres. Create a free Neon project (for example with `npx neonctl projects create --name echo-waitlist --region-id aws-us-west-2`), copy its pooled connection string into Render's `DATABASE_URL` env var, and redeploy. Without `DATABASE_URL` the server falls back to the local JSON file for development/offline use.

### Option B — Docker / VPS / Railway / Fly.io

```powershell
docker build -t echo-fashion .
docker run -d --name echo -p 3001:3001 -v echo-data:/app/data `
  -e PUBLIC_URL=https://yourdomain.com echo-fashion
```

Put Caddy/Nginx or the platform's HTTPS in front of port `3001`. The named volume `echo-data` keeps `data/waitlist.json` across restarts. On any Node host (Railway, Fly.io, VPS) set the start command to `npm start`, health check `/api/health`, and `PUBLIC_URL` to your live origin.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `PUBLIC_URL` | derived from request headers | Fixed public origin for canonical/OG/robots/sitemap |
| `DATABASE_URL` | — (unset) | Neon Postgres connection string; when set, waitlist signups are stored in Postgres (used in production) |
| `ECHO_WAITLIST_FILE` | `data/waitlist.json` | Local JSON file used only when `DATABASE_URL` is unset |

ÉCHO Employee adds further optional variables (`ECHO_OWNER_ID`, `ECHO_OWNER_NAME`, `ECHO_OWNER_PASSWORD`, `ECHO_SESSION_HOURS`, `ECHO_SHIFT_START`, `ECHO_LATE_GRACE_MINUTES`, `ECHO_APP_VERSION`, `ECHO_APK_URL`, `ECHO_APK_SHA256`, `ECHO_APK_SIZE_BYTES`, `ECHO_APK_UPDATED_AT`, `ECHO_DB_SCHEMA`). See [`docs/EMPLOYEE_APP.md`](docs/EMPLOYEE_APP.md#4-environment-variables) for defaults and usage.

The server derives `https://` and the public host from `X-Forwarded-Proto` / `X-Forwarded-Host`, so social previews work correctly behind Cloudflare tunnels and normal reverse proxies without extra config.

---

## What's inside

```
echo-fashion/
├─ server.js                  # HTTP server: website, waitlist API, SEO + mounts employee app
├─ lib/employee/              # ÉCHO Employee backend: auth/RBAC, attendance, inventory, orders, tasks, content, download page
├─ mobile/                    # ÉCHO Employee Android app (Expo SDK 58 + React Native, separate project)
├─ docs/EMPLOYEE_APP.md       # Employee app guide: roles, env vars, API, APK release, handover
├─ public/
│  ├─ index.html              # landing page, poster opening overlay, share/OG meta
│  ├─ employee-app.css        # styles for the /employee-app download page
│  ├─ site.webmanifest
│  └─ assets/
│     ├─ css/style.css        # full design system + responsive layout
│     ├─ js/app.js            # opening, menu, lightbox, reveals, waitlist, share
│     ├─ fonts/               # self-hosted Bodoni Moda + Manrope (woff2)
│     └─ img/                 # supplied poster, generated OG card, favicons/icons
├─ data/waitlist.json         # signups (created on first signup, gitignored)
├─ scripts/                   # waitlist CSV export, IndexNow ping, OG/icon build templates
├─ test/server.test.js        # website + waitlist test suite (node --test)
├─ test/employee.test.js      # Employee API integration suite (real Neon, temp schema)
├─ publicity/                 # ready-to-post launch kit + share assets
└─ .tools/                    # local cloudflared/render binaries (gitignored)
```

### Routes

| Route | Purpose |
| --- | --- |
| `GET /` | Landing page (site URL injected into canonical/OG/Twitter tags) |
| `POST /api/waitlist` | `{ "email": "…" }` → validates, normalises, dedupes, stores |
| `GET /api/health` | Health check |
| `GET /robots.txt`, `GET /sitemap.xml` | Dynamic SEO files with the live origin |
| `GET /employee-app` | ÉCHO Employee download page (APK button, QR code, install steps) |
| `GET /employee-app/qr.png`, `/employee-app/qr.svg` | QR code encoding the exact APK URL |
| `GET /employee-app/download` | `302` redirect to the latest GitHub release APK |
| `/api/employee/*` | Staff API: auth/RBAC, attendance, leave, inventory, orders, tasks, notifications, announcements, admin |

Security/performance built in: strict CSP, `X-Content-Type-Options`, `X-Frame-Options: DENY`, referrer/permissions policies, path-traversal protection, gzip for text assets, long-lived caching for images/fonts, JSON body size limit (8 KB), honeypot field, per-IP rate limiting (20 attempts / 10 min using `CF-Connecting-IP` / first `X-Forwarded-For`), atomic JSON writes, HTML escaping.

---

## Opening poster behaviour

- `#opening` is a full-screen dialog layered above the page and loads the actual supplied poster first (`/assets/img/echo-poster.jpg`, byte-identical to the supplied image).
- `#page` is `inert` and scroll-locked until the visitor presses **Step inside** (or `Escape`).
- The overlay is shown on **every** visit — it is not dismissed permanently via storage.
- `<noscript>` hides the overlay so the page is still usable without JavaScript.
- Reduced-motion preferences are respected; focus moves to the hero heading after entry.

---

## Waitlist

**Production (live site): Neon Postgres.** When `DATABASE_URL` is set, the server stores signups in the `waitlist` table (created automatically):

```sql
CREATE TABLE IF NOT EXISTS waitlist (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source TEXT NOT NULL DEFAULT 'website'
);
```

- Duplicate emails are rejected atomically with `ON CONFLICT (email) DO NOTHING` and answered with `200 duplicate: true`.
- Signups survive Render restarts, redeploys and sleep/wake cycles.
- The database is private; only the Render service's `DATABASE_URL` can reach it. The connection string lives in Render's Environment settings and in the Neon CLI's local login — never commit it.

Export production signups to CSV (set `DATABASE_URL` in your shell first, e.g. by copying it from the Render dashboard or `neonctl connection-string --project-id ancient-field-31829785 --pooled`):

```powershell
$env:DATABASE_URL = "<neon pooled connection string>"
npm run export:waitlist
# → data/waitlist.csv  (email, joined_at, source)
```

**Local/development fallback:** without `DATABASE_URL`, signups are stored in `data/waitlist.json` with the same API; tests use this path.

No emails are sent automatically; the site honestly promises only "first word when the first invitation is ready". Because there is no email-sending tool connected yet, check signups by exporting or viewing the Neon `waitlist` table.

---

## Search engines and discovery

- **Bing, Yandex, Seznam, Naver (IndexNow):** a verification key is published at `public/2750879e2479142badbf73150845b53e.txt` → `https://echo-fashion.onrender.com/2750879e2479142badbf73150845b53e.txt`. After content changes, notify engines with:

  ```powershell
  npm run index:now
  ```

  This posts the home page and OG image to `api.indexnow.org` (HTTP 200/202 means accepted). It was run once for the launch and again after this update.
- **Google:** Google does not use IndexNow. Submit `https://echo-fashion.onrender.com/sitemap.xml` in [Google Search Console](https://search.google.com/search-console) using the user's Google account — this step needs a browser sign-in. Bing Webmaster Tools can also be used for sitemap diagnostics.
- **Speed up indexing:** add the live link to the Instagram bio, story link sticker and posts (use the captions in `publicity/launch-kit.md`), and share it in WhatsApp/other public profiles. Google typically takes days to weeks to index a new site.
- **Custom domain:** not purchased yet. When ready, buy a domain, add it in Render → Settings → Custom Domains, update `PUBLIC_URL` to that domain, redeploy, then submit the new sitemap in Search Console and re-run `npm run index:now`.

---

## Tests

```powershell
npm test
```

Covers templating + forwarded host/proto, static assets, traversal protection, health/robots/sitemap, waitlist validation, storage, dedupe, honeypot, malformed/oversized requests and rate limiting (7 tests), plus the ÉCHO Employee API integration suite (15 tests) when `DATABASE_URL` is set — it runs against a temporary Neon schema and drops it afterwards; without `DATABASE_URL` those tests are skipped. See [`docs/EMPLOYEE_APP.md`](docs/EMPLOYEE_APP.md#8-tests).

---

## Publicising ÉCHO

- **Share preview:** `public/assets/img/og-cover.jpg` (1200×630) is wired into Open Graph + Twitter/X cards so the link unfurls with a branded poster card.
- **On-site sharing:** WhatsApp, native share sheet (falls back to copy-link) and copy-link buttons with a toast confirmation.
- **Ready-to-post copy, hashtags, bio text and an outreach checklist:** see [`publicity/launch-kit.md`](publicity/launch-kit.md).
- Quick share link (after going live): `https://wa.me/?text=<encoded message + live URL>`.

No fake launch date, price, address, phone number, founder or email inbox is claimed anywhere; the only public contact channel is the brand Instagram handle **@écho.fashion.india** ([instagram.com/echo.fashion.india](https://www.instagram.com/echo.fashion.india/)) and the waitlist.

---

## Editing quick reference

| Change | Edit |
| --- | --- |
| Colours / type / spacing | `public/assets/css/style.css` (`:root` variables at top) |
| Copy or sections | `public/index.html` |
| Interactions | `public/assets/js/app.js` |
| Meta description / OG text | `public/index.html` `<head>` |
| Share card image | replace `public/assets/img/og-cover.jpg` (1200×630 recommended) |
| Poster | replace `public/assets/img/echo-poster.jpg` (keep same filename) and rebuild OG from `scripts/og-cover.html` if needed |
| Public URL | `PUBLIC_URL` env var, or rely on forwarded headers |
