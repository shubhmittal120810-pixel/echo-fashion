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

## 1. Roles, hierarchy and permissions

There is **no public registration**. Accounts are created inside the app by an **Owner** or any administrator holding `employees.manage` (for example HR Manager, Director/HOD, COO, CEO or Board). **Owner accounts can only be created, edited, deactivated or reset by the `owner` (Founder / Owner / Shareholders) role.** Permissions are resolved on the server for every request; the mobile app only hides what a role cannot use.

The catalogue follows the ÉCHO organisational hierarchy: **86 roles across 12 departments and 12 influence tiers**, from Interns / Apprentices / Support Staff (rank 0) to the Board of Directors (rank 11). It includes every role shown in the company hierarchy chart — Board, Founder/Owner, CEO, the full C-Suite (COO, CFO, CTO, CCO, CMO, CHRO, CPO, CSO, CLO, CDO), EVPs/Presidents, Directors/Heads of Departments (HODs), Department Managers, Team Leaders/Supervisors, Senior Professionals, Professionals/Executives (including Technology Sales Executive), Junior Professionals and Interns/Support Staff — plus the original four keys `owner`, `manager`, `sales`, `inventory` and the wider fashion/retail/creative/legal/R&D roles.

### 1.1 Hierarchy rule: higher positions operate lower positions

A role’s **effective permissions** are its own permissions **plus every permission of every role at a strictly lower rank**. This is enforced at module load (a runtime invariant throws if any higher role is missing a lower role’s permission) and verified in the integration suite. Higher ranks therefore inherit all capabilities of all lower positions across departments — for example the CEO, Board and COO can perform every action available to Sales, Inventory, HR, Finance or Design staff.

| Rank | Influence tier (lowest → highest) | Description |
| :-: | --- | --- |
| 0 | Interns / Apprentices / Support Staff | Support and learn. |
| 1 | Junior Professionals | Entry-level professionals. |
| 2 | Professionals / Executives | Skilled professionals across departments. |
| 3 | Senior Professionals | Experienced specialists. |
| 4 | Team Leaders / Supervisors | Guide and supervise daily work. |
| 5 | Department Managers | Manage teams and projects. |
| 6 | Directors / Heads of Departments | Department-level decision makers. |
| 7 | EVPs / Presidents | Leaders of major business divisions. |
| 8 | Executive Leadership / C-Suite | Company-wide functional executive leadership. |
| 9 | CEO | Overall executive leadership. |
| 10 | Founder / Owner / Shareholders | Ownership and major strategy. |
| 11 | Board of Directors | Ultimate oversight and governance. |

`GET /api/employee/meta/roles` returns the full `hierarchy`, `groups` and `roles` catalogue (each role carries `rank`, `rankLabel`, `group`, `groupLabel`, `label` and `description`). The app’s searchable role picker lists roles from highest to lowest influence with their tier and department.

**Base access — every role (`BASE_PERMISSIONS`):** sign in, dashboard, own attendance clock in/out, own leave requests and cancellation, own tasks, notifications, announcements board and the app download/release endpoint (`app.download`).

### 1.2 Permission reference

| Permission | What it controls |
| --- | --- |
| `attendance.self` | Clock in/out and view your own attendance |
| `leave.self` | Apply for and cancel your own leave |
| `tasks.self` | View and update your own assigned tasks |
| `app.download` | Download the Android APK / QR code from inside the app |
| `employees.manage` | Create/edit/deactivate staff accounts and issue temporary passwords / reset codes (Owner accounts excluded) |
| `employees.view` | View the employee directory |
| `attendance.view_all` | View the daily team roster and any employee’s monthly record |
| `leave.approve` | Approve or reject team leave requests |
| `tasks.assign` | Create/assign tasks and view all tasks |
| `tasks.view_all` | View every task across teams |
| `tasks.cancel` | Cancel tasks |
| `inventory.view` | Browse products, variants and stock levels; view stock/damage requests |
| `inventory.update` | Submit stock update requests and damage reports |
| `inventory.manage` | Create/edit products and variants; adjust stock directly |
| `inventory.approve` | Approve or reject stock update and damage requests |
| `orders.view` | View orders (customer name/phone masked without `orders.pii`) |
| `orders.create` | Create customer orders from the catalogue or custom items |
| `orders.update` | Advance order status / cancel / return |
| `orders.pii` | See real customer names, phone numbers and addresses |
| `stats.view` | Order statistics, dashboard totals and admin overview |
| `announcements.publish` | Publish and archive company announcements |
| `activity.view` | View the company-wide activity log |

### 1.3 Role catalogue by department

The **Own access beyond base** column lists permissions defined on that role; effective access always includes every lower rank’s permissions as well.

#### Executive & Governance

Board, Founder/Owner, CEO, C-Suite, EVPs and general management.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Board of Directors | `board_director` | 11 | — (base + lower ranks) |
| Founder / Owner / Shareholders | `owner` | 10 | `employees.manage`, `employees.view`, `attendance.view_all`, `leave.approve`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `announcements.publish`, `activity.view` |
| Chief Executive Officer (CEO) | `ceo` | 9 | — (base + lower ranks) |
| COO — Operations | `coo` | 8 | — (base + lower ranks) |
| CFO — Finance | `cfo` | 8 | — (base + lower ranks) |
| CTO — Technology | `cto` | 8 | — (base + lower ranks) |
| CCO — Creative | `cco` | 8 | — (base + lower ranks) |
| CMO — Marketing | `cmo` | 8 | — (base + lower ranks) |
| CHRO — Human Resources | `chro` | 8 | — (base + lower ranks) |
| CPO — Product | `cpo` | 8 | — (base + lower ranks) |
| CSO — Sales | `cso` | 8 | — (base + lower ranks) |
| CLO — Legal | `clo` | 8 | — (base + lower ranks) |
| CDO — Digital | `cdo` | 8 | — (base + lower ranks) |
| EVP / President | `evp` | 7 | — (base + lower ranks) |
| General Manager | `manager` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view` |
| Operations Manager | `operations_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view` |

#### Creative & Design

Design, art direction, patterns, sampling and merchandising.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Director / HOD — Creative & Design | `hod_creative_design` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `announcements.publish`, `employees.manage` |
| Art Director | `art_director` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `announcements.publish` |
| Creative Director | `creative_director` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `announcements.publish` |
| Fashion Designer | `fashion_designer` | 3 | `inventory.view` |
| Textile & Print Designer | `textile_designer` | 2 | `inventory.view` |
| Pattern Master | `pattern_maker` | 2 | `inventory.view` |
| Sample Tailor | `sample_tailor` | 2 | `inventory.view` |
| Fashion Merchandiser | `fashion_merchandiser` | 2 | `inventory.view`, `inventory.update`, `orders.view` |
| Fashion Buyer | `fashion_buyer` | 2 | `inventory.view`, `orders.view` |
| Fashion Stylist | `stylist` | 2 | `inventory.view` |
| Junior Designer | `junior_designer` | 1 | `inventory.view` |

#### Production

Manufacturing, quality and craft.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Director / HOD — Production | `hod_production` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `employees.manage` |
| Production Manager | `production_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `inventory.approve` |
| Quality Manager | `quality_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `inventory.manage`, `inventory.approve` |
| Quality Control Executive | `quality_control` | 2 | `inventory.view`, `inventory.update` |
| Sourcing & Procurement Executive | `sourcing_executive` | 2 | `inventory.view`, `inventory.update` |

#### Technology

Engineering, data, IT and technology sales.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Director / HOD — Technology | `hod_technology` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `employees.manage` |
| Data Scientist | `data_scientist` | 3 | `inventory.view`, `orders.view`, `stats.view` |
| Software Engineer / Developer | `software_developer` | 2 | — (base + lower ranks) |
| Data Analyst | `data_analyst` | 2 | `inventory.view`, `orders.view`, `stats.view` |
| IT Support Executive | `it_support` | 2 | — (base + lower ranks) |
| Technology Sales Executive | `technology_sales` | 2 | `orders.view`, `orders.create`, `orders.update` |

#### Marketing

Brand, campaigns, content and creative production.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Director / HOD — Marketing | `hod_marketing` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `announcements.publish`, `employees.manage` |
| Marketing Manager | `marketing_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `announcements.publish` |
| Brand Manager | `brand_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `announcements.publish` |
| Digital Marketing Executive | `digital_marketing` | 2 | — (base + lower ranks) |
| Content Creator | `content_creator` | 2 | — (base + lower ranks) |
| Graphic Designer | `graphic_designer` | 2 | `inventory.view` |
| Fashion Photographer | `photographer` | 2 | `inventory.view` |
| PR & Communications Executive | `pr_executive` | 2 | `announcements.publish` |
| Makeup Artist & Hairstylist | `makeup_artist` | 2 | — (base + lower ranks) |

#### Finance

Accounting, analysis and financial control.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Director / HOD — Finance | `hod_finance` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `employees.manage` |
| Finance Manager | `finance_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view` |
| Financial Analyst | `financial_analyst` | 3 | `orders.view`, `orders.update`, `orders.pii`, `stats.view` |
| Accountant | `accountant` | 2 | `orders.view`, `orders.update`, `orders.pii` |
| Junior Analyst | `junior_analyst` | 1 | `orders.view` |

#### HR

People, recruitment and talent.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Director / HOD — HR | `hod_hr` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `announcements.publish`, `employees.manage` |
| HR Manager | `hr_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `employees.manage`, `announcements.publish` |
| Recruitment Manager | `recruitment_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `employees.manage` |
| HR Executive | `hr_executive` | 2 | `employees.view` |
| Talent Specialist | `talent_specialist` | 2 | `employees.view` |

#### Sales & Retail

Sales, stores, e-commerce and customer care.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Director / HOD — Sales & Retail | `hod_sales_retail` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `announcements.publish`, `employees.manage` |
| Store Manager | `store_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `orders.pii` |
| Sales Manager | `sales_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view` |
| E-commerce Manager | `ecommerce_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `inventory.manage`, `inventory.approve` |
| CRM & Sales Operations Manager | `crm_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view` |
| Sales Employee | `sales` | 2 | `orders.view`, `orders.create`, `orders.update` |
| Retail Associate | `retail_associate` | 2 | `orders.view`, `orders.create`, `orders.update` |
| Customer Support Executive | `customer_support` | 2 | `orders.view`, `orders.update`, `orders.pii` |
| Visual Merchandiser | `visual_merchandiser` | 2 | `inventory.view` |

#### Supply Chain

Logistics, sourcing, inventory and warehousing.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Director / HOD — Supply Chain | `hod_supply_chain` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `employees.manage` |
| Logistics Manager | `logistics_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `orders.pii` |
| Warehouse & Logistics Manager | `warehouse_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `inventory.manage`, `inventory.approve` |
| Inventory Manager | `inventory_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `inventory.manage`, `inventory.approve` |
| Supply Chain Analyst | `supply_chain_analyst` | 3 | `inventory.view`, `inventory.update`, `orders.view` |
| Logistics & Dispatch Coordinator | `logistics_coordinator` | 2 | `inventory.view`, `orders.view`, `orders.update`, `orders.pii` |
| Inventory Employee | `inventory` | 2 | `inventory.view`, `inventory.update` |

#### Legal & Compliance

Legal counsel, compliance and contracts.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Director / HOD — Legal & Compliance | `hod_legal` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `employees.manage` |
| Contract Manager | `contract_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `orders.pii` |
| Legal Counsel | `legal_counsel` | 2 | `employees.view`, `orders.view` |
| Compliance Officer | `compliance_officer` | 2 | `employees.view`, `orders.view` |

#### Research & Product

R&D, product development and sustainability.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Director / HOD — Research & Product | `hod_research_product` | 6 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `inventory.manage`, `inventory.approve`, `orders.view`, `orders.create`, `orders.update`, `orders.pii`, `stats.view`, `activity.view`, `employees.manage` |
| R&D Manager | `rd_manager` | 5 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `attendance.view_all`, `leave.approve`, `inventory.view`, `inventory.update`, `orders.view`, `orders.create`, `orders.update`, `inventory.manage`, `inventory.approve` |
| Sustainability Lead | `sustainability_lead` | 4 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel`, `inventory.view` |
| Product Developer | `product_developer` | 2 | `inventory.view` |

#### General & Support

Team leads, administration, juniors, interns and support staff.

| Role | Key | Rank | Own access beyond base |
| --- | --- | :-: | --- |
| Team Leader / Supervisor | `team_lead` | 4 | `employees.view`, `tasks.assign`, `tasks.view_all`, `tasks.cancel` |
| Admin & Office Executive | `admin_executive` | 2 | — (base + lower ranks) |
| Junior Professional | `junior_professional` | 1 | — (base + lower ranks) |
| Intern / Apprentice / Support Staff | `intern` | 0 | — (base + lower ranks) |
| Support Staff | `support_staff` | 0 | — (base + lower ranks) |

### 1.4 Guard rails enforced server-side

- No user can approve their own leave, stock-update request or damage report.
- The last active Owner cannot be deactivated or demoted; an Owner cannot deactivate or demote themselves.
- **Owner-account protection:** non-Owner administrators — including Board of Directors, CEO, C-Suite, Directors/HODs and HR Manager — cannot create Owner accounts, edit/deactivate/reset an Owner, assign the `owner` role, or view/issue reset codes for Owner password-reset requests.
- Changing a role or deactivating an account ends all of that employee’s sessions immediately.
- New accounts and admin-reset passwords are flagged **must change password**; until a new password is chosen the API only allows `/auth/me`, `/auth/change-password` and `/auth/logout`.
- Customer PII is returned only to roles with `orders.pii`. Because of rank inheritance, rank 3+ roles can see real customer details; lower roles without `orders.pii` (e.g. Interns, Technology Sales Executive, Data Analyst) always receive masked names and phone numbers.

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
     creates a `pending` record in `echo_password_reset_requests` and notifies administrators
     holding `employees.manage` (HR, HODs, C-Suite, CEO, Board, Owner) for staff accounts; only
     Owners are notified for an Owner account. The response is always the same, so it never
     reveals whether an ID exists.
  2. An administrator opens **More → Password reset requests** and issues a **10-character one-time
     code** valid for 30 minutes. Only the code's hash is stored. Owner reset requests are visible
     to Owners only. Alternatively an administrator can issue a temporary password from
     **Employees → employee → Issue temporary password** (staff accounts only; HR cannot reset an
     Owner).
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

`echo_employees.role` carries a `CHECK` constraint generated from the 86-role catalogue. On every
boot `ensureRoleConstraint()` inspects existing role check constraints in the schema and, if an
older deployment still has the original four-role check (`owner`, `manager`, `sales`, `inventory`),
replaces it with the full-catalogue constraint. The migration is idempotent, preserves all rows and
runs before the Owner bootstrap. New installs receive the full constraint directly.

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
| `ECHO_APP_VERSION` | `mobile/app.json` version (`1.1.0`) | Version shown on the download page and in the app's download screen. |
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
| Metadata | `GET /meta/roles` — `hierarchy` (12 influence tiers), `groups` (12 departments) and `roles` (86 roles with `key`, `label`, `group`, `groupLabel`, `rank`, `rankLabel`, `description`) for any signed-in employee |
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
Cash-on-delivery orders become `paid` automatically when marked delivered. Order responses contain
real customer details only for roles whose effective permissions include `orders.pii` (rank 3 and
above inherit it from lower ranks); lower roles without `orders.pii` (e.g. Interns, Technology Sales
Executive, Data Analyst) receive masked names/phones.
Order statistics require `stats.view`. `GET /admin/employees` returns `summary.byRole` (all 86 keys)
and `GET /admin/overview` returns `employees.byRole`, `employees.byGroup` and `employees.roleGroups`
(department counts). Admin employee creation, edits, resets and password-reset requests enforce the
Owner-account guard rails described in section 1.

---

## 6. Android app (`mobile/`)

- **Stack:** Expo SDK 58, React Native 0.88, React 19, TypeScript 6, React Navigation 7
  (native stack + bottom tabs), `expo-secure-store`, `expo-font`, `expo-splash-screen`,
  `expo-haptics`, `expo-linear-gradient`, `@expo/vector-icons`.
- **Brand:** ink `#0B0B0C`, ivory `#F4EFE6`, muted gold `#B79C72`, Bodoni Moda serif headings and
  Manrope body text. Package `com.echofashion.employee`, app name **ÉCHO Employee**, version 1.1.0.
- **Structure:** `src/api/api.ts` (typed client), `src/auth/AuthContext.tsx` (session restore,
  401 auto sign-out), `src/navigation/RootNavigator.tsx` (auth stack → forced password change →
  role-aware tabs + stack), `src/screens/**` (all feature screens), `src/components/ui.tsx`
  (shared design system).

Screens:

- **Auth:** Sign in, Forgot password, Reset password with one-time code, forced first-sign-in
  Change password, Profile change password.
- **Tabs (role-aware, driven by the signed-in employee's effective permissions):**
  - Roles with `orders.view` (rank 2 and above inherit it from Sales / Data Analyst, so all
    Professionals, Seniors, Team Leads, Managers, Directors, Executives, Board and Owner): Home,
    Attendance, Orders, Tasks, More.
  - Roles without `orders.view` but with `inventory.view` (e.g. Junior Designer): Home, Attendance,
    Inventory, Tasks, More.
  - Roles with neither (Interns / Apprentices / Support Staff, Junior Professionals): Home,
    Attendance, Tasks, More — four tabs.
  - Any role with `inventory.view` that also has the Orders tab reaches the Inventory hub through
    Home/More → Inventory. Stack screens (inventory hub, leave approvals, team attendance, admin
    screens, etc.) are also permission-gated.
- **Home:** greeting, name, Employee ID, date, clock in/out card, announcements, stats, upcoming
  tasks, monthly work summary, leave summary, shortcuts, recent notifications.
- **Attendance:** today's clock in/out, monthly summary and records, apply for leave, my leave
  requests and cancel; stack screens for Leave approvals and Team attendance (with per-employee
  monthly records).
- **Orders:** paginated list with search, Open / Delivered / Closed / All groups, stats strip
  (only with `stats.view`), order detail with status workflow, PII-masked notice for roles without
  `orders.pii` (e.g. Interns, Technology Sales Executive, Data Analyst), create order (roles with
  `orders.create`) from catalogue variants or custom items with stock caps and live totals.
- **Inventory:** stock summary, search/category/status filters, product detail with variants,
  stock adjust and add product/variant (roles with `inventory.manage`), stock update requests and
  damage reports (roles with `inventory.update`), approve/reject flows (roles with
  `inventory.approve`), read-only browsing for roles with only `inventory.view`.
- **Tasks:** my tasks / all tasks, status and priority filters, detail with status actions,
  create & assign (roles with `tasks.assign`), cancel (roles with `tasks.cancel`).
- **More / Profile:** profile, session expiry, change password, sign out, download app screen
  (APK button, QR code, checksum, install steps, share — available to every signed-in role),
  announcements (publish/archive for rank 3+ roles that inherit `announcements.publish`), admin
  overview (roles with `stats.view`), employees directory (roles with `employees.view`),
  add/edit/role/deactivate/reset-password for roles with `employees.manage` (staff only for
  non-Owners; Owner accounts remain Owner-managed), password reset requests for roles with
  `employees.manage` (Owner requests hidden from non-Owners), activity log (rank 6+ roles with
  `activity.view`).
- **Role picker:** the add/edit employee screen and the role filter load
  `GET /api/employee/meta/roles`; all 86 roles are grouped into the 12 departments and ordered by the 12 hierarchy tiers with a
  searchable picker, descriptions and per-role employee counts. Only an Owner can assign the
  `owner` role or edit an Owner. The admin overview shows headcount by department and by role.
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

Released build — **v1.1.0**, 27 December 2026 (current latest):

| Field | Value |
| --- | --- |
| Version | 1.1.0 (versionCode 2), package `com.echofashion.employee`, Android 7.0+ |
| EAS build | `de1b4d8a-5641-477a-b2f1-0eafbd9ffeb6` — <https://expo.dev/accounts/shubhmittal/projects/echo-employee/builds/de1b4d8a-5641-477a-b2f1-0eafbd9ffeb6> |
| Git commit | `3d7db8a` |
| GitHub release | <https://github.com/shubhmittal120810-pixel/echo-fashion/releases/tag/v1.1.0> (latest) |
| APK size | 80,710,417 bytes (77.0 MB) |
| SHA-256 | `617ed8a8a739917e43d3bbcbf844d5cd3395a27eebeb260f084df78e174269ab` |
| Published | 2026-12-27T09:30:35Z (27 December 2026, 15:00 IST) — also `ECHO_APK_UPDATED_AT` on Render |
| Previous release | v1.0.0 (`20cdbf1d-9995-49f6-9107-a2bfaa5e8e54`, 26 December 2026) |

Release checklist (after every new EAS build):

1. Download the new APK from EAS and rename it `echo-employee.apk`.
2. Compute size and checksum:
   ```powershell
   (Get-Item .\echo-employee.apk).Length
   (Get-FileHash .\echo-employee.apk -Algorithm SHA256).Hash.ToLower()
   ```
3. Publish it as the latest GitHub release (asset name must be exactly `echo-employee.apk`):
   ```powershell
   gh release create v1.1.0 .\echo-employee.apk#echo-employee.apk `
     --repo shubhmittal120810-pixel/echo-fashion `
     --title "ÉCHO Employee v1.1.0" --latest `
     --notes "ÉCHO Employee Android APK v1.1.0 — 86-role organisational hierarchy"
   ```
   For later versions use a new tag (e.g. `v1.1.1`), bump `mobile/app.json` `version`/`versionCode`
   (and `ECHO_APP_VERSION`), and repeat.
4. Update Render environment variables `ECHO_APP_VERSION`, `ECHO_APK_SHA256`,
   `ECHO_APK_SIZE_BYTES`, `ECHO_APK_UPDATED_AT` (ISO timestamp; `ECHO_APK_URL` only if you move
   the file) and redeploy.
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
- `test/employee.test.js` — 18 integration tests against real Neon using a temporary schema
  `echo_test_*` that is dropped afterwards. Covers auth, forced password change, forgot-password
  codes, RBAC and hierarchy inheritance, attendance/leave, inventory & approvals,
  orders/catalog/PII masking/stats, tasks, notifications, announcements, admin overview/activity,
  the full 86-role catalogue, Owner-account guard rails, legacy DB constraint migration, download
  page/QR and security checks. When no `DATABASE_URL` is set the suite is skipped.

Latest local run: **25 / 25 passing** (18 employee integration + 7 server).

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
3. **Staff accounts:** create employees with any of the 86 roles across the 12 influence tiers and
   12 departments (Board, Founder/Owner, CEO, C-Suite, EVPs/Presidents, Directors/HODs, Department
   Managers, Team Leaders, Senior/Junior Professionals, Interns/Support Staff — including
   Technology Sales Executive and every role from the ÉCHO hierarchy chart) from **More → Employees**
   as Owner, or have an administrator with `employees.manage` (HR Manager, HOD, C-Suite, CEO,
   Board) do it. The role picker is searchable, grouped by department and ordered by hierarchy
   influence; higher positions automatically operate all lower positions. Share each temporary
   password privately; staff choose their own password at first sign-in. Only Owners can create or
   manage Owner accounts.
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
