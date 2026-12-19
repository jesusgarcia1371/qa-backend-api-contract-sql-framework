import { Pool } from 'pg';
import { env } from '../config/env';

const pool = new Pool({ connectionString: env.databaseUrl });

export interface OrderIntegrityRow {
  order_id: number;
  status: string;
  recorded_total_cents: number;
  computed_total_cents: number;
  line_item_count: number;
}

export class DbVerifier {
  static async getProductStock(productId: number): Promise<number> {
    const res = await pool.query<{ stock_quantity: number }>(
      `SELECT stock_quantity FROM products WHERE id = $1`,
      [productId]
    );
    if (res.rows.length === 0) {
      throw new Error(`Product ${productId} not found in PostgreSQL`);
    }
    return res.rows[0].stock_quantity;
  }

  static async getOrderIntegritySummary(orderId: number): Promise<OrderIntegrityRow> {
    const res = await pool.query<OrderIntegrityRow>(
      `SELECT
         o.id AS order_id,
         o.status,
         o.total_cents AS recorded_total_cents,
         CAST(SUM(oi.quantity * oi.unit_price_cents) AS INTEGER) AS computed_total_cents,
         CAST(COUNT(oi.id) AS INTEGER) AS line_item_count
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       WHERE o.id = $1
       GROUP BY o.id, o.status, o.total_cents`,
      [orderId]
    );
    if (res.rows.length === 0) {
      throw new Error(`Order ${orderId} not found via relational JOIN in PostgreSQL`);
    }
    return res.rows[0];
  }

  static async countOrdersByIdempotencyKey(key: string): Promise<number> {
    const res = await pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM orders WHERE idempotency_key = $1`,
      [key]
    );
    return Number(res.rows[0].count);
  }

  static async countProducts(): Promise<number> {
    const res = await pool.query<{ count: string }>(`SELECT COUNT(*) AS count FROM products`);
    return Number(res.rows[0].count);
  }

  static async countOrdersForUser(userId: number): Promise<number> {
    const res = await pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM orders WHERE user_id = $1`,
      [userId]
    );
    return Number(res.rows[0].count);
  }

  static async close(): Promise<void> {
    await pool.end();
  }
}
