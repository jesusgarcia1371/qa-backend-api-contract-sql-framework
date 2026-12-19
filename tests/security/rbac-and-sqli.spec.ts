import { afterAll, describe, expect, it } from 'vitest';
import {
  apiRequest,
  loginAsAdmin,
  registerAndLoginCustomer,
  uniqueSku,
} from '../../src/helpers/apiClient';
import { DbVerifier } from '../../src/helpers/dbClient';

describe('Backend Security, RBAC, IDOR Isolation & SQL Injection Resistance', () => {
  afterAll(async () => {
    await DbVerifier.close();
  });
  it('blocks unauthenticated and forged JWT requests with 401 Unauthorized', async () => {
    const noToken = await apiRequest('/api/orders', {
      method: 'POST',
      body: { items: [{ product_id: 1, quantity: 1 }] },
    });
    expect(noToken.status).toBe(401);

    const forgedToken = await apiRequest('/api/orders/1', {
      token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOjF9.FORGED_SIG',
    });
    expect(forgedToken.status).toBe(401);
  });

  it('enforces RBAC: blocks customer role from creating catalog products (403 Forbidden)', async () => {
    const customer = await registerAndLoginCustomer('sec.rbac');

    const res = await apiRequest<{ code: string }>('/api/products', {
      method: 'POST',
      token: customer.token,
      body: {
        sku: uniqueSku('SKU-UNAUTH'),
        name: 'Unauthorized Product',
        price_cents: 1000,
        stock_quantity: 5,
      },
    });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN_ROLE');
  });

  it('prevents cross-user IDOR on order reads and cancellations (403) while allowing admin access', async () => {
    const [victim, attacker, admin] = await Promise.all([
      registerAndLoginCustomer('sec.victim'),
      registerAndLoginCustomer('sec.attacker'),
      loginAsAdmin(),
    ]);

    const prod = await apiRequest<{ id: number }>('/api/products', {
      method: 'POST',
      token: admin.token,
      body: {
        sku: uniqueSku('SKU-IDOR'),
        name: 'IDOR Protected Item',
        price_cents: 1500,
        stock_quantity: 10,
      },
    });

    const order = await apiRequest<{ id: number }>('/api/orders', {
      method: 'POST',
      token: victim.token,
      body: { items: [{ product_id: prod.body.id, quantity: 1 }] },
    });
    expect(order.status).toBe(201);

    // Attacker cannot read victim's order
    const readAttempt = await apiRequest(`/api/orders/${order.body.id}`, {
      token: attacker.token,
    });
    expect(readAttempt.status).toBe(403);

    // Attacker cannot cancel victim's order
    const cancelAttempt = await apiRequest(`/api/orders/${order.body.id}/cancel`, {
      method: 'PATCH',
      token: attacker.token,
    });
    expect(cancelAttempt.status).toBe(403);

    // Admin retains legitimate operational visibility
    const adminRead = await apiRequest(`/api/orders/${order.body.id}`, {
      token: admin.token,
    });
    expect(adminRead.status).toBe(200);
  });

  it('resists SQL injection probes in product search via parameterized PostgreSQL queries', async () => {
    const countBefore = await DbVerifier.countProducts();

    const payloads = [
      "' OR '1'='1' --",
      "'; DROP TABLE products; --",
      "' UNION SELECT id, email, password_hash, 1, 1, created_at FROM users --",
    ];

    for (const sqli of payloads) {
      const res = await apiRequest<{ items: unknown[]; total: number }>(
        `/api/products?search=${encodeURIComponent(sqli)}`
      );
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(0);
      expect(res.body.items).toEqual([]);
    }

    // Verify products table was not dropped or truncated (parallel suites may insert new SKUs)
    expect(await DbVerifier.countProducts()).toBeGreaterThanOrEqual(countBefore);
  });
});
