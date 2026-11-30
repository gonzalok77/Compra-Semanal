// Utilidades HTTP compartidas por los conectores: timeout, caché en memoria y errores claros.

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export class StoreError extends Error {
  constructor(store, message, status) {
    super(`${store}: ${message}`);
    this.store = store;
    this.status = status;
  }
}

const cache = new Map();
const TTL_MS = 6 * 60 * 60 * 1000; // los precios cambian poco en un día

export async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

export async function request(store, url, { method = 'GET', headers = {}, body, timeoutMs = 12000, raw = false } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { 'User-Agent': UA, Accept: 'application/json, text/plain, */*', 'Accept-Language': 'es-ES,es;q=0.9', ...headers },
      body,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'follow',
    });
  } catch (err) {
    throw new StoreError(store, `sin conexión (${err.cause?.code ?? err.name})`);
  }
  if (!res.ok) {
    const hint = res.status === 403 ? ' — bloqueado por el anti-bots de la web' : '';
    throw new StoreError(store, `HTTP ${res.status}${hint}`, res.status);
  }
  if (raw) return res;
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new StoreError(store, 'respuesta no JSON (posible cambio en la API o bloqueo)');
  }
}

export const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
