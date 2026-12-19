import crypto from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  apiRequest,
  loginAsAdmin,
  registerAndLoginCustomer,
  uniqueSku,
} from '../../src/helpers/apiClient';
import { DbVerifier } from '../../src/helpers/dbClient';

describe('PostgreSQL Relational Integrity, Transactions & Idempotency', () => {
  afterAll(async () => {
    await DbVerifier.close();
  });

  async function createIsolatedProduct(stock: number, priceCents = 2500) {
    const admin = await loginAsAdmin();
    const res = await apiRequest<{ id: number; stock_quantity: number; price_cents: number }>(
      '/api/products',
      {
        method: 'POST',
        token: admin.token,
        body: {
          sku: uniqueSku('SKU-SQL'),
          name: 'SQL Transactional Test Item',
          price_cents: priceCents,
          stock_quantity: stock,
        },
      }
    );
    expect(res.status).toBe(201);
    return res.body;
  }

  it('atomically deducts inventory and persists relational JOIN totals in PostgreSQL', async () => {
    const customer = await registerAndLoginCustomer('sql.deduct');
    const p1 = await createIsolatedProduct(10, 3000);
    const p2 = await createIsolatedProduct(8, 1500);

    const orderRes = await apiRequest<{ id: number; total_cents: number }>('/api/orders', {
      method: 'POST',
      token: customer.token,
      body: {
        items: [
          { product_id: p1.id, quantity: 2 },
          { product_id: p2.id, quantity: 3 },
        ],
      },
    });
    expect(orderRes.status).toBe(201);

    // Direct PostgreSQL verification: inventory deducted accurately
    expect(await DbVerifier.getProductStock(p1.id)).toBe(8);
    expect(await DbVerifier.getProductStock(p2.id)).toBe(5);

    // Direct SQL JOIN + SUM verification: order total matches sum of line items
    const integrity = await DbVerifier.getOrderIntegritySummary(orderRes.body.id);
    expect(integrity.status).toBe('CONFIRMED');
    expect(integrity.line_item_count).toBe(2);
    expect(integrity.recorded_total_cents).toBe(10500);
    expect(integrity.computed_total_cents).toBe(integrity.recorded_total_cents);
  });

  it('rolls back entire multi-item PostgreSQL transaction when a later item lacks stock (409)', async () => {
    const customer = await registerAndLoginCustomer('sql.rollback');
    const abundantItem = await createIsolatedProduct(20, 1000);
    const scarceItem = await createIsolatedProduct(1, 5000);

    const failedOrder = await apiRequest<{ code: string }>('/api/orders', {
      method: 'POST',
      token: customer.token,
      body: {
        items: [
          { product_id: abundantItem.id, quantity: 5 },
          { product_id: scarceItem.id, quantity: 2 }, // exceeds stock (1)
        ],
      },
    });

    expect(failedOrder.status).toBe(409);
    expect(failedOrder.body.code).toBe('INSUFFICIENT_STOCK');

    // Rollback assertion: first item's stock MUST remain untouched at 20
    expect(await DbVerifier.getProductStock(abundantItem.id)).toBe(20);
    expect(await DbVerifier.getProductStock(scarceItem.id)).toBe(1);
    expect(await DbVerifier.countOrdersForUser(customer.user.id)).toBe(0);
  });

  it('restores exact product stock in PostgreSQL upon order cancellation and blocks double-cancel', async () => {
    const customer = await registerAndLoginCustomer('sql.cancel');
    const product = await createIsolatedProduct(12, 4000);

    const created = await apiRequest<{ id: number }>('/api/orders', {
      method: 'POST',
      token: customer.token,
      body: { items: [{ product_id: product.id, quantity: 4 }] },
    });
    expect(created.status).toBe(201);
    expect(await DbVerifier.getProductStock(product.id)).toBe(8);

    const cancelled = await apiRequest<{ status: string }>(
      `/api/orders/${created.body.id}/cancel`,
      { method: 'PATCH', token: customer.token }
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    expect(await DbVerifier.getProductStock(product.id)).toBe(12);

    // Second cancel attempt must fail with 409 and NOT over-restore stock to 16
    const secondCancel = await apiRequest<{ code: string }>(
      `/api/orders/${created.body.id}/cancel`,
      { method: 'PATCH', token: customer.token }
    );
    expect(secondCancel.status).toBe(409);
    expect(secondCancel.body.code).toBe('ALREADY_CANCELLED');
    expect(await DbVerifier.getProductStock(product.id)).toBe(12);
  });

  it('enforces Idempotency-Key so duplicate retries create exactly 1 order and deduct stock once', async () => {
    const customer = await registerAndLoginCustomer('sql.idempotent');
    const product = await createIsolatedProduct(10, 2000);
    const idempotencyKey = `idem-${crypto.randomUUID()}`;

    const first = await apiRequest<{ id: number }>('/api/orders', {
      method: 'POST',
      token: customer.token,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: { items: [{ product_id: product.id, quantity: 3 }] },
    });
    expect(first.status).toBe(201);

    const retry = await apiRequest<{ id: number }>('/api/orders', {
      method: 'POST',
      token: customer.token,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: { items: [{ product_id: product.id, quantity: 3 }] },
    });
    expect(retry.status).toBe(200);
    expect(retry.body.id).toBe(first.body.id);

    // PostgreSQL must contain exactly 1 order row and stock = 7 (not 4!)
    expect(await DbVerifier.countOrdersByIdempotencyKey(idempotencyKey)).toBe(1);
    expect(await DbVerifier.getProductStock(product.id)).toBe(7);
  });

  it('rejects boundary invalid quantities (0, negative, empty items) without orphan SQL rows', async () => {
    const customer = await registerAndLoginCustomer('sql.boundary');
    const product = await createIsolatedProduct(5, 1000);

    const zeroQty = await apiRequest('/api/orders', {
      method: 'POST',
      token: customer.token,
      body: { items: [{ product_id: product.id, quantity: 0 }] },
    });
    expect(zeroQty.status).toBe(400);

    const negQty = await apiRequest('/api/orders', {
      method: 'POST',
      token: customer.token,
      body: { items: [{ product_id: product.id, quantity: -2 }] },
    });
    expect(negQty.status).toBe(400);

    const emptyItems = await apiRequest('/api/orders', {
      method: 'POST',
      token: customer.token,
      body: { items: [] },
    });
    expect(emptyItems.status).toBe(400);

    expect(await DbVerifier.countOrdersForUser(customer.user.id)).toBe(0);
    expect(await DbVerifier.getProductStock(product.id)).toBe(5);
  });
});
