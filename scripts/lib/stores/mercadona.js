// Mercadona — API no oficial de tienda.mercadona.es.
// Búsqueda: índice Algolia que usa la propia web (clave pública de solo búsqueda).
// Los precios dependen del almacén ("warehouse"), que se asigna por código postal:
// vlc1 (Valencia), bcn1 (Barcelona), mad1 (Madrid), alc1, svq1, mlg1, 4115...
import { request, cached, num } from './http.js';

const ALGOLIA_APP = '7UZJKL1DJ0';
const ALGOLIA_KEY = '9d8f2e39e90df472b4f2e559a116fe17';

export const info = {
  id: 'mercadona',
  name: 'Mercadona',
  api: 'No oficial: Algolia de tienda.mercadona.es + /api/products/{id}',
};

export function parse(json) {
  return (json?.hits ?? []).map((h) => {
    const pi = h.price_instructions ?? {};
    const sizeFormat = pi.size_format ?? '';
    const unitSize = num(pi.unit_size);
    return {
      store: 'mercadona',
      id: String(h.id),
      name: h.display_name,
      brand: h.brand ?? null,
      packaging: [h.packaging, unitSize ? `${unitSize} ${sizeFormat}` : null].filter(Boolean).join(' · '),
      packSize: unitSize && sizeFormat ? `${unitSize} ${sizeFormat}` : null,
      price: num(pi.unit_price) ?? num(pi.bulk_price),
      unitPrice: num(pi.reference_price) ?? num(pi.bulk_price),
      unitLabel: pi.reference_format ? `€/${pi.reference_format}` : null,
      image: h.thumbnail ?? null,
      url: h.share_url ?? `https://tienda.mercadona.es/product/${h.id}`,
    };
  }).filter((p) => p.price !== null);
}

export async function search(query, { warehouse = 'vlc1', limit = 12 } = {}) {
  const index = `products_prod_${warehouse}_es`;
  const url = `https://${ALGOLIA_APP.toLowerCase()}-dsn.algolia.net/1/indexes/${index}/query` +
    `?x-algolia-application-id=${ALGOLIA_APP}&x-algolia-api-key=${ALGOLIA_KEY}`;
  return cached(`mercadona:${warehouse}:${query}:${limit}`, async () => {
    const json = await request('mercadona', url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ params: `query=${encodeURIComponent(query)}&hitsPerPage=${limit}` }),
    });
    return parse(json);
  });
}
