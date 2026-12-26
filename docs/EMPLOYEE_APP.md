# ÉCHO Employee — Android app, API & operations guide

ÉCHO Employee is the staff-only Android app for the ÉCHO fashion house. It is a real native
Android application built with **React Native + Expo (SDK 58)** and distributed as a direct
APK — not a website wrapper. The customer-facing site, waitlist API, Render service and the
`waitlist` table are unchanged.

| Piece | Where |
| --- | --- |
| Backend API (zero-framework Node HTTP, mounted into `server.js`) | `lib/employee/` → `/api/employee/*` |
| Public download page, QR code and APK redirect | `/employee-app`, `/employee-app/qr.png`, `/employee-app/qr.svg`, `/employee-app/download` |
| Android app source (separate Expo project) | `mobile/` |
| Download page stylesheet | `public/employee-app.css` |
| Backend integration tests | `test/employee.test.js` |
| Root optional config (Express-style local project, not required by Render) | `app.json` |

Live endpoints:

- Download page: **https://echo-fashion.onrender.com/employee-app**
- Stable APK URL: **https://github.com/shubhmittal120810-pixel/echo-fashion/releases/latest/download/echo-employee.apk**
- API base: **https://echo-fashion.onrender.com/api/employee**

---

## 1. Roles and permissions

There is **no public registration**. The Owner creates every account from the app. Permissions
are resolved on the server for every request; the mobile app only hides what a role cannot use.

| Capability | Owner | Manager | Sales | Inventory |
| --- | :-: | :-: | :-: | :-: |
| Dashboard, own attendance clock in/out, own leave requests, own tasks, notifications, announcements board | ✓ | ✓ | ✓ | ✓ |
| Orders: view, create, update status | ✓ | ✓ | ✓ | — |
| Orders: unmasked customer PII + order statistics | ✓ | ✓ | — | — |
| Inventory: view products, request stock updates, report damage | ✓ | ✓ | — | ✓ |
| Inventory: adjust stock, create/edit products, approve stock/damage requests | ✓ | ✓ | — | — |
| Tasks: create/assign tasks, view all tasks, cancel tasks | ✓ | ✓ | — | — |
| Attendance: team roster + any employee's monthly record | ✓ | ✓ | — | — |
| Leave: approve/reject team requests | ✓ | ✓ | — | — |
| Employees: view directory | ✓ | ✓ | — | — |
| Admin overview, activity log, download page data | ✓ | ✓ | — | — |
| Employees: add, edit, change roles, deactivate, reset password | ✓ | — | — | — |
| Announcements: publish / archive | ✓ | — | — | — |
| Password reset requests: view and issue one-time codes | ✓ | — | — | — |

Guard rails enforced server-side:

- No user can approve their own leave, stock-update request or damage report.
- The last active Owner cannot be deactivated or demoted; an Owner cannot deactivate or demote themselves.
- Changing a role or deactivating an account ends all of that employee's sessions immediately.
- New accounts and admin-reset passwords are flagged **must change password**; until a new password is
  chosen the API only allows `/auth/me`, `/auth/change-password` and `/auth/logout`.
- Sales and Inventory never receive full customer PII or order statistics; owner/manager responses
  contain the real customer details (`orders.pii`).

---

## 2. Sign-in, sessions and password recovery

- **Sign in:** Employee ID + password. Employee IDs are case-insensitive (`ECHO-0001`).
- **Passwords:** hashed with Node's `crypto.scrypt` (`N=16384, r=8, p=1`, random 16-byte salt).
  Policy: 8–128 characters with at least one letter and one number.
- **Sessions:** opaque 32-byte base64url tokens. Only a SHA-256 hash is stored (`echo_sessions`).
  Default lifetime **12 hours** (`ECHO_SESSION_HOURS`). The device stores the token in
  `expo-secure-store` (Android Keystore–backed). Any `401` signs the app out cleanly.
- **Forgot password (no email required):**
  1. Employee taps *Forgot password* on the sign-in screen and submits their Employee ID. This
     creates a `pending` record in `echo_password_reset_requests` and notifies the Owner(s). The
     response is always the same, so it never reveals whether an ID exists.
  2. The Owner opens **More → Password reset requests** and issues a **10-character one-time code**
     valid for 30 minutes. Only the code's hash is stored.
     Alternatively the Owner can issue a temporary password from **Employees → employee → Issue
     temporary password**.
  3. The employee taps *I already have a code*, enters the code and a new password. All old sessions
     are revoked and the request is closed.
- **Rate limiting:** in-memory limiters protect login, forgot-password, reset-password and other
  sensitive endpoints per client IP.
- **Login timing:** unknown Employee IDs still run a scrypt comparison so response time does not
  reveal which IDs exist.

### Owner bootstrap

When the employee tables are empty, the first request to `/api/employee/*` lazily creates the
schema and one Owner account from:

- `ECHO_OWNER_ID` (default `ECHO-0001`)
- `ECHO_OWNER_NAME` (default `ÉCHO Owner`)
- `ECHO_OWNER_PASSWORD` (required for bootstrap; 8–128 chars, letter + number)

The Owner is created with `must_change_password = true`, so the temporary password from the
environment only works once for the first sign-in — the Owner must pick a personal password
immediately. Remove `ECHO_OWNER_PASSWORD` from Render after the first successful sign-in if you
want it gone from the environment. Bootstrap **only runs when no employee exists**; changing the
env vars later does not reset an existing account.

---

## 3. Database (Neon Postgres)

Uses the existing Neon project (`echo-waitlist`, `DATABASE_URL` already configured on Render)
through `@neondatabase/serverless`. All employee tables are prefixed `echo_` and live in schema
`public` by default (`ECHO_DB_SCHEMA` overrides it — used by tests with a temporary schema).
Tables are created automatically and idempotently on the first employee API request:

`echo_employees`, `echo_sessions`, `echo_password_reset_requests`, `echo_attendance`,
`echo_leave_requests`, `echo_products`, `echo_product_variants`, `echo_stock_requests`,
`echo_damage_reports`, `echo_orders`, `echo_order_items`, `echo_tasks`, `echo_notifications`,
`echo_announcements`, `echo_activity_log`.

The customer website's `waitlist` table is not touched. If `DATABASE_URL` is missing, employee
endpoints answer `503 EMPLOYEE_DB_NOT_CONFIGURED` while the rest of the site keeps working.

---

## 4. Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | — | Already set on Render (Neon pooled connection string). Required for employee features. |
| `PUBLIC_URL` | derived from request | Already set to `https://echo-fashion.onrender.com`; used for canonical/OG and QR/page URLs. |
| `ECHO_DB_SCHEMA` | `public` | Schema for `echo_*` tables. Leave unset in production. |
| `ECHO_OWNER_ID` | `ECHO-0001` | Employee ID of the bootstrap Owner. |
| `ECHO_OWNER_NAME` | `ÉCHO Owner` | Display name of the bootstrap Owner. |
| `ECHO_OWNER_PASSWORD` | — | Temporary password used only to create the first Owner; must satisfy the password policy. |
| `ECHO_SESSION_HOURS` | `12` | Session lifetime in hours (1–720). |
| `ECHO_SHIFT_START` | `10:00` | Shift start in IST (`HH:MM`, 24-hour). Clock-ins after start + grace count as late. |
| `ECHO_LATE_GRACE_MINUTES` | `10` | Grace period for late marking (0–120). |
| `ECHO_APP_VERSION` | `mobile/app.json` version (`1.0.0`) | Version shown on the download page and in the app's download screen. |
| `ECHO_APK_URL` | GitHub latest-release URL of `echo-employee.apk` | Stable HTTPS APK link. The QR code encodes exactly this URL. |
| `ECHO_APK_SHA256` | — | Lowercase SHA-256 of the published APK, shown for verification. |
| `ECHO_APK_SIZE_BYTES` | — | APK size in bytes, shown as e.g. "72.4 MB". |
| `ECHO_APK_UPDATED_AT` | — | ISO timestamp of the release, shown as an IST date. |

Nothing secret is embedded in the Android app. The only build-time value is the public API base
URL (`EXPO_PUBLIC_API_URL`, configured in `mobile/eas.json`).

---

## 5. Backend API summary

All endpoints are JSON under `/api/employee`. Authenticated calls send
`Authorization: Bearer <token>`.

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/login`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET /auth/me`, `POST /auth/change-password`, `POST /auth/logout` |
| Dashboard | `GET /dashboard` |
| Attendance | `GET /attendance/today`, `POST /attendance/clock-in`, `POST /attendance/clock-out`, `GET /attendance/summary?month=YYYY-MM`, `GET /attendance/team?date=YYYY-MM-DD`, `GET /attendance/records?employeeId=&month=` |
| Leave | `GET /leave/mine`, `POST /leave`, `POST /leave/:id/cancel`, `GET /leave/team`, `POST /leave/:id/decision` |
| Inventory | `GET/POST /inventory/products`, `GET/PATCH /inventory/products/:id`, `POST /inventory/products/:id/variants`, `PATCH /inventory/variants/:id`, `GET/POST /inventory/stock-requests`, `POST /inventory/stock-requests/:id/decision`, `GET/POST /inventory/damage-reports`, `POST /inventory/damage-reports/:id/decision` |
| Orders | `GET /orders`, `GET /orders/stats`, `GET /orders/catalog`, `POST /orders`, `GET /orders/:id`, `POST /orders/:id/status` |
| Tasks | `GET/POST /tasks`, `GET /tasks/:id`, `PATCH /tasks/:id/status` |
| Notifications & content | `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`, `GET /announcements`, `POST/DELETE /announcements(/:id)`, `GET /app/release` |
| Admin | `GET /admin/overview`, `GET /admin/activity`, `GET/POST /admin/employees`, `PATCH /admin/employees/:id`, `POST /admin/employees/:id/reset-password`, `GET /admin/password-resets`, `POST /admin/password-resets/:id/code` |

Order lifecycle: `pending → confirmed → processing → packed → shipped → delivered`, plus
`cancelled` (from open states) and `returned` (from delivered/shipped). Creating an order with
catalogue items decrements variant stock atomically; cancelling or returning restocks items.
Cash-on-delivery orders become `paid` automatically when marked delivered. Sales and Inventory
roles see masked customer data; owner/manager responses contain real customer details.

---

## 6. Android app (`mobile/`)

- **Stack:** Expo SDK 58, React Native 0.88, React 19, TypeScript 6, React Navigation 7
  (native stack + bottom tabs), `expo-secure-store`, `expo-font`, `expo-splash-screen`,
  `expo-haptics`, `expo-linear-gradient`, `@expo/vector-icons`.
- **Brand:** ink `#0B0B0C`, ivory `#F4EFE6`, muted gold `#B79C72`, Bodoni Moda serif headings and
  Manrope body text. Package `com.echofashion.employee`, app name **ÉCHO Employee**, version 1.0.0.
- **Structure:** `src/api/api.ts` (typed client), `src/auth/AuthContext.tsx` (session restore,
  401 auto sign-out), `src/navigation/RootNavigator.tsx` (auth stack → forced password change →
  role-aware tabs + stack), `src/screens/**` (all feature screens), `src/components/ui.tsx`
  (shared design system).

Screens:

- **Auth:** Sign in, Forgot password, Reset password with one-time code, forced first-sign-in
  Change password, Profile change password.
- **Tabs (role-aware):**
  - Owner/Manager/Sales: Home, Attendance, Orders, Tasks, More.
  - Inventory: Home, Attendance, Inventory, Tasks, More (Owner/Manager also reach Inventory
    through Home/More → Inventory hub).
- **Home:** greeting, name, Employee ID, date, clock in/out card, announcements, stats, upcoming
  tasks, monthly work summary, leave summary, shortcuts, recent notifications.
- **Attendance:** today's clock in/out, monthly summary and records, apply for leave, my leave
  requests and cancel; stack screens for Leave approvals and Team attendance (with per-employee
  monthly records).
- **Orders:** paginated list with search, Open / Delivered / Closed / All groups, stats strip,
  order detail with status workflow, PII-masked notice for Sales, create order from catalogue
  variants or custom items with stock caps and live totals.
- **Inventory:** stock summary, search/category/status filters, product detail with variants,
  stock adjust (manager/owner), stock update requests, damage reports, approve/reject flows,
  add product and add variant.
- **Tasks:** my tasks / all tasks, status and priority filters, detail with status actions,
  create & assign (manager/owner).
- **More / Profile:** profile, session expiry, change password, sign out, download app screen
  (APK button, QR code, checksum, install steps, share), announcements (publish/archive for
  Owner), admin overview, employees directory with add/edit/role/deactivate/reset-password,
  password reset requests with one-time code issuing, activity log.
- **Notifications:** inbox with All/Unread filters, mark all read, tap to mark read and deep-link
  to the related task/order/leave/product/request/announcement.

### Run locally / verify

```powershell
cd mobile
npm install
npx tsc --noEmit                 # type-check (currently clean)
npx expo start                   # dev server (Expo Go / dev build)
```

### Build the APK with EAS (cloud)

No local Android SDK or Java is required; EAS builds in the cloud.

```powershell
cd mobile
npx eas-cli@latest whoami        # account: shubhmittal, project @shubhmittal/echo-employee
npx eas-cli@latest build -p android --profile production --non-interactive
npx eas-cli@latest build:list --platform android --limit 1 --status finished --non-interactive
npx eas-cli@latest build:download --platform android --latest --non-interactive
```

`eas.json` has `preview` and `production` profiles, both producing an **APK** with
`EXPO_PUBLIC_API_URL=https://echo-fashion.onrender.com`. The Android signing keystore is managed
by EAS (remote credentials). Project ID: `39cce56e-e974-43a5-b8e5-f02f6eb754ce` (in `mobile/app.json`).

---

## 7. Releasing a new APK and refreshing the download page

The APK is distributed as a GitHub Release asset so the download link is stable HTTPS:

```
https://github.com/shubhmittal120810-pixel/echo-fashion/releases/latest/download/echo-employee.apk
```

Released build — **v1.0.0**, 26 December 2026:

| Field | Value |
| --- | --- |
| Version | 1.0.0 (versionCode 1), package `com.echofashion.employee`, Android 7.0+ |
| EAS build | `20cdbf1d-9995-49f6-9107-a2bfaa5e8e54` — <https://expo.dev/accounts/shubhmittal/projects/echo-employee/builds/20cdbf1d-9995-49f6-9107-a2bfaa5e8e54> |
| Git commit | `fba709d` |
| GitHub release | <https://github.com/shubhmittal120810-pixel/echo-fashion/releases/tag/v1.0.0> (latest) |
| APK size | 80,708,569 bytes (77.0 MB) |
| SHA-256 | `41ed17ce8303bcdb397ea5a7ab5b7f371c188dad02f37a66977a28bc813fd9ec` |
| Published | 2026-12-26T05:43:10Z (26 December 2026, 11:13 IST) — also `ECHO_APK_UPDATED_AT` on Render |

Release checklist (after every new EAS build):

1. Download the new APK from EAS and rename it `echo-employee.apk`.
2. Compute size and checksum:
   ```powershell
   (Get-Item .\echo-employee.apk).Length
   (Get-FileHash .\echo-employee.apk -Algorithm SHA256).Hash.ToLower()
   ```
3. Publish it as the latest GitHub release (asset name must be exactly `echo-employee.apk`):
   ```powershell
   gh release create v1.0.0 .\echo-employee.apk#echo-employee.apk `
     --repo shubhmittal120810-pixel/echo-fashion `
     --title "ÉCHO Employee v1.0.0" --latest `
     --notes "ÉCHO Employee Android APK v1.0.0"
   ```
   For later versions use a new tag (e.g. `v1.0.1`), bump `mobile/app.json` `version`/`versionCode`
   (and `ECHO_APP_VERSION`), and repeat.
4. Update Render environment variables `ECHO_APK_SHA256`, `ECHO_APK_SIZE_BYTES`,
   `ECHO_APK_UPDATED_AT` (ISO timestamp; `ECHO_APK_URL` only if you move the file) and redeploy.
5. Verify the download page `/employee-app` shows the new version, size and checksum.

Download page and QR code:

- `GET /employee-app` — server-rendered, CSP-safe, `noindex` page with ÉCHO branding, download
  button, QR code, version/size/SHA-256, install steps and a link to the app. It never claims an
  APK exists unless it has actually been published.
- `GET /employee-app/qr.png` — 1024 px PNG QR encoding **exactly** the APK URL (`ECHO_APK_URL`).
- `GET /employee-app/qr.svg` — vector version.
- `GET /employee-app/download` (and `/employee-app.apk`) — `302` redirect to the APK URL.

---

## 8. Tests

```powershell
# Full suite (server + employee integration against real Neon in a temp schema)
$env:DATABASE_URL = "<neon pooled url>"
npm test
```

- `test/server.test.js` — existing website/waitlist suite (7 tests). It deletes `DATABASE_URL`
  in-process so the waitlist JSON fallback stays isolated.
- `test/employee.test.js` — 15 integration tests against real Neon using a temporary schema
  `echo_test_*` that is dropped afterwards. Covers auth, forced password change, forgot-password
  codes, RBAC, attendance/leave, inventory & approvals, orders/catalog/PII masking/stats, tasks,
  notifications, announcements, admin overview/activity, download page/QR and security checks.
  When no `DATABASE_URL` is set the suite is skipped.

Latest local run: **22 / 22 passing**.

---

## 9. What needs manual configuration / handover

These steps depend on external accounts and must be done (or handed over) by the Owner:

1. **Render environment variables** (service `echo-fashion`, `srv-dcmiv3ss728c7392ug9g`):
   `ECHO_OWNER_ID`, `ECHO_OWNER_NAME`, `ECHO_OWNER_PASSWORD`, `ECHO_SESSION_HOURS`,
   `ECHO_SHIFT_START`, `ECHO_LATE_GRACE_MINUTES`, `ECHO_APP_VERSION`, `ECHO_APK_SHA256`,
   `ECHO_APK_SIZE_BYTES`, `ECHO_APK_UPDATED_AT` — see the final handover report for the values
   that were set. `DATABASE_URL` and `PUBLIC_URL` already existed and were preserved.
2. **Owner first sign-in:** use Employee ID `ECHO-0001` and the temporary owner password from the
   handover report, then choose a personal password immediately. After that the temporary password
   is useless; remove or rotate `ECHO_OWNER_PASSWORD` in Render if desired.
3. **Staff accounts:** create Manager / Sales / Inventory employees from **More → Employees** and
   share each temporary password privately.
4. **Expo / EAS account:** builds belong to the Expo account `shubhmittal`. To rebuild later, sign
   in with `npx eas-cli@latest login` on a machine with access to that account (or transfer the
   project on expo.dev).
5. **GitHub Releases:** the APK asset lives under the public repo
   `shubhmittal120810-pixel/echo-fashion`. Publishing a new release requires `gh` auth with write
   access to that repo (or upload the asset manually in GitHub Releases — name it
   `echo-employee.apk`).
6. **Render deploys:** `git push` may not auto-deploy (existing note in README); trigger
   `render.exe deploys create srv-dcmiv3ss728c7392ug9g --confirm` or use the Render dashboard.
7. **Play Store:** not published; the APK is installed directly (Android may ask to allow install
   from unknown apps). A Google Play release would need a Play Console account, store listing and
   review — out of scope for this build.
