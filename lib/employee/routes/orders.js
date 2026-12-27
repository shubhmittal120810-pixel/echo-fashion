'use strict';

const crypto = require('crypto');
const sec = require('../security');
const { hasPermission, ROLE_LABELS } = require('../permissions');

const ORDER_STATUSES = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'];
const OPEN_STATUSES = ['pending', 'confirmed', 'processing', 'packed', 'shipped'];
const NEXT_STATUSES = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'returned'],
  delivered: ['returned'],
  cancelled: [],
  returned: []
};
const PAYMENT_METHODS = ['prepaid', 'cod', 'other'];
const PAYMENT_STATUSES = ['pending', 'paid', 'refunded'];
const SOURCES = ['website', 'instagram', 'whatsapp', 'store', 'phone', 'other'];
const PIN_RE = /^[0-9]{6}$/;
const ORDER_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function inr(amount) {
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Number(amount) || 0)}`;
}

function shortOrderNumberSuffix() {
  let out = '';
  const bytes = crypto.randomBytes(4);
  for (let i = 0; i < 4; i += 1) out += ORDER_CODE_ALPHABET[bytes[i] % ORDER_CODE_ALPHABET.length];
  return out;
}

function escapeLike(value) {
  return value.replace(/[%_\\]/g, (m) => `\\${m}`);
}

function serializeOrderListItem(row, piiAllowed) {
  return {
    id: row.id,
    orderNumber: row.order_number,
    customerName: piiAllowed ? row.customer_name : sec.maskName(row.customer_name),
    customerPhone: piiAllowed ? row.customer_phone : sec.maskPhone(row.customer_phone),
    city: row.city || null,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMethod: row.payment_method,
    source: row.source,
    totalAmount: Number(row.total_amount),
    itemCount: Number(row.item_count || 0),
    unitCount: Number(row.unit_count || 0),
    firstItem: row.first_item || null,
    placedAt: sec.toIso(row.placed_at),
    updatedAt: sec.toIso(row.updated_at)
  };
}

function serializeOrderDetail(order, items, piiAllowed, canUpdate) {
  const customer = piiAllowed
    ? {
        name: order.customer_name,
        phone: order.customer_phone,
        email: order.customer_email || null,
        address: order.shipping_address || null,
        city: order.city || null,
        state: order.state || null,
        pincode: order.pincode || null,
        masked: false
      }
    : {
        name: sec.maskName(order.customer_name),
        phone: sec.maskPhone(order.customer_phone),
        email: order.customer_email ? sec.maskEmail(order.customer_email) : null,
        address: order.shipping_address ? '•••••• (hidden)' : null,
        city: order.city || null,
        state: order.state || null,
        pincode: order.pincode ? sec.maskPincode(order.pincode) : null,
        masked: true
      };
  return {
    id: order.id,
    orderNumber: order.order_number,
    status: order.status,
    paymentStatus: order.payment_status,
    paymentMethod: order.payment_method,
    source: order.source,
    totalAmount: Number(order.total_amount),
    notes: order.notes || null,
    customer,
    piiMasked: !piiAllowed,
    items: items.map((it) => ({
      id: it.id,
      variantId: it.variant_id || null,
      productName: it.product_name,
      sku: it.sku || null,
      size: it.size || null,
      color: it.color || null,
      quantity: Number(it.quantity),
      unitPrice: Number(it.unit_price),
      lineTotal: Number(it.line_total)
    })),
    placedAt: sec.toIso(order.placed_at),
    updatedAt: sec.toIso(order.updated_at),
    createdByName: order.created_by_name || null,
    statusUpdatedByName: order.status_updated_by_name || null,
    allowedNextStatuses: canUpdate ? NEXT_STATUSES[order.status] || [] : []
  };
}

const ORDER_DETAIL_SELECT = (tbl) => `
  SELECT o.*, c.name AS created_by_name, u.name AS status_updated_by_name
  FROM ${tbl('orders')} o
  LEFT JOIN ${tbl('employees')} c ON c.id = o.created_by
  LEFT JOIN ${tbl('employees')} u ON u.id = o.status_updated_by
`;

async function computeOrderStats(store) {
  const { q, one, tbl } = store;
  const rows = await q(`SELECT status, COUNT(*)::int AS n, COALESCE(SUM(total_amount), 0)::float8 AS value FROM ${tbl('orders')} GROUP BY status`, []);
  const byStatus = ORDER_STATUSES.map((status) => {
    const row = rows.find((r) => r.status === status);
    return { status, count: row ? row.n : 0, value: row ? sec.round2(row.value) : 0 };
  });
  const countOf = (status) => (byStatus.find((s) => s.status === status) || { count: 0 }).count;
  const valueOf = (status) => (byStatus.find((s) => s.status === status) || { value: 0 }).value;
  const sumStatus = (statuses) => statuses.reduce((sum, s) => sum + valueOf(s), 0);
  const sumCount = (statuses) => statuses.reduce((sum, s) => sum + countOf(s), 0);

  const now = new Date();
  const todayStart = new Date(`${sec.istDateStr(now)}T00:00:00+05:30`).toISOString();
  const last30 = new Date(now.getTime() - 30 * 86400000).toISOString();
  const today = await one(
    `SELECT COUNT(*)::int AS n, COALESCE(SUM(total_amount), 0)::float8 AS value FROM ${tbl('orders')} WHERE placed_at >= $1::timestamptz`,
    [todayStart]
  );
  const recent = await one(
    `SELECT COUNT(*)::int AS n, COALESCE(SUM(total_amount), 0)::float8 AS value FROM ${tbl('orders')} WHERE placed_at >= $1::timestamptz`,
    [last30]
  );
  return {
    totalOrders: byStatus.reduce((sum, s) => sum + s.count, 0),
    openOrders: sumCount(OPEN_STATUSES),
    pendingOrders: countOf('pending'),
    deliveredOrders: countOf('delivered'),
    completedOrders: countOf('delivered'),
    cancelledOrders: sumCount(['cancelled', 'returned']),
    totalValue: sec.round2(sumStatus([...OPEN_STATUSES, 'delivered'])),
    openValue: sec.round2(sumStatus(OPEN_STATUSES)),
    deliveredValue: sec.round2(valueOf('delivered')),
    todayOrders: today.n,
    todayValue: sec.round2(today.value),
    last30Orders: recent.n,
    last30Value: sec.round2(recent.value),
    byStatus
  };
}

module.exports = function orderRoutes(app) {
  const { store } = app;
  const { q, one, tbl } = store;
  const fail = app.fail;

  async function loadOrderDetailRow(id) {
    return one(`${ORDER_DETAIL_SELECT(tbl)} WHERE o.id = $1::uuid`, [id]);
  }

  async function loadItems(orderId) {
    return q(`SELECT * FROM ${tbl('order_items')} WHERE order_id = $1::uuid ORDER BY id ASC`, [orderId]);
  }

  async function generateOrderNumber() {
    const datePart = sec.istDateStr().replace(/-/g, '');
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = `ECHO-${datePart}-${shortOrderNumberSuffix()}`;
      const existing = await one(`SELECT id FROM ${tbl('orders')} WHERE order_number = $1`, [candidate]);
      if (!existing) return candidate;
    }
    return `ECHO-${datePart}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  }

  async function restoreStock(decremented) {
    for (const entry of decremented) {
      await q(`UPDATE ${tbl('product_variants')} SET stock = stock + $1, updated_at = $2::timestamptz WHERE id = $3::uuid`, [
        entry.quantity,
        new Date().toISOString(),
        entry.variantId
      ]);
    }
  }

  return [
    {
      method: 'GET',
      path: '/api/employee/orders/stats',
      permission: 'stats.view',
      handler: async () => ({ body: { success: true, stats: await computeOrderStats(store) } })
    },
    {
      method: 'GET',
      path: '/api/employee/orders',
      permission: 'orders.view',
      handler: async (ctx) => {
        const piiAllowed = hasPermission(ctx.auth.employee.role, 'orders.pii');
        const page = Math.max(1, sec.int(ctx.query.get('page') || 1, 'Page', { min: 1, max: 100000 }));
        const limit = sec.int(ctx.query.get('limit') || 20, 'Limit', { min: 1, max: 50 });
        const search = (ctx.query.get('search') || '').trim().slice(0, 80);
        const status = ctx.query.get('status') || '';
        const group = ctx.query.get('group') || '';
        if (status && !ORDER_STATUSES.includes(status)) fail(400, 'VALIDATION_ERROR', 'Unknown order status filter.');
        const where = [];
        const params = [];
        const push = (value) => {
          params.push(value);
          return `$${params.length}`;
        };
        if (status) where.push(`o.status = ${push(status)}`);
        if (group) {
          let groupStatuses;
          if (group === 'pending' || group === 'open') groupStatuses = OPEN_STATUSES;
          else if (group === 'completed') groupStatuses = ['delivered'];
          else if (group === 'cancelled') groupStatuses = ['cancelled', 'returned'];
          else fail(400, 'VALIDATION_ERROR', 'Unknown order group filter.');
          const placeholders = groupStatuses.map((s) => push(s));
          where.push(`o.status IN (${placeholders.join(', ')})`);
        }
        if (search) {
          const like = push(`%${escapeLike(search)}%`);
          where.push(
            `(o.order_number ILIKE ${like} OR o.customer_name ILIKE ${like} OR o.customer_phone ILIKE ${like} OR o.city ILIKE ${like}
              OR EXISTS (SELECT 1 FROM ${tbl('order_items')} oi WHERE oi.order_id = o.id AND (oi.product_name ILIKE ${like} OR oi.sku ILIKE ${like})))`
          );
        }
        const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
        const countRow = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('orders')} o ${whereSql}`, params);
        const total = countRow ? countRow.n : 0;
        const offset = (page - 1) * limit;
        const limitParam = push(limit);
        const offsetParam = push(offset);
        const rows = await q(
          `SELECT o.*,
             (SELECT COUNT(*)::int FROM ${tbl('order_items')} oi WHERE oi.order_id = o.id) AS item_count,
             (SELECT COALESCE(SUM(oi.quantity), 0)::int FROM ${tbl('order_items')} oi WHERE oi.order_id = o.id) AS unit_count,
             (SELECT oi.product_name FROM ${tbl('order_items')} oi WHERE oi.order_id = o.id ORDER BY oi.id ASC LIMIT 1) AS first_item
           FROM ${tbl('orders')} o ${whereSql}
           ORDER BY o.placed_at DESC, o.id DESC
           LIMIT ${limitParam} OFFSET ${offsetParam}`,
          params
        );
        return {
          body: {
            success: true,
            orders: rows.map((r) => serializeOrderListItem(r, piiAllowed)),
            pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
          }
        };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/orders',
      permission: 'orders.create',
      handler: async (ctx) => {
        const body = ctx.body;
        const customerName = sec.str(body.customerName, 'Customer name', { min: 2, max: 80 });
        const customerPhone = sec.phone(body.customerPhone, 'Customer phone');
        const customerEmail = sec.email(body.customerEmail, 'Customer email', { optional: true });
        const shippingAddress = sec.str(body.shippingAddress, 'Shipping address', { optional: true, max: 300 });
        const city = sec.str(body.city, 'City', { optional: true, max: 80 });
        const state = sec.str(body.state, 'State', { optional: true, max: 80 });
        let pincode = sec.str(body.pincode, 'PIN code', { optional: true, max: 10 });
        if (pincode && !PIN_RE.test(pincode)) fail(400, 'VALIDATION_ERROR', 'PIN code must be 6 digits.');
        const notes = sec.str(body.notes, 'Notes', { optional: true, max: 500 });
        const source = sec.oneOf(body.source || 'other', 'Order source', SOURCES);
        const paymentMethod = sec.oneOf(body.paymentMethod || 'cod', 'Payment method', PAYMENT_METHODS);
        const paymentStatus = sec.oneOf(body.paymentStatus || 'pending', 'Payment status', PAYMENT_STATUSES);
        if (!Array.isArray(body.items) || body.items.length < 1) fail(400, 'VALIDATION_ERROR', 'Add at least one item to the order.');
        if (body.items.length > 50) fail(400, 'VALIDATION_ERROR', 'An order can have at most 50 items.');

        // Resolve items and aggregate stock needed per catalog variant.
        const stockNeeded = new Map();
        const resolved = [];
        for (let i = 0; i < body.items.length; i += 1) {
          const raw = body.items[i];
          const n = i + 1;
          if (!sec.isPlainObject(raw)) fail(400, 'VALIDATION_ERROR', `Item ${n} is not valid.`);
          const quantity = sec.int(raw.quantity, `Item ${n} quantity`, { min: 1, max: 100 });
          if (raw.variantId !== undefined && raw.variantId !== null && raw.variantId !== '') {
            const variantId = sec.uuid(raw.variantId, `Item ${n} variant`);
            const variant = await one(
              `SELECT v.*, p.name AS product_name, p.sku AS product_sku, p.price, p.is_active AS product_active
               FROM ${tbl('product_variants')} v JOIN ${tbl('products')} p ON p.id = v.product_id WHERE v.id = $1::uuid`,
              [variantId]
            );
            if (!variant) fail(400, 'VALIDATION_ERROR', `Item ${n}: product variant not found.`);
            if (!variant.product_active) fail(400, 'VALIDATION_ERROR', `Item ${n}: ${variant.product_name} is inactive.`);
            stockNeeded.set(variantId, (stockNeeded.get(variantId) || 0) + quantity);
            resolved.push({
              variantId,
              productName: variant.product_name,
              sku: variant.product_sku,
              size: variant.size,
              color: variant.color,
              quantity,
              unitPrice: Number(variant.price),
              meta: `${variant.product_name} (${variant.size} / ${variant.color})`
            });
          } else {
            const name = sec.str(raw.name, `Item ${n} name`, { min: 2, max: 120 });
            const sku = sec.str(raw.sku, `Item ${n} SKU`, { optional: true, max: 40 });
            const size = sec.str(raw.size, `Item ${n} size`, { optional: true, max: 20 });
            const color = sec.str(raw.color, `Item ${n} colour`, { optional: true, max: 30 });
            const unitPrice = sec.num(raw.unitPrice, `Item ${n} unit price`, { min: 0, max: 10000000, decimals: 2 });
            resolved.push({
              variantId: null,
              productName: name,
              sku,
              size,
              color,
              quantity,
              unitPrice,
              meta: name
            });
          }
        }
        for (const item of resolved) {
          item.lineTotal = sec.round2(item.quantity * item.unitPrice);
        }
        const totalAmount = sec.round2(resolved.reduce((sum, it) => sum + it.lineTotal, 0));

        // Pre-check stock levels.
        for (const [variantId, needed] of stockNeeded.entries()) {
          const row = await one(
            `SELECT v.stock, v.size, v.color, p.name FROM ${tbl('product_variants')} v JOIN ${tbl('products')} p ON p.id = v.product_id WHERE v.id = $1::uuid`,
            [variantId]
          );
          if (!row) fail(400, 'VALIDATION_ERROR', 'A selected product variant no longer exists.');
          if (Number(row.stock) < needed) {
            fail(409, 'INSUFFICIENT_STOCK', `Insufficient stock for ${row.name} (${row.size} / ${row.color}): ${row.stock} available, ${needed} needed.`);
          }
        }

        // Atomically decrement stock; compensate if any update loses a race.
        const now = new Date().toISOString();
        const decremented = [];
        try {
          for (const [variantId, needed] of stockNeeded.entries()) {
            const updated = await one(
              `UPDATE ${tbl('product_variants')} SET stock = stock - $1, updated_at = $2::timestamptz WHERE id = $3::uuid AND stock >= $1 RETURNING id, stock`,
              [needed, now, variantId]
            );
            if (!updated) {
              await restoreStock(decremented);
              decremented.length = 0;
              fail(409, 'INSUFFICIENT_STOCK', 'Stock changed while placing the order. Please review quantities and try again.');
            }
            decremented.push({ variantId, quantity: needed });
          }
        } catch (err) {
          if (decremented.length) await restoreStock(decremented);
          throw err;
        }

        // Create order + items; restore stock if anything fails.
        const orderId = crypto.randomUUID();
        let orderNumber = null;
        try {
          orderNumber = await generateOrderNumber();
          await q(
            `INSERT INTO ${tbl('orders')}
              (id, order_number, customer_name, customer_phone, customer_email, shipping_address, city, state, pincode,
               total_amount, payment_method, payment_status, status, source, notes, placed_at, updated_at, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'pending', $13, $14, $15::timestamptz, $15::timestamptz, $16::uuid)`,
            [
              orderId, orderNumber, customerName, customerPhone, customerEmail, shippingAddress, city, state, pincode || null,
              totalAmount, paymentMethod, paymentStatus, source, notes, now, ctx.auth.employee.id
            ]
          );
          for (const item of resolved) {
            await q(
              `INSERT INTO ${tbl('order_items')} (id, order_id, variant_id, product_name, sku, size, color, quantity, unit_price, line_total)
               VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10)`,
              [
                crypto.randomUUID(), orderId, item.variantId, item.productName, item.sku || null, item.size || null,
                item.color || null, item.quantity, item.unitPrice, item.lineTotal
              ]
            );
          }
        } catch (err) {
          await restoreStock(decremented);
          throw err;
        }

        const approvers = await store.approverIds('stats.view', ctx.auth.employee.id);
        await store.notifyMany(approvers, {
          type: 'order',
          title: 'New order created',
          body: `Order ${orderNumber} for ${inr(totalAmount)} was created by ${ctx.auth.employee.name}.`,
          data: { screen: 'OrderDetail', orderId }
        });
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'order.created',
          entityType: 'order',
          entityId: orderId,
          details: { orderNumber, totalAmount, itemCount: resolved.length, source }
        });

        const order = await loadOrderDetailRow(orderId);
        const items = await loadItems(orderId);
        const piiAllowed = hasPermission(ctx.auth.employee.role, 'orders.pii');
        return {
          status: 201,
          body: { success: true, order: serializeOrderDetail(order, items, piiAllowed, true) }
        };
      }
    },
    {
      // Lightweight, sellable catalogue for taking orders without exposing stock management screens.
      method: 'GET',
      path: '/api/employee/orders/catalog',
      permission: 'orders.create',
      handler: async () => {
        const products = await q(
          `SELECT id, name, sku, category, price, image_url FROM ${tbl('products')} WHERE is_active = TRUE ORDER BY name ASC LIMIT 300`,
          []
        );
        const variants = await q(
          `SELECT v.id, v.product_id, v.size, v.color, v.stock
           FROM ${tbl('product_variants')} v JOIN ${tbl('products')} p ON p.id = v.product_id
           WHERE p.is_active = TRUE ORDER BY v.color ASC, v.size ASC`,
          []
        );
        const byProduct = new Map();
        variants.forEach((v) => {
          if (!byProduct.has(v.product_id)) byProduct.set(v.product_id, []);
          byProduct.get(v.product_id).push({ id: v.id, size: v.size, color: v.color, stock: Number(v.stock) });
        });
        return {
          body: {
            success: true,
            products: products.map((p) => ({
              id: p.id,
              name: p.name,
              sku: p.sku,
              category: p.category,
              price: Number(p.price),
              imageUrl: p.image_url || null,
              variants: byProduct.get(p.id) || []
            }))
          }
        };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/orders/:id',
      permission: 'orders.view',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Order');
        const order = await loadOrderDetailRow(id);
        if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
        const items = await loadItems(id);
        const piiAllowed = hasPermission(ctx.auth.employee.role, 'orders.pii');
        const canUpdate = hasPermission(ctx.auth.employee.role, 'orders.update');
        return { body: { success: true, order: serializeOrderDetail(order, items, piiAllowed, canUpdate) } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/orders/:id/status',
      permission: 'orders.update',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Order');
        const nextStatus = sec.oneOf(ctx.body.status, 'Status', ORDER_STATUSES);
        const note = sec.str(ctx.body.note, 'Note', { optional: true, max: 300 });
        const order = await one(`SELECT * FROM ${tbl('orders')} WHERE id = $1::uuid`, [id]);
        if (!order) fail(404, 'NOT_FOUND', 'Order not found.');
        const allowed = NEXT_STATUSES[order.status] || [];
        if (!allowed.includes(nextStatus)) {
          fail(
            409,
            'INVALID_TRANSITION',
            `An order that is ${order.status} cannot move to ${nextStatus}.${allowed.length ? ` Allowed next: ${allowed.join(', ')}.` : ' No further changes are possible.'}`
          );
        }
        const now = new Date().toISOString();
        let paymentStatus = order.payment_status;
        if (nextStatus === 'delivered' && order.payment_method === 'cod' && paymentStatus === 'pending') {
          paymentStatus = 'paid';
        }
        const updated = await one(
          `UPDATE ${tbl('orders')} SET status = $1, payment_status = $2, updated_at = $3::timestamptz, status_updated_by = $4::uuid
           WHERE id = $5::uuid RETURNING id`,
          [nextStatus, paymentStatus, now, ctx.auth.employee.id, id]
        );
        if (!updated) fail(404, 'NOT_FOUND', 'Order not found.');

        // Return stock to inventory when an order is cancelled or returned.
        if (nextStatus === 'cancelled' || nextStatus === 'returned') {
          const items = await loadItems(id);
          for (const item of items) {
            if (!item.variant_id) continue;
            await q(
              `UPDATE ${tbl('product_variants')} SET stock = stock + $1, updated_at = $2::timestamptz WHERE id = $3::uuid`,
              [Number(item.quantity), now, item.variant_id]
            );
          }
        }

        const recipients = new Set();
        if (order.created_by && order.created_by !== ctx.auth.employee.id) recipients.add(order.created_by);
        const oversight = await store.approverIds('stats.view', ctx.auth.employee.id);
        oversight.forEach((pk) => recipients.add(pk));
        await store.notifyMany([...recipients], {
          type: 'order',
          title: `Order ${order.order_number} updated`,
          body: `Status changed from ${order.status} to ${nextStatus} by ${ctx.auth.employee.name}.${note ? ` Note: ${note}` : ''}`,
          data: { screen: 'OrderDetail', orderId: id }
        });
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'order.status_updated',
          entityType: 'order',
          entityId: id,
          details: { orderNumber: order.order_number, from: order.status, to: nextStatus, note: note || null }
        });

        const refreshed = await loadOrderDetailRow(id);
        const items = await loadItems(id);
        const piiAllowed = hasPermission(ctx.auth.employee.role, 'orders.pii');
        return {
          body: {
            success: true,
            message: `Order ${order.order_number} moved to ${nextStatus}.`,
            order: serializeOrderDetail(refreshed, items, piiAllowed, true)
          }
        };
      }
    }
  ];
};

module.exports.ORDER_STATUSES = ORDER_STATUSES;
module.exports.NEXT_STATUSES = NEXT_STATUSES;
module.exports.OPEN_STATUSES = OPEN_STATUSES;
module.exports.computeOrderStats = computeOrderStats;
