// Ametller Origen — la tienda (www.ametllerorigen.com) corre sobre Salesforce Commerce Cloud
// (PWA Kit, rutas /mobify/). El antiguo catálogo público de VTEX ya no existe (404) y la API
// de Salesforce exige un token de sesión de la propia web, así que no hay búsqueda automática.
// En la app los precios de Ametller se introducen a mano desde cada celda de la lista.
import { StoreError } from './http.js';

export const info = {
  id: 'ametller',
  name: 'Ametller Origen',
  api: 'Sin API accesible (Salesforce Commerce Cloud con token de sesión): precios manuales',
  manualOnly: true,
};

export async function search() {
  throw new StoreError('ametller', 'sin búsqueda automática; introduce el precio a mano', 501);
}
