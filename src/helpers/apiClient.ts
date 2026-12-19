import crypto from 'node:crypto';
import { env } from '../config/env';

export interface ApiResult<T = unknown> {
  status: number;
  body: T;
}

export async function apiRequest<T = unknown>(
  endpoint: string,
  options: {
    method?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...options.headers,
  };

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${env.apiBaseUrl}${endpoint}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const body = (await res.json()) as T;
  return { status: res.status, body };
}

export function uniqueEmail(prefix = 'qa.customer'): string {
  return `${prefix}.${Date.now()}.${crypto.randomBytes(3).toString('hex')}@example.com`;
}

export function uniqueSku(prefix = 'SKU-QA'): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export async function registerAndLoginCustomer(prefix = 'qa.customer') {
  const email = uniqueEmail(prefix);
  const password = 'BackendQaPass!123';

  const reg = await apiRequest<{ id: number; email: string; role: string }>(
    '/api/auth/register',
    { method: 'POST', body: { email, password } }
  );
  if (reg.status !== 201) {
    throw new Error(`Register failed (${reg.status}): ${JSON.stringify(reg.body)}`);
  }

  const login = await apiRequest<{
    token: string;
    user: { id: number; email: string; role: string };
  }>('/api/auth/login', { method: 'POST', body: { email, password } });
  if (login.status !== 200) {
    throw new Error(`Login failed (${login.status}): ${JSON.stringify(login.body)}`);
  }

  return {
    email,
    password,
    token: login.body.token,
    user: login.body.user,
  };
}

export async function loginAsAdmin() {
  const login = await apiRequest<{
    token: string;
    user: { id: number; email: string; role: string };
  }>('/api/auth/login', {
    method: 'POST',
    body: { email: env.adminEmail, password: env.adminPassword },
  });
  if (login.status !== 200) {
    throw new Error(`Admin login failed (${login.status}): ${JSON.stringify(login.body)}`);
  }
  return login.body;
}
