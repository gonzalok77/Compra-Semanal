// Descarga el catálogo completo de la tienda online de Esclat (Bonpreu Esclat) a data/esclat.json.
// Lo ejecuta GitHub Actions cada semana; la app busca en este fichero (la web de Esclat no permite
// consultas directas desde otra web). Uso manual: node scripts/catalogo-esclat.mjs
//
// La web lista como máximo 300 productos por categoría, así que se recorre el árbol de categorías
// y solo se baja a las subcategorías cuando una categoría llega a ese límite.
// Va despacio a propósito (una petición cada ~2,5 s) para no disparar su sistema anti-bots. Si aun así
// corta, espera cada vez más (1, 2, 4 y 8 min) con una sesión nueva. Si no se recupera, guarda lo
// conseguido y conserva del catálogo anterior los productos de las secciones que no pudo refrescar.
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'esclat.json');
const BASE = 'https://www.compraonline.bonpreuesclat.cat';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const CAP = 300;
const DELAY_MS = 2500;
const BACKOFF_MIN = [1, 2, 4, 8];
const SKIP_TOP = /^(ofertes|novetats|avança't a nadal|acció solidària)$/i; // duplican productos de otras categorías
const FIELDS = ['id', 'name', 'brand', 'price', 'unitPrice', 'unit', 'packSize', 'category', 'promo'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let session = null;
let requests = 0;

async function newSession() {
  const res = await fetch(`${BASE}/`, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`portada HTTP ${res.status}`);
  const html = await res.text();
  const csrf = html.match(/"csrf"\s*:\s*\{\s*"token"\s*:\s*"([^"]+)"/)?.[1];
  if (!csrf) throw new Error('sin token csrf en la portada');
  const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  session = { csrf, cookie };
}

class Blocked extends Error {}
async function api(path) {
  for (let attempt = 0; attempt <= BACKOFF_MIN.length; attempt++) {
    if (!session) await newSession();
    requests++;
    try {
      const res = await fetch(`${BASE}/api/webproductpagews/${path}`, {
        headers: {
          'User-Agent': UA, Accept: 'application/json', Cookie: session.cookie, 'x-csrf-token': session.csrf,
          'client-route-id': crypto.randomUUID(), 'page-view-id': crypto.randomUUID(), 'ecom-request-source': 'web',
        },
        signal: AbortSignal.timeout(30000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return JSON.parse(text); // una página de reto del anti-bots no es JSON: cuenta como bloqueo
    } catch (err) {
      if (attempt === BACKOFF_MIN.length) throw new Blocked(`bloqueado tras ${requests} peticiones (${err.message})`);
      session = null; // sesión nueva y espera creciente si el anti-bots corta
      console.log(`  bloqueo (${err.message}); espero ${BACKOFF_MIN[attempt]} min…`);
      await sleep(BACKOFF_MIN[attempt] * 60000);
    } finally {
      await sleep(DELAY_MS);
    }
  }
}

const unitOf = (u) => ({ PER_KG: 'kg', PER_LITRE: 'l', PER_UNIT: 'ud', PER_100G: '100 g', PER_100ML: '100 ml', PER_METRE: 'm' })[u?.unitName] ||
  String(u?.unit || '').replace('fop.price.per.', '').replace('litre', 'l');
const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : null; };

const products = new Map();
function take(json, category) {
  for (const g of json.productGroups || []) {
    for (const d of g.decoratedProducts || g.products || []) {
      const p = d.product || d;
      const id = String(p.retailerProductId || p.productId || '');
      const price = n(p.price?.amount);
      if (!id || price === null || products.has(id)) continue;
      products.set(id, [id, p.name, p.brand || '', price, n(p.unitPrice?.price?.amount), unitOf(p.unitPrice), p.packSizeDescription || '', category,
        (p.promotions || []).map((x) => x.description).filter(Boolean)[0] || '']);
    }
  }
}

async function walk(cat, depth) {
  const json = await api(`v5/product-pages?categoryId=${cat.categoryId}&limit=${CAP}&offset=0&tag=web`);
  const total = json.totalProducts ?? 0;
  const children = cat.childCategories || [];
  if (total >= CAP && children.length) {
    for (const ch of children) await walk(ch, depth + 1);
    return;
  }
  take(json, cat.name);
  // Categoría sin hijas con más de 300: se intenta paginar.
  for (let offset = CAP; total > CAP && offset < total; offset += CAP) {
    take(await api(`v5/product-pages?categoryId=${cat.categoryId}&limit=${CAP}&offset=${offset}&tag=web`), cat.name);
  }
}

const started = Date.now();
const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
const prevRows = prev?.products || [];
const done = new Set(); // secciones principales refrescadas por completo
let blocked = null;
try {
  const tree = await api('v1/categories?decoration=false&categoryDepth=6');
  for (const top of tree) {
    if (SKIP_TOP.test(top.name.trim())) continue;
    const before = products.size;
    await walk(top, 0);
    done.add(top.name);
    save(false); // guarda tras cada sección por si la ejecución se corta
    console.log(`${top.name}: +${products.size - before} (total ${products.size}, ${requests} peticiones, ${Math.round((Date.now() - started) / 60000)} min)`);
  }
} catch (err) {
  if (!(err instanceof Blocked)) throw err;
  blocked = err.message;
  console.log(`Esclat ha cortado: ${blocked}. Se guarda lo conseguido.`);
}

// Escribe lo conseguido. Los productos del catálogo anterior que no se han refrescado se conservan
// hasta que la descarga termina entera.
function save(complete) {
  const all = new Map(products);
  let kept = 0;
  if (!complete) for (const r of prevRows) if (!all.has(r[0])) { all.set(r[0], r); kept++; }
  if (all.size < 1000 || all.size < prevRows.length * 0.6) return null;
  const list = [...all.values()].sort((a, b) => a[1].localeCompare(b[1], 'ca'));
  writeFileSync(OUT, JSON.stringify({ updatedAt: new Date().toISOString().slice(0, 10), complete, fields: FIELDS, products: list }) + '\n');
  return { total: list.length, kept };
}

const r = save(!blocked);
if (!r) {
  console.error(`Solo ${products.size} productos (antes ${prevRows.length}): no se modifica data/esclat.json.`);
  process.exit(1);
}
console.log(`Esclat: ${r.total} productos (${r.kept} conservados de la semana anterior) en ${requests} peticiones, ${Math.round((Date.now() - started) / 60000)} min.${blocked ? ' Incompleto: ' + blocked : ''}`);
