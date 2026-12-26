'use strict';

const crypto = require('crypto');
const sec = require('../security');
const { fail } = require('../errors');
const { hasPermission } = require('../permissions');

const STOCK_STATUSES = ['in_stock', 'low_stock', 'out_of_stock'];
const REVIEW_STATUSES = ['pending', 'approved', 'rejected'];
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{1,39}$/;

function optionalImageUrl(value, label) {
  if (value === undefined || value === null || value === '') return null;
  const text = sec.str(value, label, { max: 500 });
  let parsed;
  try {
    parsed = new URL(text);
  } catch (err) {
    fail(400, 'VALIDATION_ERROR', `${label} must be a full http(s) image URL.`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    fail(400, 'VALIDATION_ERROR', `${label} must be a full http(s) image URL.`);
  }
  return parsed.toString();
}

function serializeVariant(row, threshold) {
  const stock = Number(row.stock);
  return {
    id: row.id,
    size: row.size,
    color: row.color,
    colorHex: row.color_hex || null,
    stock,
    isLow: stock > 0 && stock <= threshold,
    isOut: stock === 0
  };
}

function serializeProduct(row, variantRows) {
  const threshold = Number(row.low_stock_threshold);
  const variants = variantRows
    .map((v) => serializeVariant(v, threshold))
    .sort((a, b) => a.color.localeCompare(b.color) || a.size.localeCompare(b.size, undefined, { numeric: true }));
  const totalStock = variants.reduce((sum, v) => sum + v.stock, 0);
  let stockStatus = 'in_stock';
  if (totalStock === 0) stockStatus = 'out_of_stock';
  else if (variants.some((v) => v.stock <= threshold)) stockStatus = 'low_stock';

  const seenSizes = [];
  variants.forEach((v) => { if (!seenSizes.includes(v.size)) seenSizes.push(v.size); });
  const colors = [];
  variants.forEach((v) => {
    if (!colors.some((c) => c.name === v.color)) {
      const withHex = variants.find((x) => x.color === v.color && x.colorHex);
      colors.push({ name: v.color, hex: withHex ? withHex.colorHex : null });
    }
  });

  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    description: row.description || '',
    price: Number(row.price),
    imageUrl: row.image_url || null,
    isActive: Boolean(row.is_active),
    lowStockThreshold: threshold,
    totalStock,
    stockStatus,
    variants,
    sizes: seenSizes,
    colors,
    createdAt: sec.toIso(row.created_at),
    updatedAt: sec.toIso(row.updated_at)
  };
}

function serializeStockRequest(row, auth) {
  return {
    id: row.id,
    kind: 'stock_request',
    productId: row.product_id,
    variantId: row.variant_id,
    productName: row.product_name,
    productSku: row.product_sku,
    productImage: row.product_image || null,
    size: row.variant_size,
    color: row.variant_color,
    currentStock: Number(row.current_stock),
    requestedStock: Number(row.requested_stock),
    currentVariantStock: row.variant_current_stock == null ? null : Number(row.variant_current_stock),
    reason: row.reason,
    status: row.status,
    requestedBy: {
      id: row.requester_pk,
      name: row.requester_name,
      employeeId: row.requester_employee_id
    },
    reviewedBy: row.reviewer_name || null,
    reviewedAt: sec.toIso(row.reviewed_at),
    reviewNote: row.review_note || null,
    createdAt: sec.toIso(row.created_at),
    canReview:
      Boolean(auth) &&
      row.status === 'pending' &&
      hasPermission(auth.employee.role, 'inventory.approve') &&
      row.requester_pk !== auth.employee.id
  };
}

function serializeDamageReport(row, auth) {
  return {
    id: row.id,
    kind: 'damage_report',
    productId: row.product_id,
    variantId: row.variant_id,
    productName: row.product_name,
    productSku: row.product_sku,
    productImage: row.product_image || null,
    size: row.variant_size,
    color: row.variant_color,
    quantity: Number(row.quantity),
    reason: row.reason,
    notes: row.notes || null,
    status: row.status,
    stockBefore: row.stock_before == null ? null : Number(row.stock_before),
    currentVariantStock: row.variant_current_stock == null ? null : Number(row.variant_current_stock),
    reportedBy: {
      id: row.reporter_pk,
      name: row.reporter_name,
      employeeId: row.reporter_employee_id
    },
    reviewedBy: row.reviewer_name || null,
    reviewedAt: sec.toIso(row.reviewed_at),
    reviewNote: row.review_note || null,
    createdAt: sec.toIso(row.created_at),
    canReview:
      Boolean(auth) &&
      row.status === 'pending' &&
      hasPermission(auth.employee.role, 'inventory.approve') &&
      row.reporter_pk !== auth.employee.id
  };
}

const STOCK_REQUEST_SELECT = `
  SELECT r.*, p.name AS product_name, p.sku AS product_sku, p.image_url AS product_image,
         v.size AS variant_size, v.color AS variant_color, v.stock AS variant_current_stock,
         e.id AS requester_pk, e.name AS requester_name, e.employee_id AS requester_employee_id,
         rv.name AS reviewer_name
  FROM {stock_requests} r
  JOIN {products} p ON p.id = r.product_id
  JOIN {product_variants} v ON v.id = r.variant_id
  JOIN {employees} e ON e.id = r.requested_by
  LEFT JOIN {employees} rv ON rv.id = r.reviewed_by
`;

const DAMAGE_REPORT_SELECT = `
  SELECT d.*, p.name AS product_name, p.sku AS product_sku, p.image_url AS product_image,
         v.size AS variant_size, v.color AS variant_color, v.stock AS variant_current_stock,
         e.id AS reporter_pk, e.name AS reporter_name, e.employee_id AS reporter_employee_id,
         rv.name AS reviewer_name
  FROM {damage_reports} d
  JOIN {products} p ON p.id = d.product_id
  JOIN {product_variants} v ON v.id = d.variant_id
  JOIN {employees} e ON e.id = d.reported_by
  LEFT JOIN {employees} rv ON rv.id = d.reviewed_by
`;

function fillTables(sql, tbl) {
  return sql
    .replace(/\{stock_requests\}/g, tbl('stock_requests'))
    .replace(/\{damage_reports\}/g, tbl('damage_reports'))
    .replace(/\{products\}/g, tbl('products'))
    .replace(/\{product_variants\}/g, tbl('product_variants'))
    .replace(/\{employees\}/g, tbl('employees'));
}

module.exports = function inventoryRoutes(app) {
  const { store, config } = app;
  const { q, one, tbl } = store;
  const fail = app.fail;

  const STOCK_REQUEST_SQL = fillTables(STOCK_REQUEST_SELECT, tbl);
  const DAMAGE_REPORT_SQL = fillTables(DAMAGE_REPORT_SELECT, tbl);

  async function loadProductBundle(productId) {
    const product = await one(`SELECT * FROM ${tbl('products')} WHERE id = $1::uuid`, [productId]);
    if (!product) return null;
    const variants = await q(`SELECT * FROM ${tbl('product_variants')} WHERE product_id = $1::uuid`, [productId]);
    return { product, variants };
  }

  async function loadVariantBundle(variantId) {
    const row = await one(
      `SELECT v.*, p.name AS product_name, p.sku AS product_sku, p.is_active AS product_active
       FROM ${tbl('product_variants')} v JOIN ${tbl('products')} p ON p.id = v.product_id
       WHERE v.id = $1::uuid`,
      [variantId]
    );
    return row;
  }

  async function loadStockRequestById(id) {
    return one(`${STOCK_REQUEST_SQL} WHERE r.id = $1::uuid`, [id]);
  }

  async function loadDamageReportById(id) {
    return one(`${DAMAGE_REPORT_SQL} WHERE d.id = $1::uuid`, [id]);
  }

  async function pendingCountsFor(auth) {
    const canApprove = hasPermission(auth.employee.role, 'inventory.approve');
    if (canApprove) {
      const s = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('stock_requests')} WHERE status = 'pending'`, []);
      const d = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('damage_reports')} WHERE status = 'pending'`, []);
      return { pendingStockRequests: s.n, pendingDamageReports: d.n };
    }
    const s = await one(
      `SELECT COUNT(*)::int AS n FROM ${tbl('stock_requests')} WHERE status = 'pending' AND requested_by = $1::uuid`,
      [auth.employee.id]
    );
    const d = await one(
      `SELECT COUNT(*)::int AS n FROM ${tbl('damage_reports')} WHERE status = 'pending' AND reported_by = $1::uuid`,
      [auth.employee.id]
    );
    return { myPendingRequests: s.n + d.n };
  }

  return [
    {
      method: 'GET',
      path: '/api/employee/inventory/products',
      permission: 'inventory.view',
      handler: async (ctx) => {
        const search = (ctx.query.get('search') || '').trim().toLowerCase().slice(0, 80);
        const category = (ctx.query.get('category') || '').trim().toLowerCase();
        const statusFilter = ctx.query.get('status') || '';
        const includeInactive = ctx.query.get('includeInactive') === 'true' && hasPermission(ctx.auth.employee.role, 'inventory.manage');
        if (statusFilter && !STOCK_STATUSES.includes(statusFilter)) fail(400, 'VALIDATION_ERROR', 'Unknown stock status filter.');

        const productRows = await q(`SELECT * FROM ${tbl('products')} ORDER BY name ASC`, []);
        const variantRows = await q(`SELECT * FROM ${tbl('product_variants')} ORDER BY color ASC, size ASC`, []);
        const variantsByProduct = new Map();
        variantRows.forEach((v) => {
          if (!variantsByProduct.has(v.product_id)) variantsByProduct.set(v.product_id, []);
          variantsByProduct.get(v.product_id).push(v);
        });

        const all = productRows.map((p) => serializeProduct(p, variantsByProduct.get(p.id) || []));
        const active = all.filter((p) => p.isActive);
        const summary = {
          totalProducts: active.length,
          totalUnits: active.reduce((sum, p) => sum + p.totalStock, 0),
          lowStockProducts: active.filter((p) => p.stockStatus === 'low_stock').length,
          outOfStockProducts: active.filter((p) => p.stockStatus === 'out_of_stock').length,
          ...(await pendingCountsFor(ctx.auth))
        };
        const categories = [...new Set(active.map((p) => p.category))].sort();

        let list = includeInactive ? all : active;
        if (search) {
          list = list.filter((p) => {
            const haystack = [p.name, p.sku, p.category, p.description, ...p.colors.map((c) => c.name), ...p.sizes]
              .join(' ')
              .toLowerCase();
            return haystack.includes(search);
          });
        }
        if (category && category !== 'all') list = list.filter((p) => p.category.toLowerCase() === category);
        if (statusFilter) list = list.filter((p) => p.stockStatus === statusFilter);

        return { body: { success: true, products: list, categories, summary } };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/inventory/products/:id',
      permission: 'inventory.view',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Product');
        const bundle = await loadProductBundle(id);
        if (!bundle) fail(404, 'NOT_FOUND', 'Product not found.');
        const canManage = hasPermission(ctx.auth.employee.role, 'inventory.manage');
        if (!bundle.product.is_active && !canManage) fail(404, 'NOT_FOUND', 'Product not found.');
        const product = serializeProduct(bundle.product, bundle.variants);
        const canApprove = hasPermission(ctx.auth.employee.role, 'inventory.approve');
        const stockRequests = await q(
          `${STOCK_REQUEST_SQL} WHERE r.product_id = $1::uuid ${canApprove ? '' : 'AND r.requested_by = $2::uuid'} ORDER BY r.created_at DESC LIMIT 12`,
          canApprove ? [id] : [id, ctx.auth.employee.id]
        );
        const damageReports = await q(
          `${DAMAGE_REPORT_SQL} WHERE d.product_id = $1::uuid ${canApprove ? '' : 'AND d.reported_by = $2::uuid'} ORDER BY d.created_at DESC LIMIT 12`,
          canApprove ? [id] : [id, ctx.auth.employee.id]
        );
        return {
          body: {
            success: true,
            product,
            stockRequests: stockRequests.map((r) => serializeStockRequest(r, ctx.auth)),
            damageReports: damageReports.map((r) => serializeDamageReport(r, ctx.auth))
          }
        };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/inventory/products',
      permission: 'inventory.manage',
      handler: async (ctx) => {
        const sku = sec.str(ctx.body.sku, 'SKU', { min: 2, max: 40, pattern: SKU_RE, message: 'SKU must be 2–40 characters using letters, numbers, dots, dashes, slashes or underscores.' }).toUpperCase();
        const name = sec.str(ctx.body.name, 'Product name', { min: 2, max: 120 });
        const category = sec.str(ctx.body.category, 'Category', { optional: true, max: 60 }) || 'Apparel';
        const description = sec.str(ctx.body.description, 'Description', { optional: true, allowEmpty: true, max: 2000 }) || '';
        const price = sec.num(ctx.body.price, 'Price', { min: 0, max: 10000000, decimals: 2 });
        const imageUrl = optionalImageUrl(ctx.body.imageUrl, 'Image URL');
        const lowStockThreshold = ctx.body.lowStockThreshold === undefined || ctx.body.lowStockThreshold === null || ctx.body.lowStockThreshold === ''
          ? 5
          : sec.int(ctx.body.lowStockThreshold, 'Low-stock threshold', { min: 0, max: 1000 });
        if (!Array.isArray(ctx.body.variants) || ctx.body.variants.length < 1) {
          fail(400, 'VALIDATION_ERROR', 'Add at least one size and colour variant.');
        }
        if (ctx.body.variants.length > 100) fail(400, 'VALIDATION_ERROR', 'A product can have at most 100 variants.');

        const seen = new Set();
        const variants = ctx.body.variants.map((raw, index) => {
          if (!sec.isPlainObject(raw)) fail(400, 'VALIDATION_ERROR', `Variant ${index + 1} is not valid.`);
          const size = sec.str(raw.size, `Variant ${index + 1} size`, { min: 1, max: 20 });
          const color = sec.str(raw.color, `Variant ${index + 1} colour`, { min: 1, max: 30 });
          let colorHex = null;
          if (raw.colorHex !== undefined && raw.colorHex !== null && raw.colorHex !== '') {
            colorHex = sec.str(raw.colorHex, `Variant ${index + 1} colour hex`, { min: 7, max: 7, pattern: HEX_RE, message: 'Colour hex must look like #1A1A1A.' });
          }
          const stock = sec.int(raw.stock, `Variant ${index + 1} stock`, { min: 0, max: 100000 });
          const key = `${size.toLowerCase()}|${color.toLowerCase()}`;
          if (seen.has(key)) fail(400, 'VALIDATION_ERROR', `Duplicate variant: ${size} / ${color}.`);
          seen.add(key);
          return { size, color, colorHex, stock };
        });

        const existing = await one(`SELECT id FROM ${tbl('products')} WHERE sku = $1`, [sku]);
        if (existing) fail(409, 'SKU_EXISTS', 'A product with this SKU already exists.');

        const productId = crypto.randomUUID();
        const now = new Date().toISOString();
        const inserted = await one(
          `INSERT INTO ${tbl('products')}
            (id, sku, name, category, description, price, image_url, is_active, low_stock_threshold, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8, $9::uuid, $10::timestamptz, $10::timestamptz) RETURNING *`,
          [productId, sku, name, category, description, price, imageUrl, lowStockThreshold, ctx.auth.employee.id, now]
        );
        for (const v of variants) {
          await q(
            `INSERT INTO ${tbl('product_variants')} (id, product_id, size, color, color_hex, stock, created_at, updated_at)
             VALUES ($1, $2::uuid, $3, $4, $5, $6, $7::timestamptz, $7::timestamptz)`,
            [crypto.randomUUID(), productId, v.size, v.color, v.colorHex, v.stock, now]
          );
        }
        const bundle = await loadProductBundle(productId);
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'inventory.product_created',
          entityType: 'product',
          entityId: productId,
          details: { sku, name, variants: variants.length }
        });
        return { status: 201, body: { success: true, product: serializeProduct(bundle.product, bundle.variants) } };
      }
    },
    {
      method: 'PATCH',
      path: '/api/employee/inventory/products/:id',
      permission: 'inventory.manage',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Product');
        const bundle = await loadProductBundle(id);
        if (!bundle) fail(404, 'NOT_FOUND', 'Product not found.');
        const updates = {};
        if (ctx.body.name !== undefined) updates.name = sec.str(ctx.body.name, 'Product name', { min: 2, max: 120 });
        if (ctx.body.category !== undefined) updates.category = sec.str(ctx.body.category, 'Category', { min: 2, max: 60 });
        if (ctx.body.description !== undefined) updates.description = sec.str(ctx.body.description, 'Description', { optional: true, allowEmpty: true, max: 2000 }) || '';
        if (ctx.body.price !== undefined) updates.price = sec.num(ctx.body.price, 'Price', { min: 0, max: 10000000, decimals: 2 });
        if (ctx.body.imageUrl !== undefined) {
          updates.image_url = optionalImageUrl(ctx.body.imageUrl, 'Image URL');
        }
        if (ctx.body.lowStockThreshold !== undefined) {
          updates.low_stock_threshold = sec.int(ctx.body.lowStockThreshold, 'Low-stock threshold', { min: 0, max: 1000 });
        }
        if (ctx.body.isActive !== undefined) updates.is_active = sec.bool(ctx.body.isActive, 'Active status');
        if (!Object.keys(updates).length) {
          return { body: { success: true, product: serializeProduct(bundle.product, bundle.variants), changed: false } };
        }
        updates.updated_at = new Date().toISOString();
        const sets = [];
        const params = [];
        Object.entries(updates).forEach(([col, val]) => {
          params.push(val);
          sets.push(`${col} = $${params.length}`);
        });
        params.push(id);
        await q(`UPDATE ${tbl('products')} SET ${sets.join(', ')} WHERE id = $${params.length}::uuid`, params);
        const refreshed = await loadProductBundle(id);
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'inventory.product_updated',
          entityType: 'product',
          entityId: id,
          details: { fields: Object.keys(updates).filter((k) => k !== 'updated_at') }
        });
        return { body: { success: true, product: serializeProduct(refreshed.product, refreshed.variants), changed: true } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/inventory/products/:id/variants',
      permission: 'inventory.manage',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Product');
        const bundle = await loadProductBundle(id);
        if (!bundle) fail(404, 'NOT_FOUND', 'Product not found.');
        const size = sec.str(ctx.body.size, 'Size', { min: 1, max: 20 });
        const color = sec.str(ctx.body.color, 'Colour', { min: 1, max: 30 });
        let colorHex = null;
        if (ctx.body.colorHex !== undefined && ctx.body.colorHex !== null && ctx.body.colorHex !== '') {
          colorHex = sec.str(ctx.body.colorHex, 'Colour hex', { min: 7, max: 7, pattern: HEX_RE, message: 'Colour hex must look like #1A1A1A.' });
        }
        const stock = sec.int(ctx.body.stock, 'Stock', { min: 0, max: 100000 });
        const duplicate = bundle.variants.find(
          (v) => v.size.toLowerCase() === size.toLowerCase() && v.color.toLowerCase() === color.toLowerCase()
        );
        if (duplicate) fail(409, 'VARIANT_EXISTS', 'A variant with this size and colour already exists.');
        const now = new Date().toISOString();
        await q(
          `INSERT INTO ${tbl('product_variants')} (id, product_id, size, color, color_hex, stock, created_at, updated_at)
           VALUES ($1, $2::uuid, $3, $4, $5, $6, $7::timestamptz, $7::timestamptz)`,
          [crypto.randomUUID(), id, size, color, colorHex, stock, now]
        );
        await q(`UPDATE ${tbl('products')} SET updated_at = $1::timestamptz WHERE id = $2::uuid`, [now, id]);
        const refreshed = await loadProductBundle(id);
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'inventory.variant_added',
          entityType: 'product',
          entityId: id,
          details: { size, color, stock }
        });
        return { status: 201, body: { success: true, product: serializeProduct(refreshed.product, refreshed.variants) } };
      }
    },
    {
      method: 'PATCH',
      path: '/api/employee/inventory/variants/:id',
      permission: 'inventory.manage',
      handler: async (ctx) => {
        const variantId = sec.uuid(ctx.params.id, 'Variant');
        const variant = await loadVariantBundle(variantId);
        if (!variant) fail(404, 'NOT_FOUND', 'Variant not found.');
        const stock = sec.int(ctx.body.stock, 'Stock', { min: 0, max: 100000 });
        const reason = sec.str(ctx.body.reason, 'Reason', { optional: true, max: 200 }) || 'Manual stock adjustment';
        const now = new Date().toISOString();
        await q(`UPDATE ${tbl('product_variants')} SET stock = $1, updated_at = $2::timestamptz WHERE id = $3::uuid`, [stock, now, variantId]);
        await q(`UPDATE ${tbl('products')} SET updated_at = $1::timestamptz WHERE id = $2::uuid`, [now, variant.product_id]);
        const refreshed = await loadProductBundle(variant.product_id);
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'inventory.stock_adjusted',
          entityType: 'variant',
          entityId: variantId,
          details: { productId: variant.product_id, from: Number(variant.stock), to: stock, reason }
        });
        return { body: { success: true, product: serializeProduct(refreshed.product, refreshed.variants) } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/inventory/stock-requests',
      permission: 'inventory.update',
      handler: async (ctx) => {
        const variantId = sec.uuid(ctx.body.variantId, 'Variant');
        const requestedStock = sec.int(ctx.body.requestedStock, 'Requested stock', { min: 0, max: 100000 });
        const reason = sec.str(ctx.body.reason, 'Reason', { min: 3, max: 300 });
        const variant = await loadVariantBundle(variantId);
        if (!variant) fail(404, 'NOT_FOUND', 'Product variant not found.');
        if (!variant.product_active) fail(409, 'PRODUCT_INACTIVE', 'This product is inactive. Choose an active product.');
        if (Number(variant.stock) === requestedStock) {
          fail(409, 'NO_CHANGE', `The requested stock matches the current stock (${variant.stock} units).`);
        }
        const duplicate = await one(
          `SELECT id FROM ${tbl('stock_requests')} WHERE variant_id = $1::uuid AND requested_by = $2::uuid AND status = 'pending' LIMIT 1`,
          [variantId, ctx.auth.employee.id]
        );
        if (duplicate) fail(409, 'DUPLICATE_REQUEST', 'You already have a pending stock request for this variant.');
        const id = crypto.randomUUID();
        await q(
          `INSERT INTO ${tbl('stock_requests')}
            (id, product_id, variant_id, current_stock, requested_stock, reason, status, requested_by, created_at)
           VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6, 'pending', $7::uuid, $8::timestamptz)`,
          [id, variant.product_id, variantId, Number(variant.stock), requestedStock, reason, ctx.auth.employee.id, new Date().toISOString()]
        );
        const approvers = await store.approverIds('inventory.approve', ctx.auth.employee.id);
        await store.notifyMany(approvers, {
          type: 'inventory',
          title: 'Stock update requested',
          body: `${ctx.auth.employee.name} requested ${variant.product_name} (${variant.size} / ${variant.color}) stock change from ${variant.stock} to ${requestedStock}.`,
          data: { screen: 'Inventory', requestId: id }
        });
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'inventory.stock_requested',
          entityType: 'stock_request',
          entityId: id,
          details: { productId: variant.product_id, variantId, from: Number(variant.stock), to: requestedStock }
        });
        const row = await loadStockRequestById(id);
        return { status: 201, body: { success: true, request: serializeStockRequest(row, ctx.auth) } };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/inventory/stock-requests',
      permission: 'inventory.view',
      handler: async (ctx) => {
        const canApprove = hasPermission(ctx.auth.employee.role, 'inventory.approve');
        const scope = ctx.query.get('scope') || (canApprove ? 'all' : 'mine');
        if (scope === 'all' && !canApprove) fail(403, 'FORBIDDEN', 'You do not have permission to view all stock requests.');
        const status = ctx.query.get('status') || 'all';
        if (status !== 'all' && !REVIEW_STATUSES.includes(status)) fail(400, 'VALIDATION_ERROR', 'Unknown status filter.');
        const conditions = [];
        const params = [];
        if (scope !== 'all') {
          params.push(ctx.auth.employee.id);
          conditions.push(`r.requested_by = $${params.length}::uuid`);
        }
        if (status !== 'all') {
          params.push(status);
          conditions.push(`r.status = $${params.length}`);
        }
        const rows = await q(
          `${STOCK_REQUEST_SQL} ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
           ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC LIMIT 150`,
          params
        );
        const serialized = rows.map((r) => serializeStockRequest(r, ctx.auth));
        const summary = { pending: 0, approved: 0, rejected: 0 };
        serialized.forEach((r) => { summary[r.status] += 1; });
        return { body: { success: true, scope, requests: serialized, summary } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/inventory/stock-requests/:id/decision',
      permission: 'inventory.approve',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Stock request');
        const decision = sec.oneOf(ctx.body.decision, 'Decision', ['approved', 'rejected']);
        const note = sec.str(ctx.body.note, 'Note', { optional: true, max: 300 });
        const request = await one(`SELECT * FROM ${tbl('stock_requests')} WHERE id = $1::uuid`, [id]);
        if (!request) fail(404, 'NOT_FOUND', 'Stock request not found.');
        if (request.status !== 'pending') fail(409, 'ALREADY_REVIEWED', 'This stock request has already been processed.');
        if (request.requested_by === ctx.auth.employee.id) {
          fail(403, 'SELF_APPROVAL', 'You cannot review your own stock request. Ask another manager or owner.');
        }
        const now = new Date().toISOString();
        if (decision === 'approved') {
          const variant = await loadVariantBundle(request.variant_id);
          if (!variant) fail(404, 'NOT_FOUND', 'The product variant no longer exists.');
          if (!variant.product_active) fail(409, 'PRODUCT_INACTIVE', 'This product is inactive. Reject the request or reactivate the product first.');
          await q(`UPDATE ${tbl('product_variants')} SET stock = $1, updated_at = $2::timestamptz WHERE id = $3::uuid`, [
            Number(request.requested_stock),
            now,
            request.variant_id
          ]);
          await q(`UPDATE ${tbl('products')} SET updated_at = $1::timestamptz WHERE id = $2::uuid`, [now, request.product_id]);
        }
        await q(
          `UPDATE ${tbl('stock_requests')} SET status = $1, reviewed_by = $2::uuid, reviewed_at = $3::timestamptz, review_note = $4 WHERE id = $5::uuid`,
          [decision, ctx.auth.employee.id, now, note, id]
        );
        const row = await loadStockRequestById(id);
        await store.notify(row.requester_pk, {
          type: 'inventory',
          title: `Stock request ${decision}`,
          body:
            decision === 'approved'
              ? `${row.product_name} (${row.variant_size} / ${row.variant_color}) stock updated from ${row.current_stock} to ${row.requested_stock} units.${note ? ` Note: ${note}` : ''}`
              : `Your stock request for ${row.product_name} (${row.variant_size} / ${row.variant_color}) was rejected by ${ctx.auth.employee.name}.${note ? ` Note: ${note}` : ''}`,
          data: { screen: 'Inventory', productId: row.product_id, requestId: id }
        });
        await store.logActivity({
          employee: ctx.auth.employee,
          action: `inventory.stock_request_${decision}`,
          entityType: 'stock_request',
          entityId: id,
          details: { productId: row.product_id, variantId: row.variant_id, from: Number(row.current_stock), to: Number(row.requested_stock) }
        });
        return { body: { success: true, request: serializeStockRequest(row, ctx.auth) } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/inventory/damage-reports',
      permission: 'inventory.update',
      handler: async (ctx) => {
        const variantId = sec.uuid(ctx.body.variantId, 'Variant');
        const quantity = sec.int(ctx.body.quantity, 'Quantity', { min: 1, max: 100000 });
        const reason = sec.str(ctx.body.reason, 'Reason', { min: 3, max: 200 });
        const notes = sec.str(ctx.body.notes, 'Notes', { optional: true, max: 500 });
        const variant = await loadVariantBundle(variantId);
        if (!variant) fail(404, 'NOT_FOUND', 'Product variant not found.');
        if (!variant.product_active) fail(409, 'PRODUCT_INACTIVE', 'This product is inactive.');
        if (quantity > Number(variant.stock)) {
          fail(400, 'INSUFFICIENT_STOCK', `Only ${variant.stock} unit(s) are in stock for this variant.`);
        }
        const id = crypto.randomUUID();
        await q(
          `INSERT INTO ${tbl('damage_reports')}
            (id, product_id, variant_id, quantity, reason, notes, status, reported_by, stock_before, created_at)
           VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6, 'pending', $7::uuid, $8, $9::timestamptz)`,
          [id, variant.product_id, variantId, quantity, reason, notes, ctx.auth.employee.id, Number(variant.stock), new Date().toISOString()]
        );
        const approvers = await store.approverIds('inventory.approve', ctx.auth.employee.id);
        await store.notifyMany(approvers, {
          type: 'inventory',
          title: 'Damaged stock reported',
          body: `${ctx.auth.employee.name} reported ${quantity} damaged unit(s) of ${variant.product_name} (${variant.size} / ${variant.color}): ${reason}.`,
          data: { screen: 'Inventory', reportId: id }
        });
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'inventory.damage_reported',
          entityType: 'damage_report',
          entityId: id,
          details: { productId: variant.product_id, variantId, quantity, reason }
        });
        const row = await loadDamageReportById(id);
        return { status: 201, body: { success: true, report: serializeDamageReport(row, ctx.auth) } };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/inventory/damage-reports',
      permission: 'inventory.view',
      handler: async (ctx) => {
        const canApprove = hasPermission(ctx.auth.employee.role, 'inventory.approve');
        const scope = ctx.query.get('scope') || (canApprove ? 'all' : 'mine');
        if (scope === 'all' && !canApprove) fail(403, 'FORBIDDEN', 'You do not have permission to view all damage reports.');
        const status = ctx.query.get('status') || 'all';
        if (status !== 'all' && !REVIEW_STATUSES.includes(status)) fail(400, 'VALIDATION_ERROR', 'Unknown status filter.');
        const conditions = [];
        const params = [];
        if (scope !== 'all') {
          params.push(ctx.auth.employee.id);
          conditions.push(`d.reported_by = $${params.length}::uuid`);
        }
        if (status !== 'all') {
          params.push(status);
          conditions.push(`d.status = $${params.length}`);
        }
        const rows = await q(
          `${DAMAGE_REPORT_SQL} ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
           ORDER BY CASE d.status WHEN 'pending' THEN 0 ELSE 1 END, d.created_at DESC LIMIT 150`,
          params
        );
        const serialized = rows.map((r) => serializeDamageReport(r, ctx.auth));
        const summary = { pending: 0, approved: 0, rejected: 0 };
        serialized.forEach((r) => { summary[r.status] += 1; });
        return { body: { success: true, scope, reports: serialized, summary } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/inventory/damage-reports/:id/decision',
      permission: 'inventory.approve',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Damage report');
        const decision = sec.oneOf(ctx.body.decision, 'Decision', ['approved', 'rejected']);
        const note = sec.str(ctx.body.note, 'Note', { optional: true, max: 300 });
        const report = await one(`SELECT * FROM ${tbl('damage_reports')} WHERE id = $1::uuid`, [id]);
        if (!report) fail(404, 'NOT_FOUND', 'Damage report not found.');
        if (report.status !== 'pending') fail(409, 'ALREADY_REVIEWED', 'This damage report has already been processed.');
        if (report.reported_by === ctx.auth.employee.id) {
          fail(403, 'SELF_APPROVAL', 'You cannot review a damage report you submitted. Ask another manager or owner.');
        }
        const now = new Date().toISOString();
        if (decision === 'approved') {
          const variant = await loadVariantBundle(report.variant_id);
          if (!variant) fail(404, 'NOT_FOUND', 'The product variant no longer exists.');
          const stock = Number(variant.stock);
          const qty = Number(report.quantity);
          if (stock < qty) {
            fail(409, 'INSUFFICIENT_STOCK', `Approving this report needs ${qty} unit(s) but only ${stock} are in stock. Reject it or adjust stock first.`);
          }
          await q(`UPDATE ${tbl('product_variants')} SET stock = $1, updated_at = $2::timestamptz WHERE id = $3::uuid`, [
            stock - qty,
            now,
            report.variant_id
          ]);
          await q(`UPDATE ${tbl('products')} SET updated_at = $1::timestamptz WHERE id = $2::uuid`, [now, report.product_id]);
        }
        await q(
          `UPDATE ${tbl('damage_reports')} SET status = $1, reviewed_by = $2::uuid, reviewed_at = $3::timestamptz, review_note = $4 WHERE id = $5::uuid`,
          [decision, ctx.auth.employee.id, now, note, id]
        );
        const row = await loadDamageReportById(id);
        await store.notify(row.reporter_pk, {
          type: 'inventory',
          title: `Damage report ${decision}`,
          body:
            decision === 'approved'
              ? `${row.quantity} unit(s) of ${row.product_name} (${row.variant_size} / ${row.variant_color}) were written off and removed from stock.${note ? ` Note: ${note}` : ''}`
              : `Your damage report for ${row.product_name} (${row.variant_size} / ${row.variant_color}) was rejected by ${ctx.auth.employee.name}.${note ? ` Note: ${note}` : ''}`,
          data: { screen: 'Inventory', productId: row.product_id, reportId: id }
        });
        await store.logActivity({
          employee: ctx.auth.employee,
          action: `inventory.damage_report_${decision}`,
          entityType: 'damage_report',
          entityId: id,
          details: { productId: row.product_id, variantId: row.variant_id, quantity: Number(row.quantity) }
        });
        return { body: { success: true, report: serializeDamageReport(row, ctx.auth) } };
      }
    }
  ];
};
