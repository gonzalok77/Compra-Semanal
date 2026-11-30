// Descarga el catálogo completo de la tienda online de Consum a data/consum.json.
// Lo ejecuta GitHub Actions cada semana; la app busca en este fichero (Consum no permite
// consultas directas desde otra web). Uso manual: node scripts/catalogo-consum.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { request, num } from './lib/stores/http.js';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'consum.json');
const PAGE = 100; // máximo que devuelve la API por página
const API = 'https://tienda.consum.es/api/rest/V1.0/catalog/product';

// Formato compacto: una fila por producto, columnas en FIELDS.
const FIELDS = ['id', 'name', 'brand', 'price', 'unitPrice', 'unit', 'format', 'category', 'path'];

function row(p) {
  const d = p.productData || {};
  const prices = p.priceData?.prices || [];
  const offer = prices.find((x) => /offer/i.test(x.id)) || prices.find((x) => x.id === 'PRICE') || prices[0];
  const price = num(offer?.value?.centAmount);
  if (price === null || !d.name) return null;
  const path = String(d.url || '').replace('https://tienda.consum.es/es/p/', '');
  return [
    String(p.id ?? p.code),
    d.name,
    d.brand?.name || '',
    price,
    num(offer?.value?.centUnitAmount),
    String(p.priceData?.unitPriceUnitType || '').replace(/^1\s*/, ''),
    d.format || '',
    p.categories?.[0]?.name || '',
    path,
  ];
}

const products = [];
const seen = new Set();
let total = Infinity;
for (let offset = 0; offset < total; offset += PAGE) {
  let json;
  for (let attempt = 1; ; attempt++) {
    try { json = await request('consum', `${API}?limit=${PAGE}&offset=${offset}`, { timeoutMs: 30000 }); break; }
    catch (err) {
      if (attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  total = json.totalCount ?? 0;
  for (const p of json.products || []) {
    const r = row(p);
    if (r && !seen.has(r[0])) { seen.add(r[0]); products.push(r); }
  }
  if (!json.hasMore) break;
  await new Promise((r) => setTimeout(r, 250));
}

if (products.length < 1000) {
  console.error(`Solo ${products.length} productos: algo ha fallado, no se modifica data/consum.json.`);
  process.exit(1);
}
products.sort((a, b) => a[1].localeCompare(b[1], 'es'));
const today = new Date().toISOString().slice(0, 10);
writeFileSync(OUT, JSON.stringify({ updatedAt: today, total, fields: FIELDS, products }) + '\n');
console.log(`Consum: ${products.length} productos de ${total}.`);
