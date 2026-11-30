// Esclat (Bonpreu Esclat) — compraonline.bonpreuesclat.cat.
// No hay API pública. La web usa /api/webproductpagews/v6/product-pages/search, que acepta
// visitantes anónimos con cookies de sesión + x-csrf-token (leído del HTML inicial).
// Está protegida por AWS WAF: si devuelve 403, la app permite fijar el precio a mano.
import { request, cached, num, StoreError } from './http.js';

const BASE = 'https://www.compraonline.bonpreuesclat.cat';

export const info = {
  id: 'esclat',
  name: 'Esclat',
  api: 'No oficial: /api/webproductpagews/v6/product-pages/search (puede bloquear con WAF)',
};

let session = null; // { cookie, csrf, at }

async function getSession() {
  if (session && Date.now() - session.at < 30 * 60 * 1000) return session;
  const res = await request('esclat', `${BASE}/`, { raw: true, headers: { Accept: 'text/html' } });
  const html = await res.text();
  const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  const csrf = html.match(/"csrf"\s*:\s*\{\s*"token"\s*:\s*"([^"]+)"/)?.[1] ?? '';
  session = { cookie, csrf, at: Date.now() };
  return session;
}

export function parse(json) {
  const groups = json?.productGroups ?? [];
  const products = groups.flatMap((g) => g.decoratedProducts ?? g.products ?? []);
  return products.map((p) => {
    const price = num(p.price?.amount ?? p.price?.current?.amount);
    const unitPrice = num(p.unitPrice?.price?.amount);
    const unit = String(p.unitPrice?.unit ?? '').replace('fop.price.per.', '');
    const image = p.image?.src ?? p.images?.[0]?.src ?? p.image ?? null;
    return {
      store: 'esclat',
      id: String(p.retailerProductId ?? p.productId),
      name: p.name,
      brand: p.brand ?? null,
      packaging: p.packSizeDescription ?? '',
      packSize: p.packSizeDescription ?? p.name,
      price,
      unitPrice,
      unitLabel: unit ? `€/${unit}` : null,
      available: p.available ?? true,
      image: typeof image === 'string' ? image : null,
      url: `${BASE}/products/${p.retailerProductId ?? p.productId}`,
    };
  }).filter((p) => p.price !== null && p.name);
}

export async function search(query, { limit = 12 } = {}) {
  return cached(`esclat:${query}:${limit}`, async () => {
    const s = await getSession();
    const headers = {
      Cookie: s.cookie,
      'x-csrf-token': s.csrf,
      'client-route-id': crypto.randomUUID(),
      'page-view-id': crypto.randomUUID(),
      'ecom-request-source': 'web',
      Referer: `${BASE}/search?q=${encodeURIComponent(query)}`,
    };
    const url = `${BASE}/api/webproductpagews/v6/product-pages/search?q=${encodeURIComponent(query)}&maxPageSize=${limit}&maxProductsToDecorate=${limit}&tag=web`;
    // Si el WAF devuelve una página de reto en lugar de JSON, se renueva la sesión y se reintenta una vez.
    for (let attempt = 0; ; attempt++) {
      try {
        return parse(await request('esclat', url, { headers })).slice(0, limit);
      } catch (err) {
        session = null;
        if (attempt >= 1 || !(err instanceof StoreError)) throw err;
        await new Promise((r) => setTimeout(r, 1200));
        const fresh = await getSession();
        headers.Cookie = fresh.cookie;
        headers['x-csrf-token'] = fresh.csrf;
      }
    }
  });
}
