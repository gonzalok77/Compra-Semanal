// Normalización de unidades, nombres de ingredientes y tamaños de envase.

const UNIT_ALIASES = {
  g: ['g', 'gr', 'grs', 'gramo', 'gramos'],
  kg: ['kg', 'kgs', 'kilo', 'kilos'],
  ml: ['ml', 'mililitro', 'mililitros'],
  cl: ['cl'],
  l: ['l', 'lt', 'litro', 'litros'],
  ud: ['ud', 'uds', 'u', 'unidad', 'unidades', 'pieza', 'piezas', ''],
  cda: ['cda', 'cucharada', 'cucharadas'],
  cdta: ['cdta', 'cucharadita', 'cucharaditas'],
  diente: ['diente', 'dientes'],
  manojo: ['manojo', 'manojos'],
  lata: ['lata', 'latas'],
  pizca: ['pizca', 'pizcas', 'al gusto'],
};

const ALIAS_TO_UNIT = Object.fromEntries(
  Object.entries(UNIT_ALIASES).flatMap(([unit, aliases]) => aliases.map((a) => [a, unit])),
);

// unidad -> [unidad base, factor]
const TO_BASE = { g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], cl: ['ml', 10], l: ['ml', 1000] };

export function normalizeUnit(unit) {
  const u = String(unit ?? '').trim().toLowerCase().replace(/\.$/, '');
  return ALIAS_TO_UNIT[u] ?? u;
}

export function toBase(qty, unit) {
  const u = normalizeUnit(unit);
  const [base, factor] = TO_BASE[u] ?? [u, 1];
  return { qty: (Number(qty) || 0) * factor, unit: base };
}

export function formatQty(qty, unit) {
  if (unit === 'pizca') return 'al gusto';
  let q = qty;
  let u = unit;
  if (u === 'g' && q >= 1000) { q /= 1000; u = 'kg'; }
  if (u === 'ml' && q >= 1000) { q /= 1000; u = 'l'; }
  const rounded = q >= 10 ? Math.round(q) : Math.round(q * 100) / 100;
  return `${rounded} ${u}`.trim();
}

export function normalizeName(name) {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// "6 x 1 L", "500 g", "1,5 kg", "Pack 4 x 125 g" -> { qty, unit } en base (g / ml / ud)
export function parsePackSize(text) {
  if (!text) return null;
  const s = String(text).toLowerCase().replace(',', '.');
  const multi = s.match(/(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(kg|g|gr|ml|cl|l)\b/);
  if (multi) {
    const b = toBase(Number(multi[1]) * Number(multi[2]), multi[3]);
    return b;
  }
  const single = s.match(/(\d+(?:\.\d+)?)\s*(kg|g|gr|ml|cl|l|ud|uds|unidades)\b/);
  if (single) return toBase(Number(single[1]), single[2]);
  return null;
}

// Cuántos envases hacen falta para cubrir la cantidad requerida.
export function packsNeeded(need, pack) {
  if (!pack || !need || pack.unit !== need.unit || !pack.qty) return 1;
  return Math.max(1, Math.ceil(need.qty / pack.qty - 1e-9));
}

const CATEGORY_KEYWORDS = [
  ['Frutas y verduras', ['tomate', 'cebolla', 'ajo', 'pimiento', 'calabac', 'berenjena', 'zanahoria', 'patata', 'lechuga', 'espinaca', 'brocoli', 'coliflor', 'puerro', 'pepino', 'limon', 'naranja', 'manzana', 'platano', 'fresa', 'aguacate', 'perejil', 'cilantro', 'albahaca', 'champi', 'seta', 'calabaza', 'judia verde', 'esparrago', 'alcachofa', 'apio', 'jengibre', 'rucula', 'kale', 'boniato', 'uva', 'pera', 'mango', 'cebolleta', 'guisante']],
  ['Pescado y marisco', ['salmon', 'merluza', 'bacalao', 'atun', 'gamba', 'langostino', 'mejillon', 'calamar', 'sepia', 'pulpo', 'dorada', 'lubina', 'sardina', 'boqueron', 'rape', 'almeja', 'pescado']],
  ['Carne', ['pollo', 'ternera', 'cerdo', 'cordero', 'pavo', 'carne', 'chorizo', 'bacon', 'panceta', 'jamon', 'salchicha', 'lomo', 'solomillo', 'costilla', 'butifarra', 'morcilla', 'conejo']],
  ['Lácteos y huevos', ['leche', 'yogur', 'queso', 'nata', 'mantequilla', 'huevo', 'kefir', 'requeson', 'mozzarella', 'parmesano']],
  ['Panadería', ['pan', 'tortilla de trigo', 'tortita', 'masa', 'hojaldre', 'pizza']],
  ['Despensa', ['arroz', 'pasta', 'espagueti', 'macarron', 'fideo', 'harina', 'lenteja', 'garbanzo', 'alubia', 'quinoa', 'cuscus', 'avena', 'aceite', 'vinagre', 'sal', 'azucar', 'pimienta', 'comino', 'pimenton', 'oregano', 'curry', 'caldo', 'tomate triturado', 'tomate frito', 'salsa', 'mostaza', 'miel', 'soja', 'atun en lata', 'conserva', 'frutos secos', 'nuez', 'almendra', 'pan rallado', 'levadura', 'laurel', 'tomillo', 'romero', 'canela', 'chocolate', 'cacao']],
  ['Congelados', ['congelad']],
];

export function guessCategory(name) {
  const n = normalizeName(name);
  // Las entradas de despensa más específicas ganan ("tomate triturado" antes que "tomate").
  const specific = ['tomate triturado', 'tomate frito', 'atun en lata', 'pan rallado'];
  const pantryPrefixes = ['caldo', 'salsa', 'harina', 'aceite', 'vinagre', 'pimenton', 'comino', 'especias'];
  if (specific.some((k) => n.includes(k)) || pantryPrefixes.some((p) => n.startsWith(p))) return 'Despensa';
  for (const [cat, words] of CATEGORY_KEYWORDS) {
    if (words.some((w) => n.split(' ').some((tok) => tok.startsWith(w)) || n.includes(w + ' '))) return cat;
  }
  return 'Otros';
}
