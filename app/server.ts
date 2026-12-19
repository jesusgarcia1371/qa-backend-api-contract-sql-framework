import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Pool, PoolClient } from 'pg';

const PORT = Number(process.env.PORT ?? 4000);
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://qa_user:qa_password@postgres:5432/orders_db';
const JWT_SECRET = process.env.JWT_SECRET ?? 'local-qa-jwt-secret-change-in-prod';

const pool = new Pool({ connectionString: DATABASE_URL });

interface AuthPayload {
  sub: number;
  email: string;
  role: 'customer' | 'admin';
}

interface AuthedRequest extends Request {
  user?: AuthPayload;
}

function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(`${password}:orders_salt_v1`).digest('hex');
}

function authenticate(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Bearer token', code: 'AUTH_REQUIRED' });
    return;
  }
  try {
    const decoded = jwt.verify(header.slice(7), JWT_SECRET) as unknown as AuthPayload;
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired JWT token', code: 'INVALID_TOKEN' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (req.user?.role !== 'admin') {
    res.status(403).json({ error: 'Admin privileges required', code: 'FORBIDDEN_ROLE' });
    return;
  }
  next();
}

async function fetchFullOrder(client: Pool | PoolClient, orderId: number) {
  const orderRes = await client.query(
    `SELECT id, user_id, status, total_cents, idempotency_key, created_at
     FROM orders WHERE id = $1`,
    [orderId]
  );
  if (orderRes.rows.length === 0) return null;

  const itemsRes = await client.query(
    `SELECT oi.product_id, p.sku, oi.quantity, oi.unit_price_cents
     FROM order_items oi
     JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = $1
     ORDER BY oi.id ASC`,
    [orderId]
  );

  return {
    ...orderRes.rows[0],
    items: itemsRes.rows,
  };
}

async function bootstrapDatabase(): Promise<void> {
  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const ddl = fs.readFileSync(schemaPath, 'utf-8');
  await pool.query(ddl);

  // Seed default admin account
  await pool.query(
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, 'admin')
     ON CONFLICT (email) DO NOTHING`,
    ['admin@orders.qa', hashPassword('AdminPass!123')]
  );

  // Seed baseline inventory catalog
  const seedProducts = [
    ['SKU-LAPTOP-01', 'Pro Developer Laptop 16"', 189900, 25],
    ['SKU-MECH-02', 'Tactile Mechanical Keyboard', 14900, 60],
    ['SKU-MON-03', '4K UltraWide Monitor 34"', 69900, 15],
    ['SKU-HEAD-04', 'Noise-Cancelling Studio Headset', 29900, 40],
  ];

  for (const [sku, name, price, stock] of seedProducts) {
    await pool.query(
      `INSERT INTO products (sku, name, price_cents, stock_quantity)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (sku) DO NOTHING`,
      [sku, name, price, stock]
    );
  }
}

const app = express();
app.use(express.json());

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({
      status: 'ok',
      db: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({ error: 'Database unavailable', code: 'DB_UNAVAILABLE' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || !email.includes('@') || typeof password !== 'string' || password.length < 8) {
    res.status(400).json({ error: 'Valid email and password (min 8 chars) required', code: 'VALIDATION_ERROR' });
    return;
  }

  try {
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, role)
       VALUES ($1, $2, 'customer')
       RETURNING id, email, role, created_at`,
      [email.toLowerCase().trim(), hashPassword(password)]
    );
    res.status(201).json(result.rows[0]);
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '23505') {
      res.status(409).json({ error: 'Email already registered', code: 'DUPLICATE_EMAIL' });
      return;
    }
    res.status(500).json({ error: 'Registration failed', code: 'INTERNAL_ERROR' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Email and password required', code: 'VALIDATION_ERROR' });
    return;
  }

  const result = await pool.query(
    `SELECT id, email, password_hash, role, created_at FROM users WHERE email = $1`,
    [email.toLowerCase().trim()]
  );

  const user = result.rows[0];
  if (!user || user.password_hash !== hashPassword(password)) {
    res.status(401).json({ error: 'Invalid email or password', code: 'INVALID_CREDENTIALS' });
    return;
  }

  const token = jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '2h' }
  );

  res.status(200).json({
    token,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      created_at: user.created_at,
    },
  });
});

app.get('/api/products', async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const result = search
    ? await pool.query(
        `SELECT id, sku, name, price_cents, stock_quantity, created_at
         FROM products
         WHERE name ILIKE $1 OR sku ILIKE $1
         ORDER BY id ASC`,
        [`%${search}%`]
      )
    : await pool.query(
        `SELECT id, sku, name, price_cents, stock_quantity, created_at
         FROM products
         ORDER BY id ASC`
      );

  res.status(200).json({
    items: result.rows,
    total: result.rows.length,
  });
});

app.post('/api/products', authenticate, requireAdmin, async (req, res) => {
  const { sku, name, price_cents, stock_quantity } = req.body ?? {};
  if (
    typeof sku !== 'string' ||
    sku.trim().length < 2 ||
    typeof name !== 'string' ||
    name.trim().length < 1 ||
    !Number.isInteger(price_cents) ||
    price_cents <= 0 ||
    !Number.isInteger(stock_quantity) ||
    stock_quantity < 0
  ) {
    res.status(400).json({ error: 'Invalid product payload', code: 'VALIDATION_ERROR' });
    return;
  }

  try {
    const result = await pool.query(
      `INSERT INTO products (sku, name, price_cents, stock_quantity)
       VALUES ($1, $2, $3, $4)
       RETURNING id, sku, name, price_cents, stock_quantity, created_at`,
      [sku.trim().toUpperCase(), name.trim(), price_cents, stock_quantity]
    );
    res.status(201).json(result.rows[0]);
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '23505') {
      res.status(409).json({ error: 'SKU already exists', code: 'DUPLICATE_SKU' });
      return;
    }
    res.status(500).json({ error: 'Product creation failed', code: 'INTERNAL_ERROR' });
  }
});

app.post('/api/orders', authenticate, async (req: AuthedRequest, res) => {
  const items = req.body?.items;
  const idempotencyKey =
    typeof req.headers['idempotency-key'] === 'string'
      ? req.headers['idempotency-key'].trim()
      : null;

  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Order must include at least one item', code: 'VALIDATION_ERROR' });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (idempotencyKey) {
      const existing = await client.query(
        `SELECT id, user_id FROM orders WHERE idempotency_key = $1`,
        [idempotencyKey]
      );
      if (existing.rows.length > 0) {
        if (existing.rows[0].user_id !== req.user!.sub) {
          await client.query('ROLLBACK');
          res.status(409).json({ error: 'Idempotency key conflict', code: 'IDEMPOTENCY_CONFLICT' });
          return;
        }
        const cachedOrder = await fetchFullOrder(client, existing.rows[0].id);
        await client.query('COMMIT');
        res.status(200).json(cachedOrder);
        return;
      }
    }

    let totalCents = 0;
    const resolvedItems: Array<{ product_id: number; quantity: number; unit_price_cents: number }> = [];

    for (const entry of items) {
      const productId = entry?.product_id;
      const quantity = entry?.quantity;
      if (!Number.isInteger(productId) || productId <= 0 || !Number.isInteger(quantity) || quantity <= 0) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: 'Invalid product_id or quantity', code: 'VALIDATION_ERROR' });
        return;
      }

      const prodRes = await client.query(
        `SELECT id, price_cents, stock_quantity FROM products WHERE id = $1 FOR UPDATE`,
        [productId]
      );
      if (prodRes.rows.length === 0) {
        await client.query('ROLLBACK');
        res.status(404).json({ error: `Product ${productId} not found`, code: 'PRODUCT_NOT_FOUND' });
        return;
      }

      const prod = prodRes.rows[0];
      if (prod.stock_quantity < quantity) {
        await client.query('ROLLBACK');
        res.status(409).json({ error: 'Insufficient stock', code: 'INSUFFICIENT_STOCK' });
        return;
      }

      await client.query(
        `UPDATE products SET stock_quantity = stock_quantity - $1 WHERE id = $2`,
        [quantity, productId]
      );

      totalCents += prod.price_cents * quantity;
      resolvedItems.push({
        product_id: productId,
        quantity,
        unit_price_cents: prod.price_cents,
      });
    }

    const orderInsert = await client.query(
      `INSERT INTO orders (user_id, status, total_cents, idempotency_key)
       VALUES ($1, 'CONFIRMED', $2, $3)
       RETURNING id`,
      [req.user!.sub, totalCents, idempotencyKey]
    );
    const orderId = orderInsert.rows[0].id as number;

    for (const item of resolvedItems) {
      await client.query(
        `INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents)
         VALUES ($1, $2, $3, $4)`,
        [orderId, item.product_id, item.quantity, item.unit_price_cents]
      );
    }

    const fullOrder = await fetchFullOrder(client, orderId);
    await client.query('COMMIT');
    res.status(201).json(fullOrder);
  } catch {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Order transaction failed', code: 'INTERNAL_ERROR' });
  } finally {
    client.release();
  }
});

app.get('/api/orders/:id', authenticate, async (req: AuthedRequest, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    res.status(400).json({ error: 'Invalid order ID', code: 'VALIDATION_ERROR' });
    return;
  }

  const order = await fetchFullOrder(pool, orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found', code: 'ORDER_NOT_FOUND' });
    return;
  }

  if (order.user_id !== req.user!.sub && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Access denied to another user order', code: 'FORBIDDEN_ORDER' });
    return;
  }

  res.status(200).json(order);
});

app.patch('/api/orders/:id/cancel', authenticate, async (req: AuthedRequest, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    res.status(400).json({ error: 'Invalid order ID', code: 'VALIDATION_ERROR' });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT id, user_id, status FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId]
    );
    if (orderRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Order not found', code: 'ORDER_NOT_FOUND' });
      return;
    }

    const order = orderRes.rows[0];
    if (order.user_id !== req.user!.sub && req.user!.role !== 'admin') {
      await client.query('ROLLBACK');
      res.status(403).json({ error: 'Access denied to cancel this order', code: 'FORBIDDEN_ORDER' });
      return;
    }

    if (order.status === 'CANCELLED') {
      await client.query('ROLLBACK');
      res.status(409).json({ error: 'Order is already cancelled', code: 'ALREADY_CANCELLED' });
      return;
    }

    const itemsRes = await client.query(
      `SELECT product_id, quantity FROM order_items WHERE order_id = $1`,
      [orderId]
    );

    for (const item of itemsRes.rows) {
      await client.query(
        `UPDATE products SET stock_quantity = stock_quantity + $1 WHERE id = $2`,
        [item.quantity, item.product_id]
      );
    }

    await client.query(`UPDATE orders SET status = 'CANCELLED' WHERE id = $1`, [orderId]);
    const updatedOrder = await fetchFullOrder(client, orderId);
    await client.query('COMMIT');
    res.status(200).json(updatedOrder);
  } catch {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Order cancellation failed', code: 'INTERNAL_ERROR' });
  } finally {
    client.release();
  }
});

bootstrapDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Orders API listening on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to bootstrap database:', err);
    process.exit(1);
  });
