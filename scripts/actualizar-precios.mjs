// Actualiza data/prices.json con los precios de Mercadona, Consum y Esclat.
// Lo ejecuta GitHub Actions cada semana (.github/workflows/precios.yml); también se puede lanzar a mano:
//   node scripts/actualizar-precios.mjs
// Ingredientes: los que ya están en data/prices.json más los de data/ingredientes.txt (uno por línea).
// Si una tienda falla, se conservan sus precios anteriores en lugar de borrarlos.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { searchStore } from './lib/stores/index.js';
import { normalizeName } from './lib/units.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PRICES = join(ROOT, 'data', 'prices.json');
const LIST = join(ROOT, 'data', 'ingredientes.txt');
const STORES = ['mercadona', 'consum', 'esclat'];
const WAREHOUSE = process.env.MERCADONA_WAREHOUSE || 'vlc1';

const slug = (s) => normalizeName(s).replace(/ñ/g, 'n').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const keep = (p) => ({ id: p.id, name: p.name, brand: p.brand || null, price: p.price, unitPrice: p.unitPrice ?? null, unitLabel: p.unitLabel ?? null, packSize: p.packSize || null, url: p.url });

const old = existsSync(PRICES) ? JSON.parse(readFileSync(PRICES, 'utf8')).items || {} : {};
const names = new Map(Object.entries(old).map(([k, d]) => [k, d.name || k.replace(/-/g, ' ')]));
if (existsSync(LIST)) {
  for (const line of readFileSync(LIST, 'utf8').split('\n')) {
    const n = line.replace(/#.*/, '').trim();
    const k = slug(n);
    if (k && !names.has(k)) names.set(k, normalizeName(n));
  }
}

const today = new Date().toISOString().slice(0, 10);
const fails = Object.fromEntries(STORES.map((s) => [s, 0]));
const stats = Object.fromEntries(STORES.map((s) => [s, { ok: 0, kept: 0, failed: 0 }]));
const items = {};
for (const [key, name] of [...names].sort((a, b) => a[0].localeCompare(b[0]))) {
  const prev = old[key]?.offers || {};
  const offers = {};
  let fresh = false;
  for (const s of STORES) {
    // Tras 3 fallos seguidos (bloqueo anti-bots) se deja de consultar esa tienda en esta ejecución.
    if (fails[s] >= 3) { if (prev[s]) { offers[s] = prev[s]; stats[s].kept++; } continue; }
    try {
      const r = await searchStore(s, name, { warehouse: WAREHOUSE, limit: 10 });
      offers[s] = r.filter((p) => p.score >= 0.3).slice(0, 4).map(keep);
      fails[s] = 0; stats[s].ok++; fresh = true;
    } catch {
      fails[s]++; stats[s].failed++;
      if (prev[s]) { offers[s] = prev[s]; stats[s].kept++; }
    }
    await new Promise((r) => setTimeout(r, s === 'esclat' ? 1500 : 250));
  }
  items[key] = { name, offers, updatedAt: fresh ? today : old[key]?.updatedAt || today };
}

console.log(JSON.stringify({ ingredientes: names.size, tiendas: stats }, null, 1));
if (!stats.mercadona.ok && !stats.consum.ok) {
  console.error('Mercadona y Consum han fallado en todo: no se modifica data/prices.json.');
  process.exit(1);
}
writeFileSync(PRICES, JSON.stringify({ updatedAt: today, warehouse: WAREHOUSE, items }) + '\n');
