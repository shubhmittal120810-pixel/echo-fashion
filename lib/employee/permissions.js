'use strict';

/**
 * Role-based access control for the ÉCHO Employee app.
 *
 * Permissions are resolved on the server for every request; the mobile app only
 * hides features it knows the role cannot use.
 *
 * Roles follow ÉCHO's organisational hierarchy: 12 influence tiers from
 * Interns / Apprentices / Support Staff (rank 0) up to the Board of Directors
 * (rank 11). A role's effective permissions are its own permissions PLUS every
 * permission of every role at a strictly lower rank — so a higher position can
 * always operate lower positions. A startup check fails fast if that invariant
 * is ever broken.
 *
 * The original four keys (owner, manager, sales, inventory) are preserved.
 * Owner accounts remain exclusively manageable by the `owner` (Founder / Owner)
 * role; Owner-account guards in routes/auth.js apply to every other role,
 * including the Board and CEO.
 */

/* ------------------------------ permissions ------------------------------ */

const BASE_PERMISSIONS = ['attendance.self', 'leave.self', 'tasks.self', 'app.download'];

const ALL_PERMISSIONS = [
  ...BASE_PERMISSIONS,
  'employees.manage',
  'employees.view',
  'attendance.view_all',
  'leave.approve',
  'tasks.assign',
  'tasks.view_all',
  'tasks.cancel',
  'inventory.view',
  'inventory.update',
  'inventory.manage',
  'inventory.approve',
  'orders.view',
  'orders.create',
  'orders.update',
  'orders.pii',
  'stats.view',
  'announcements.publish',
  'activity.view'
];

/* Reusable capability bundles (internal). */
const TASKS_LEAD = ['employees.view', 'tasks.assign', 'tasks.view_all', 'tasks.cancel'];
const PEOPLE_LEAD = [...TASKS_LEAD, 'attendance.view_all', 'leave.approve'];
const INVENTORY_VIEW = ['inventory.view'];
const INVENTORY_OPS = ['inventory.view', 'inventory.update'];
const INVENTORY_FULL = [...INVENTORY_OPS, 'inventory.manage', 'inventory.approve'];
const ORDERS_VIEW = ['orders.view'];
const ORDERS_OPS = ['orders.view', 'orders.create', 'orders.update'];
const ORDERS_FULFIL = ['orders.view', 'orders.update', 'orders.pii'];
const ORDERS_FULL = [...ORDERS_OPS, 'orders.pii'];
const OVERSIGHT = ['stats.view', 'activity.view'];
const COMMS = ['announcements.publish'];
const MANAGER_BASE = [...PEOPLE_LEAD, ...INVENTORY_OPS, ...ORDERS_OPS];
const DIRECTOR_BASE = [...PEOPLE_LEAD, ...INVENTORY_FULL, ...ORDERS_FULL, ...OVERSIGHT];

/** Combine permission bundles and de-duplicate. */
function p(...bundles) {
  return [...new Set(bundles.flat())];
}

/* ---------------------------- hierarchy tiers ---------------------------- */
/* Ascending influence, exactly matching the ÉCHO organisational chart. */

const HIERARCHY_LEVELS = [
  { rank: 0, key: 'support', label: 'Interns / Apprentices / Support Staff', description: 'Support and learn.' },
  { rank: 1, key: 'junior', label: 'Junior Professionals', description: 'Entry-level professionals.' },
  { rank: 2, key: 'professional', label: 'Professionals / Executives', description: 'Skilled professionals across departments.' },
  { rank: 3, key: 'senior', label: 'Senior Professionals', description: 'Experienced specialists.' },
  { rank: 4, key: 'team_lead', label: 'Team Leaders / Supervisors', description: 'Guide and supervise daily work.' },
  { rank: 5, key: 'department_manager', label: 'Department Managers', description: 'Manage teams and projects.' },
  { rank: 6, key: 'director', label: 'Directors / Heads of Departments', description: 'Department-level decision makers.' },
  { rank: 7, key: 'evp', label: 'EVPs / Presidents', description: 'Leaders of major business divisions.' },
  { rank: 8, key: 'c_suite', label: 'Executive Leadership / C-Suite', description: 'Company-wide functional executive leadership.' },
  { rank: 9, key: 'ceo', label: 'CEO', description: 'Overall executive leadership.' },
  { rank: 10, key: 'founder', label: 'Founder / Owner / Shareholders', description: 'Ownership and major strategy.' },
  { rank: 11, key: 'board', label: 'Board of Directors', description: 'Ultimate oversight and governance.' }
];

const RANK_LABELS = Object.fromEntries(HIERARCHY_LEVELS.map((level) => [level.rank, level.label]));

/* --------------------------------- groups -------------------------------- */
/* Aligned with the chart's Key Departments, plus executive and general. */

const GROUP_DEFINITIONS = [
  { key: 'executive', label: 'Executive & Governance', description: 'Board, Founder/Owner, CEO, C-Suite, EVPs and general management.' },
  { key: 'creative_design', label: 'Creative & Design', description: 'Design, art direction, patterns, sampling and merchandising.' },
  { key: 'production', label: 'Production', description: 'Manufacturing, quality and craft.' },
  { key: 'technology', label: 'Technology', description: 'Engineering, data, IT and technology sales.' },
  { key: 'marketing', label: 'Marketing', description: 'Brand, campaigns, content and creative production.' },
  { key: 'finance', label: 'Finance', description: 'Accounting, analysis and financial control.' },
  { key: 'hr', label: 'HR', description: 'People, recruitment and talent.' },
  { key: 'sales_retail', label: 'Sales & Retail', description: 'Sales, stores, e-commerce and customer care.' },
  { key: 'supply_chain', label: 'Supply Chain', description: 'Logistics, sourcing, inventory and warehousing.' },
  { key: 'legal_compliance', label: 'Legal & Compliance', description: 'Legal counsel, compliance and contracts.' },
  { key: 'research_product', label: 'Research & Product', description: 'R&D, product development and sustainability.' },
  { key: 'general', label: 'General & Support', description: 'Team leads, administration, juniors, interns and support staff.' }
];

/* --------------------------------- roles --------------------------------- */
/* Declared highest-influence first, so directories and pickers read top-down. */

function def(key, label, group, rank, description, ...bundles) {
  return { key, label, group, rank, description, permissions: p(BASE_PERMISSIONS, ...bundles) };
}

const ROLE_DEFINITIONS = [
  /* Rank 11 — Board of Directors */
  def('board_director', 'Board of Directors', 'executive', 11, 'Ultimate oversight and governance.'),

  /* Rank 10 — Founder / Owner / Shareholders */
  def('owner', 'Founder / Owner / Shareholders', 'executive', 10, 'Ownership, major strategy and full super-admin access.', ALL_PERMISSIONS),

  /* Rank 9 — CEO */
  def('ceo', 'Chief Executive Officer (CEO)', 'executive', 9, 'Overall executive leadership.'),

  /* Rank 8 — Executive Leadership / C-Suite */
  def('coo', 'COO — Operations', 'executive', 8, 'Chief Operating Officer: company-wide operations.'),
  def('cfo', 'CFO — Finance', 'executive', 8, 'Chief Financial Officer: finance and commercial control.'),
  def('cto', 'CTO — Technology', 'executive', 8, 'Chief Technology Officer: engineering and systems.'),
  def('cco', 'CCO — Creative', 'executive', 8, 'Chief Creative Officer: collections and creative direction.'),
  def('cmo', 'CMO — Marketing', 'executive', 8, 'Chief Marketing Officer: brand and growth.'),
  def('chro', 'CHRO — Human Resources', 'executive', 8, 'Chief Human Resources Officer: people and culture.'),
  def('cpo', 'CPO — Product', 'executive', 8, 'Chief Product Officer: product strategy and development.'),
  def('cso', 'CSO — Sales', 'executive', 8, 'Chief Sales Officer: revenue and sales channels.'),
  def('clo', 'CLO — Legal', 'executive', 8, 'Chief Legal Officer: legal and governance.'),
  def('cdo', 'CDO — Digital', 'executive', 8, 'Chief Digital Officer: digital commerce and platforms.'),

  /* Rank 7 — EVPs / Presidents */
  def('evp', 'EVP / President', 'executive', 7, 'Leader of a major business division.'),

  /* Rank 6 — Directors / Heads of Departments */
  def('manager', 'General Manager', 'executive', 6, 'Runs day-to-day operations across teams and modules.', DIRECTOR_BASE),
  def('hod_creative_design', 'Director / HOD — Creative & Design', 'creative_design', 6, 'Head of the creative and design department.', DIRECTOR_BASE, COMMS, 'employees.manage'),
  def('art_director', 'Art Director', 'creative_design', 6, 'Directs visual direction for collections and campaigns.', DIRECTOR_BASE, COMMS),
  def('creative_director', 'Creative Director', 'creative_design', 6, 'Leads the creative vision, collections and design team.', DIRECTOR_BASE, COMMS),
  def('hod_production', 'Director / HOD — Production', 'production', 6, 'Head of manufacturing and production.', DIRECTOR_BASE, 'employees.manage'),
  def('hod_technology', 'Director / HOD — Technology', 'technology', 6, 'Head of engineering, data and IT.', DIRECTOR_BASE, 'employees.manage'),
  def('hod_marketing', 'Director / HOD — Marketing', 'marketing', 6, 'Head of marketing, brand and communications.', DIRECTOR_BASE, COMMS, 'employees.manage'),
  def('hod_finance', 'Director / HOD — Finance', 'finance', 6, 'Head of finance and accounts.', DIRECTOR_BASE, 'employees.manage'),
  def('hod_hr', 'Director / HOD — HR', 'hr', 6, 'Head of people, onboarding and workplace policy.', DIRECTOR_BASE, COMMS, 'employees.manage'),
  def('hod_sales_retail', 'Director / HOD — Sales & Retail', 'sales_retail', 6, 'Head of stores, retail and sales.', DIRECTOR_BASE, COMMS, 'employees.manage'),
  def('hod_supply_chain', 'Director / HOD — Supply Chain', 'supply_chain', 6, 'Head of logistics, sourcing and inventory.', DIRECTOR_BASE, 'employees.manage'),
  def('hod_legal', 'Director / HOD — Legal & Compliance', 'legal_compliance', 6, 'Head of legal, compliance and contracts.', DIRECTOR_BASE, 'employees.manage'),
  def('hod_research_product', 'Director / HOD — Research & Product', 'research_product', 6, 'Head of R&D, product and sustainability.', DIRECTOR_BASE, 'employees.manage'),

  /* Rank 5 — Department Managers */
  def('operations_manager', 'Operations Manager', 'executive', 5, 'Coordinates teams, stock and order fulfilment across the business.', MANAGER_BASE, ORDERS_FULL, 'stats.view'),
  def('production_manager', 'Production Manager', 'production', 5, 'Oversees manufacturing, sampling schedules and production teams.', MANAGER_BASE, 'inventory.approve'),
  def('quality_manager', 'Quality Manager', 'production', 5, 'Manages quality standards and inspection teams.', MANAGER_BASE, INVENTORY_FULL),
  def('marketing_manager', 'Marketing Manager', 'marketing', 5, 'Leads campaigns, brand announcements and growth.', MANAGER_BASE, TASKS_LEAD, COMMS, ORDERS_VIEW),
  def('brand_manager', 'Brand Manager', 'marketing', 5, 'Owns brand identity, positioning and launches.', MANAGER_BASE, COMMS),
  def('finance_manager', 'Finance Manager', 'finance', 5, 'Oversees budgets, revenue reporting and financial controls.', MANAGER_BASE, ORDERS_FULFIL, 'stats.view'),
  def('hr_manager', 'HR Manager', 'hr', 5, 'Manages people, onboarding, attendance, leave and policies.', MANAGER_BASE, 'employees.manage', COMMS),
  def('recruitment_manager', 'Recruitment Manager', 'hr', 5, 'Leads hiring, interviews and onboarding.', MANAGER_BASE, 'employees.manage'),
  def('store_manager', 'Store Manager', 'sales_retail', 5, 'Runs a retail store: team, customers, orders and stock.', MANAGER_BASE, ORDERS_FULL),
  def('sales_manager', 'Sales Manager', 'sales_retail', 5, 'Leads the sales team, targets and customer orders.', MANAGER_BASE, ORDERS_FULL, 'stats.view'),
  def('ecommerce_manager', 'E-commerce Manager', 'sales_retail', 5, 'Manages the online store, catalogue, orders and dispatch.', MANAGER_BASE, TASKS_LEAD, ORDERS_FULL, INVENTORY_FULL),
  def('crm_manager', 'CRM & Sales Operations Manager', 'sales_retail', 5, 'Runs CRM, sales reporting and order operations.', MANAGER_BASE, ORDERS_FULL, 'stats.view'),
  def('logistics_manager', 'Logistics Manager', 'supply_chain', 5, 'Manages dispatch, carriers and delivery operations.', MANAGER_BASE, ORDERS_FULFIL),
  def('warehouse_manager', 'Warehouse & Logistics Manager', 'supply_chain', 5, 'Runs the warehouse, stock control and dispatch team.', MANAGER_BASE, INVENTORY_FULL),
  def('inventory_manager', 'Inventory Manager', 'supply_chain', 5, 'Owns stock accuracy, counts and replenishment.', MANAGER_BASE, INVENTORY_FULL),
  def('contract_manager', 'Contract Manager', 'legal_compliance', 5, 'Drafts and tracks vendor, client and employment contracts.', MANAGER_BASE, ORDERS_FULFIL),
  def('rd_manager', 'R&D Manager', 'research_product', 5, 'Leads research, material trials and product innovation.', MANAGER_BASE, INVENTORY_FULL),

  /* Rank 4 — Team Leaders / Supervisors */
  def('team_lead', 'Team Leader / Supervisor', 'general', 4, 'Guides and supervises daily work.', TASKS_LEAD),
  def('sustainability_lead', 'Sustainability Lead', 'research_product', 4, 'Leads sustainable materials and responsible practices.', TASKS_LEAD, INVENTORY_VIEW),

  /* Rank 3 — Senior Professionals */
  def('fashion_designer', 'Fashion Designer', 'creative_design', 3, 'Designs collections, sketches and garment concepts.', INVENTORY_VIEW),
  def('financial_analyst', 'Financial Analyst', 'finance', 3, 'Analyses revenue, margins and costing.', ORDERS_FULFIL, 'stats.view'),
  def('supply_chain_analyst', 'Supply Chain Analyst', 'supply_chain', 3, 'Analyses lead times, stock flow and vendor performance.', INVENTORY_OPS, ORDERS_VIEW),
  def('data_scientist', 'Data Scientist', 'technology', 3, 'Builds predictive models and business intelligence.', INVENTORY_VIEW, ORDERS_VIEW, 'stats.view'),

  /* Rank 2 — Professionals / Executives */
  def('textile_designer', 'Textile & Print Designer', 'creative_design', 2, 'Develops fabrics, prints and surface textures.', INVENTORY_VIEW),
  def('pattern_maker', 'Pattern Master', 'creative_design', 2, 'Creates paper patterns, grading and fit specifications.', INVENTORY_VIEW),
  def('sample_tailor', 'Sample Tailor', 'creative_design', 2, 'Stitches samples and prototypes for the design team.', INVENTORY_VIEW),
  def('fashion_merchandiser', 'Fashion Merchandiser', 'creative_design', 2, 'Plans product ranges, stock flow and delivery timelines.', INVENTORY_OPS, ORDERS_VIEW),
  def('fashion_buyer', 'Fashion Buyer', 'creative_design', 2, 'Selects and sources collections based on trends and sales.', INVENTORY_VIEW, ORDERS_VIEW),
  def('stylist', 'Fashion Stylist', 'creative_design', 2, 'Curates looks and outfits for shoots, events and clients.', INVENTORY_VIEW),
  def('quality_control', 'Quality Control Executive', 'production', 2, 'Inspects products and reports damaged or defective stock.', INVENTORY_OPS),
  def('sourcing_executive', 'Sourcing & Procurement Executive', 'production', 2, 'Sources fabrics, trims and vendor partners for production.', INVENTORY_OPS),
  def('software_developer', 'Software Engineer / Developer', 'technology', 2, 'Builds and maintains the website, app and internal tools.'),
  def('data_analyst', 'Data Analyst', 'technology', 2, 'Builds sales, stock and performance reports.', INVENTORY_VIEW, ORDERS_VIEW, 'stats.view'),
  def('it_support', 'IT Support Executive', 'technology', 2, 'Supports devices, accounts and workplace technology.'),
  def('technology_sales', 'Technology Sales Executive', 'technology', 2, 'Sells ÉCHO technology solutions and manages tech client orders.', ORDERS_OPS),
  def('digital_marketing', 'Digital Marketing Executive', 'marketing', 2, 'Runs digital campaigns, SEO and paid media.'),
  def('content_creator', 'Content Creator', 'marketing', 2, 'Creates social media content, reels and brand stories.'),
  def('graphic_designer', 'Graphic Designer', 'marketing', 2, 'Designs campaign creatives, packaging and labels.', INVENTORY_VIEW),
  def('photographer', 'Fashion Photographer', 'marketing', 2, 'Shoots campaigns, lookbooks and product photography.', INVENTORY_VIEW),
  def('pr_executive', 'PR & Communications Executive', 'marketing', 2, 'Manages press, influencer and internal communications.', COMMS),
  def('makeup_artist', 'Makeup Artist & Hairstylist', 'marketing', 2, 'Prepares models and talent for shoots and shows.'),
  def('accountant', 'Accountant', 'finance', 2, 'Manages payments, COD reconciliation and financial records.', ORDERS_FULFIL),
  def('hr_executive', 'HR Executive', 'hr', 2, 'Handles employee records, attendance and HR operations.', 'employees.view'),
  def('talent_specialist', 'Talent Specialist', 'hr', 2, 'Sources candidates and coordinates hiring.', 'employees.view'),
  def('sales', 'Sales Employee', 'sales_retail', 2, 'Serves customers, creates orders and updates order status.', ORDERS_OPS),
  def('retail_associate', 'Retail Associate', 'sales_retail', 2, 'Assists store customers and processes retail orders.', ORDERS_OPS),
  def('customer_support', 'Customer Support Executive', 'sales_retail', 2, 'Helps customers with orders, returns and delivery updates.', ORDERS_FULFIL),
  def('visual_merchandiser', 'Visual Merchandiser', 'sales_retail', 2, 'Designs store displays and product presentation.', INVENTORY_VIEW),
  def('logistics_coordinator', 'Logistics & Dispatch Coordinator', 'supply_chain', 2, 'Packs and dispatches orders and tracks deliveries.', INVENTORY_VIEW, ORDERS_FULFIL),
  def('inventory', 'Inventory Employee', 'supply_chain', 2, 'Handles product stock, stock update requests and damage reports.', INVENTORY_OPS),
  def('legal_counsel', 'Legal Counsel', 'legal_compliance', 2, 'Advises on contracts, disputes and compliance.', 'employees.view', ORDERS_VIEW),
  def('compliance_officer', 'Compliance Officer', 'legal_compliance', 2, 'Monitors regulatory and internal policy compliance.', 'employees.view', ORDERS_VIEW),
  def('product_developer', 'Product Developer', 'research_product', 2, 'Turns concepts into production-ready garments and materials.', INVENTORY_VIEW),
  def('admin_executive', 'Admin & Office Executive', 'general', 2, 'Handles office administration, records and vendor coordination.'),

  /* Rank 1 — Junior Professionals */
  def('junior_professional', 'Junior Professional', 'general', 1, 'Entry-level support across a department.'),
  def('junior_designer', 'Junior Designer', 'creative_design', 1, 'Assists with sketches, mood boards and sampling.', INVENTORY_VIEW),
  def('junior_analyst', 'Junior Analyst', 'finance', 1, 'Supports reporting and data preparation.', ORDERS_VIEW),

  /* Rank 0 — Interns / Apprentices / Support Staff */
  def('intern', 'Intern / Apprentice / Support Staff', 'general', 0, 'Support and learn.'),
  def('support_staff', 'Support Staff', 'general', 0, 'Provides general operational support.')
];

/* ----------------------------- derived tables ---------------------------- */

const ROLES = ROLE_DEFINITIONS.map((defn) => defn.key);
const ROLE_LABELS = Object.fromEntries(ROLE_DEFINITIONS.map((defn) => [defn.key, defn.label]));
const ROLE_DESCRIPTIONS = Object.fromEntries(ROLE_DEFINITIONS.map((defn) => [defn.key, defn.description]));
const ROLE_GROUP_OF = Object.fromEntries(ROLE_DEFINITIONS.map((defn) => [defn.key, defn.group]));
const ROLE_RANK = Object.fromEntries(ROLE_DEFINITIONS.map((defn) => [defn.key, defn.rank]));
const ROLE_RANK_LABEL = Object.fromEntries(ROLE_DEFINITIONS.map((defn) => [defn.key, RANK_LABELS[defn.rank]]));
const ROLE_GROUP_LABELS = Object.fromEntries(GROUP_DEFINITIONS.map((group) => [group.key, group.label]));

const ROLE_GROUPS = GROUP_DEFINITIONS.map((group) => ({
  ...group,
  roles: ROLE_DEFINITIONS.filter((defn) => defn.group === group.key).map((defn) => defn.key)
}));

// Hierarchy rule: a role's effective permissions are its own plus every
// permission held by every role at a strictly lower rank.
const ROLE_PERMISSIONS = Object.fromEntries(
  ROLE_DEFINITIONS.map((defn) => [
    defn.key,
    Object.freeze([
      ...new Set([
        ...defn.permissions,
        ...ROLE_DEFINITIONS
          .filter((lower) => lower.rank < defn.rank)
          .flatMap((lower) => lower.permissions)
      ])
    ])
  ])
);

// Fail fast on unknown permissions or a broken hierarchy invariant.
for (const defn of ROLE_DEFINITIONS) {
  const unknown = defn.permissions.filter((perm) => !ALL_PERMISSIONS.includes(perm));
  if (unknown.length) {
    throw new Error(`Role "${defn.key}" references unknown permission(s): ${unknown.join(', ')}`);
  }
}
for (const higher of ROLE_DEFINITIONS) {
  for (const lower of ROLE_DEFINITIONS) {
    if (lower.rank >= higher.rank) continue;
    const missing = ROLE_PERMISSIONS[lower.key].filter((perm) => !ROLE_PERMISSIONS[higher.key].includes(perm));
    if (missing.length) {
      throw new Error(
        `Hierarchy violation: "${higher.key}" (rank ${higher.rank}) cannot operate "${lower.key}" ` +
        `(rank ${lower.rank}); missing ${missing.join(', ')}`
      );
    }
  }
}

function isRole(role) {
  return Boolean(ROLE_PERMISSIONS[role]);
}

function permissionsFor(role) {
  return ROLE_PERMISSIONS[role] ? [...ROLE_PERMISSIONS[role]] : [];
}

function hasPermission(role, permission) {
  if (role === 'owner') return true;
  const effective = ROLE_PERMISSIONS[role];
  return Boolean(effective && effective.includes(permission));
}

function roleCatalog() {
  return ROLE_DEFINITIONS.map((defn) => ({
    key: defn.key,
    label: defn.label,
    group: defn.group,
    groupLabel: ROLE_GROUP_LABELS[defn.group],
    rank: defn.rank,
    rankLabel: RANK_LABELS[defn.rank],
    description: defn.description
  }));
}

function emptyRoleCounts() {
  return Object.fromEntries(ROLES.map((key) => [key, 0]));
}

module.exports = {
  ALL_PERMISSIONS,
  BASE_PERMISSIONS,
  HIERARCHY_LEVELS,
  ROLE_DEFINITIONS,
  ROLES,
  ROLE_LABELS,
  ROLE_DESCRIPTIONS,
  ROLE_GROUPS,
  ROLE_GROUP_OF,
  ROLE_GROUP_LABELS,
  ROLE_RANK,
  ROLE_RANK_LABEL,
  ROLE_PERMISSIONS,
  isRole,
  permissionsFor,
  hasPermission,
  roleCatalog,
  emptyRoleCounts
};
