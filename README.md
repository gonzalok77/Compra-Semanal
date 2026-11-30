# Compra Semanal — versión móvil

Recetas, menú semanal y lista de la compra con precios de Mercadona, Consum, Esclat y Ametller Origen. Es una PWA: se instala en la pantalla de inicio del móvil y funciona sin conexión.

## Qué incluye
- `index.html`: la app completa (menú, recetas, lista de la compra y ajustes).
- `sw.js`: service worker. Caché offline, red primero para recibir actualizaciones y precios nuevos.
- `manifest.webmanifest` + `icons/`: instalación como app.
- `data/prices.json`: catálogo de precios que lee la app. Lo regenera GitHub Actions cada semana.
- `data/consum.json`: catálogo completo de Consum (unos 9.500 productos) en el que busca la app. Consum no permite consultar su web desde otra, así que GitHub Actions lo descarga cada domingo con `scripts/catalogo-consum.mjs`.
- `data/esclat.json`: catálogo completo de Esclat (unos 21.000 productos), descargado igual cada domingo con `scripts/catalogo-esclat.mjs`. Los nombres están en catalán: busca *pit de pollastre*, no *pechuga*.
- `data/ingredientes.txt`: ingredientes extra que se añaden al catálogo (uno por línea).
- `scripts/`: el script que busca los precios (`actualizar-precios.mjs`) y los conectores de cada súper.
- `.github/workflows/precios.yml`: la actualización automática de precios.

## Cómo funciona
1. **Recetas**: vienen 14 de partida. Puedes crear las tuyas o pulsar *Dame opciones* para que Claude proponga ideas (necesita clave de API, ver abajo).
2. **Menú**: comida y cena de lunes a domingo, con raciones. *Rellenar huecos* completa lo vacío (con Claude si hay clave; si no, con tu recetario).
3. **Súper por ingrediente**: al crear o editar una receta, cada ingrediente tiene un selector de súper (o *Cualquier súper*, que va al más barato) y *Todo de* los pone todos de golpe. Con *Producto* fijas además el producto exacto: Mercadona busca en directo en toda su tienda online; Consum, en su catálogo completo (`data/consum.json`, unos 9.500 productos, actualizado cada domingo); Esclat, en su catálogo completo (`data/esclat.json`, unos 21.000 productos); Ametller, a mano. En la lista de la compra cada ingrediente va al súper elegido aunque otro sea más barato. Las recetas que propone Claude pasan por el editor para elegirlo antes de guardarlas.
4. **Compra**: suma los ingredientes de la semana escalados por raciones y agrupados por sección. Calcula cuántos envases necesitas y muestra el total por súper y la **cesta óptima** (cada artículo donde sale más barato). Tocando un artículo eliges el producto de cada tienda, pones un precio a mano o lo marcas como despensa.

## Precios
GitHub Actions ejecuta `scripts/actualizar-precios.mjs` **cada domingo por la tarde** y guarda el resultado en `data/prices.json`. La app lo lee al abrirse.

| Súper | Fuente | Estado |
|---|---|---|
| Mercadona | Buscador Algolia de tienda.mercadona.es (no oficial) | Automático. Precios de la zona `vlc1` (Valencia) |
| Consum | API REST interna de tienda.consum.es (no oficial) | Automático. Además, catálogo completo en `data/consum.json` |
| Esclat | API interna de compraonline.bonpreuesclat.cat | Automático. Catálogo completo en `data/esclat.json`. Su anti-bots corta cada pocas peticiones, así que la descarga va despacio (1,5–2 h) y guarda tras cada sección; si no termina, conserva los productos de la semana anterior |
| Ametller Origen | Sin API accesible | Precio a mano en la app |

- **Actualizar ahora**: pestaña *Actions* → *Actualizar precios* → *Run workflow*.
- **Añadir ingredientes nuevos**: añádelos a `data/ingredientes.txt` (uno por línea). Desde la app, el botón *Añadir al catálogo* copia los que faltan y abre ese fichero para editarlo.
- **Otra zona de Mercadona**: define la variable `MERCADONA_WAREHOUSE` en el workflow (`bcn1`, `mad1`, `alc1`, `svq1`, `mlg1`…).

Son APIs internas de las webs: pueden cambiar sin aviso. Si un conector deja de funcionar, el script conserva los precios anteriores y la ejecución sigue con las demás tiendas.

## Ideas con Claude
*Dame opciones* y *Rellenar huecos* usan la API de Anthropic directamente desde el móvil. Crea una clave en console.anthropic.com → API Keys y pégala en **Ajustes → Ideas con Claude**. Se guarda solo en el navegador de ese dispositivo y no se sube al repositorio. El uso se cobra en tu cuenta de Anthropic.

## Datos
Todo se guarda **solo en el navegador del dispositivo** (`localStorage`, clave `compra-semanal-v1`).
- Copia de seguridad: **Ajustes → Exportar (JSON)** abre la hoja de compartir del móvil.
- Pasar datos a otro dispositivo: exporta en uno e **Importar JSON** en el otro.
- Borrar los datos del navegador o desinstalar la app borra los datos: exporta con regularidad.

## Publicar
GitHub Pages: Settings → Pages → Deploy from branch → `main` / root.

## Instalar en el móvil
- **iPhone (Safari)**: Compartir → Añadir a pantalla de inicio.
- **Android (Chrome)**: menú ⋮ → Instalar aplicación.

## Actualizar la app
Tras cambiar archivos, sube la versión de `CACHE` en `sw.js` (`compra-v2`, …) para forzar la recarga en los dispositivos. Los precios no lo necesitan: `data/prices.json` se pide siempre a la red primero.
