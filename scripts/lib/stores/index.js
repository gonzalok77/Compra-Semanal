import * as mercadona from './mercadona.js';
import * as consum from './consum.js';
import * as ametller from './ametller.js';
import * as esclat from './esclat.js';
import { parsePackSize, packsNeeded, normalizeName } from '../units.js';

export const STORES = { mercadona, consum, ametller, esclat };

export function storeInfo() {
  return Object.values(STORES).map((s) => s.info);
}

// Puntuación de relevancia: proporción de palabras del ingrediente presentes en el producto,
// con penalización para comida de mascotas y formatos que no son el ingrediente en crudo.
const OFF_TOPIC = ['perro', 'gato', 'mascota', 'pienso', 'snack', 'aperitivo', 'cosmetic', 'champu', 'gel '];
const PROCESSED = ['frit', 'refresco', 'zumo', 'nectar', 'salsa', 'pure', 'crema', 'congelad', 'loncha', 'relleno', 'rellena', 'ravioli', 'pasta fresca', 'alinad', 'bolsita', 'infusion', 'snack', 'chips', 'pastilla', 'deshidratad', 'en polvo', 'asad', 'cocid', 'frasco', 'conserva', 'mermelada', 'pack de 2 latas', 'sabor', 'bebida', 'isotonic', 'aceite', 'original', 'tarro', 'lata'];
export function relevance(query, product) {
  const q = normalizeName(query).split(' ').filter((w) => w.length > 2);
  const qn = normalizeName(query);
  const n = normalizeName(product.name);
  if (!q.length) return 0;
  const stem = (w) => w.replace(/(es|s)$/, '');
  const hits = q.filter((w) => n.includes(stem(w))).length;
  let score = hits / q.length + (n.startsWith(stem(q[0])) ? 0.25 : 0);
  if (OFF_TOPIC.some((w) => n.includes(w)) && !OFF_TOPIC.some((w) => qn.includes(w))) score -= 1;
  // Formas procesadas que no son el ingrediente salvo que se pidan (p. ej. "patata" ≠ "patatas fritas").
  const processed = PROCESSED.filter((w) => n.includes(w) && !qn.includes(w)).length;
  score -= Math.min(processed, 2) * 0.35;
  // A igualdad, mejor el nombre más corto (menos palabras que no se han pedido).
  const extra = n.split(' ').filter((w) => w.length > 2 && !q.some((x) => w.includes(stem(x)))).length;
  score -= Math.min(extra, 8) * 0.03;
  return score;
}

export async function searchStore(storeId, query, opts = {}) {
  const store = STORES[storeId];
  if (!store) throw new Error(`Tienda desconocida: ${storeId}`);
  const products = await store.search(query, opts);
  return products
    .map((p, i) => ({ ...p, score: relevance(query, p) - i * 0.01 }))
    .sort((a, b) => b.score - a.score);
}

// Busca en todas las tiendas a la vez; un fallo en una no tumba al resto.
export async function searchAll(query, storeIds, opts = {}) {
  const results = await Promise.allSettled(storeIds.map((id) => searchStore(id, query, opts)));
  return Object.fromEntries(storeIds.map((id, i) => [
    id,
    results[i].status === 'fulfilled'
      ? { ok: true, products: results[i].value }
      : { ok: false, error: results[i].reason?.message ?? String(results[i].reason) },
  ]));
}

// Si no hay tamaño de envase, se deduce de precio / precio por unidad (p. ej. 1,09 € a 1,09 €/L -> 1 L).
function packFromUnitPrice(p) {
  if (!p.price || !p.unitPrice || !p.unitLabel) return null;
  const unit = p.unitLabel.toLowerCase().replace('€/', '');
  const base = /^(kg|kilo)/.test(unit) ? ['g', 1000] : /^(l|litre|litro)/.test(unit) ? ['ml', 1000] : null;
  if (!base) return null;
  return { qty: Math.round((p.price / p.unitPrice) * base[1]), unit: base[0] };
}

// Coste de un artículo de la lista con un producto concreto (envases necesarios × precio).
export function lineCost(item, product) {
  if (!product?.price) return null;
  const pack = parsePackSize(product.packSize) ?? parsePackSize(product.name) ?? packFromUnitPrice(product);
  const packs = item.unit === 'ud' && !pack ? Math.max(1, Math.ceil(item.qty)) : packsNeeded(item, pack);
  return { packs, cost: Math.round(packs * product.price * 100) / 100 };
}
