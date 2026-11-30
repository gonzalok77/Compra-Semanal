// Consum — API REST no documentada de tienda.consum.es (la que usa su web).
// GET /api/rest/V1.0/catalog/product?q=...&limit=&offset=
import { request, cached, num } from './http.js';

export const info = {
  id: 'consum',
  name: 'Consum',
  api: 'No oficial: tienda.consum.es/api/rest/V1.0/catalog/product',
};

const centsOrEuros = (v) => {
  const n = num(v);
  return n === null ? null : n;
};

export function parse(json) {
  const products = json?.products ?? json?.catalog?.products ?? [];
  return products.map((p) => {
    const d = p.productData ?? p;
    const prices = p.priceData?.prices ?? [];
    // Prioridad: precio de oferta si existe, si no el normal.
    const offer = prices.find((x) => /offer/i.test(x.id)) ?? prices.find((x) => x.id === 'PRICE') ?? prices[0];
    const value = offer?.value ?? {};
    const price = centsOrEuros(value.centAmount);
    const unitPrice = centsOrEuros(value.centUnitAmount);
    const image = p.media?.[0]?.url ?? d.imageURL ?? null;
    return {
      store: 'consum',
      id: String(p.id ?? p.code),
      name: d.name ?? d.description,
      brand: d.brand?.name ?? null,
      packaging: d.format ?? d.description ?? '',
      packSize: d.format ?? d.name ?? null,
      price,
      unitPrice,
      unitLabel: p.priceData?.unitPriceUnitType ? `€/${p.priceData.unitPriceUnitType.replace(/^1\s*/, '')}` : null,
      image,
      url: d.url ?? `https://tienda.consum.es/es/p/${p.code ?? p.id}`,
    };
  }).filter((p) => p.price !== null && p.name);
}

export async function search(query, { limit = 12 } = {}) {
  const url = `https://tienda.consum.es/api/rest/V1.0/catalog/product?q=${encodeURIComponent(query)}&limit=${limit}&offset=0&orderById=5`;
  return cached(`consum:${query}:${limit}`, async () => parse(await request('consum', url)));
}
