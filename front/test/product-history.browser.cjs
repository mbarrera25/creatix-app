const assert = require('node:assert/strict');
const { action, button, dialog, withCatalogBrowser } = require('./catalog-browser-fixtures.cjs');

const app = process.env.CREATIX_APP_URL ?? 'http://localhost:4200';
const api = process.env.CREATIX_API_URL ?? 'http://localhost:3000/api';
const tabs = [
  ['general', 'General', 'Información del producto'],
  ['atributos', 'Atributos', 'Atributos'],
  ['variantes', 'Variantes', 'Variantes'],
  ['sku-codigos', 'SKU y códigos', 'SKU y códigos de barras'],
  ['personalizacion', 'Personalización', 'Personalización'],
  ['dimensiones', 'Dimensiones', 'Dimensiones'],
  ['imagenes', 'Imágenes', 'Imágenes'],
  ['unidades', 'Unidades', 'Unidades'],
  ['componentes', 'Componentes', 'Componentes'],
  ['historial', 'Historial', 'Historial'],
];
const nav = (page) => page.getByRole('navigation', { name: 'Secciones de la ficha' });
const tab = (page, name) => nav(page).getByRole('link', { name, exact: true });
const search = (page) => page.getByRole('searchbox', { name: 'Buscar en el historial' });
const table = (page) => page.getByRole('table', { name: 'Historial del producto' });

withCatalogBrowser({ catalog: 'product-history', title: 'Productos' }, async ({ db, login }) => {
  const owner = await login('OWNER');
  const errors = [];
  owner.on('pageerror', (error) => errors.push(error.message));
  const { rows: [unit] } = await db.query("SELECT id FROM units_of_measure WHERE origin = 'STANDARD' AND code = 'UD'");
  await owner.goto(app + '/productos');
  await button(owner, 'Nuevo producto').click();
  const form = dialog(owner, 'Nuevo producto');
  await form.getByLabel('Código *').fill('OLA5-KIT');
  await form.getByLabel('Nombre *').fill('Kit de la ficha integral');
  await form.getByLabel('Tipo', { exact: true }).selectOption('KIT');
  await form.getByLabel('Unidad base *').selectOption(unit.id);
  await button(form, 'Guardar').click();
  await form.waitFor({ state: 'hidden' });
  await action(owner, 'Kit de la ficha integral', 'Ver ficha');
  await owner.waitForURL('**/productos/*/general');
  const detail = new URL(owner.url()).pathname.replace(/general$/, '');
  const productId = detail.split('/')[2];
  const resource = api + '/tenants/active/catalogs/products/' + productId;
  const token = await owner.evaluate(() => JSON.parse(localStorage.getItem('creatix_session')).accessToken);
  const headers = { Authorization: 'Bearer ' + token };
  for (const material of ['Papel', 'Cartón', 'Algodón', 'Vinil', 'Lino']) {
    assert.ok((await owner.request.patch(resource, { headers, data: { material } })).ok());
  }
  const product = await (await owner.request.get(resource, { headers })).json();
  assert.ok((await owner.request.patch(resource + '/identifiers/' + product.defaultVariantId, {
    headers, data: { sku: 'HISTORIAL-01' },
  })).ok());

  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
    await owner.setViewportSize({ width, height });
    await owner.goto(app + detail + 'historial');
    await table(owner).waitFor();
    for (const [path, label, heading] of [['historial', 'Historial', 'Historial'], ...tabs]) {
      await tab(owner, label).click();
      await owner.waitForURL('**' + detail + path);
      await owner.getByRole('heading', { name: heading, exact: true }).waitFor();
      await owner.waitForFunction((name) => {
        const strip = document.querySelector('nav[aria-label="Secciones de la ficha"]');
        const active = strip?.querySelector('a[aria-current="page"]');
        if (active?.textContent.trim() !== name) return false;
        const viewport = strip.getBoundingClientRect();
        const bounds = active.getBoundingClientRect();
        return bounds.left >= viewport.left - 1 && bounds.right <= viewport.right + 1;
      }, label);
      assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth), width);
    }
  }

  await table(owner).getByRole('rowheader', { name: 'Producto creado' }).waitFor();
  await owner.getByRole('combobox', { name: 'Eventos por página' }).selectOption('5');
  await button(owner, 'Página siguiente').click();
  await table(owner).getByRole('rowheader', { name: 'Producto creado' }).waitFor();
  await owner.getByRole('combobox', { name: 'Filtrar historial por sección' }).selectOption('identifiers');
  await search(owner).fill('codigo');
  await table(owner).getByRole('rowheader', { name: 'SKU o código de barras actualizado' }).waitFor();
  await owner.getByText('1 evento', { exact: true }).waitFor();
  await search(owner).fill('sin coincidencia');
  await owner.getByText('No hay eventos que coincidan').waitFor();
  await button(owner, 'Limpiar filtros').click();
  await owner.getByText('7 eventos', { exact: true }).waitFor();
  await owner.getByRole('link', { name: 'Volver a Kit de la ficha integral' }).click();
  await owner.waitForURL('**' + detail + 'general');
  await owner.goBack();
  await table(owner).waitFor();

  await owner.route('**/history?*', (route) => route.fulfill({ status: 500, json: {} }), { times: 1 });
  await owner.reload();
  await owner.getByRole('alert').getByText('No se pudo cargar el historial').waitFor();
  await button(owner, 'Volver a intentar').click();
  await table(owner).waitFor();

  const admin = await login('ADMIN');
  await admin.goto(app + detail + 'historial');
  await table(admin).waitFor();
  const member = await login('MEMBER');
  await member.goto(app + detail + 'historial');
  await member.getByText('Historial restringido').waitFor();
  assert.equal(await tab(member, 'Historial').count(), 0);
  await tab(member, 'Imágenes').click();
  await member.getByRole('heading', { name: 'Imágenes', exact: true }).waitFor();
  assert.equal(await button(member, 'Agregar imagen').count(), 0);
  const viewer = await login('VIEWER');
  await viewer.goto(app + detail + 'historial');
  await viewer.getByText('Tu rol no tiene permiso para consultar productos.').waitFor();
  assert.equal(await nav(viewer).count(), 0);
  assert.deepEqual(errors, []);
  console.log('Ola 5: ficha integral, historial real y paginado, permisos, reintento y tres resoluciones.');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
