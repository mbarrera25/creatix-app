const assert = require('node:assert/strict');
const { action, button, dialog, row, verifyCatalogLayout, withCatalogBrowser } = require('./catalog-browser-fixtures.cjs');

const catalog = 'sales-channels';
const path = '/configuracion/catalogos/canales-de-venta';
const title = 'Canales de venta';

withCatalogBrowser({ catalog, path, title }, async ({ db, tenantId, login }) => {
  const page = await login('OWNER');
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.getByText('Aún no hay canales').waitFor();
  await button(page, 'Nuevo canal').click();
  const create = dialog(page, 'Nuevo canal');
  const name = create.getByLabel('Nombre *', { exact: true });
  const code = create.getByLabel('Código *', { exact: true });
  await button(create, 'Guardar').click();
  await create.getByText('Completa este campo.').first().waitFor();
  assert.equal(await code.getAttribute('aria-invalid'), 'true');
  assert.equal(await name.getAttribute('aria-invalid'), 'true');
  await name.fill(' Tienda   física ');
  await code.fill(' tda ');
  let posts = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/sales-channels')) posts++;
  });
  await create.locator('form').evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
  await row(page, 'Tienda física').getByText('TDA', { exact: true }).waitFor();
  assert.equal(posts, 1);
  await page.getByText('Canal guardado.').waitFor();

  await button(page, 'Nuevo canal').click();
  await name.fill('Otra tienda');
  await code.fill('tda');
  await button(create, 'Guardar').click();
  await create.locator('#sales-channel-code-error').getByText(/con ese código/).waitFor();
  await button(create, 'Cancelar').click();

  const search = page.getByRole('searchbox', { name: 'Buscar canal' });
  const filter = page.getByRole('combobox', { name: 'Filtrar por estado' });
  const pager = page.getByRole('navigation', { name: 'Paginación de canales' });
  await search.fill('tda');
  await filter.selectOption('active');
  await pager.getByText('1 de 1 canal').waitFor();
  await action(page, 'Tienda física', 'Editar');
  const edit = dialog(page, 'Editar canal');
  await edit.getByLabel('Descripción', { exact: true }).fill('Punto de atención');
  await button(edit, 'Guardar cambios').click();
  await row(page, 'Tienda física').getByText('Punto de atención').waitFor();
  assert.equal(await filter.inputValue(), 'active');
  assert.equal(await search.inputValue(), 'tda');
  await action(page, 'Tienda física', 'Desactivar');
  const confirm = dialog(page, 'Desactivar Tienda física');
  await confirm.getByText(/conservará sus referencias históricas/).waitFor();
  await button(confirm, 'Desactivar').click();
  await page.getByText('No hay canales que coincidan').waitFor();
  await filter.selectOption('inactive');
  await row(page, 'Tienda física').getByText('Inactivo', { exact: true }).waitFor();
  await action(page, 'Tienda física', 'Activar');
  await button(dialog(page, 'Activar Tienda física'), 'Activar').click();
  await page.getByText('No hay canales que coincidan').waitFor();
  await db.query(`
    INSERT INTO sales_channels ("tenantId", code, name)
    SELECT $1, 'EVT-' || lpad(n::text, 2, '0'), 'Evento ' || lpad(n::text, 2, '0')
    FROM generate_series(1, 22) AS fixture(n)
  `, [tenantId]);
  await page.route('**/api/tenants/active/catalogs/sales-channels?*', (route) => route.fulfill({ status: 500 }), { times: 1 });
  await button(page, 'Limpiar filtros').click();
  await page.getByText('No se pudo mostrar el catálogo').waitFor();
  await button(page, 'Volver a intentar').click();
  await pager.getByText('1–10 de 23 canales').waitFor();
  await button(page, 'Nombre').click();
  await row(page, 'Tienda física').waitFor();
  assert.equal(await page.getByRole('columnheader', { name: 'Nombre' }).getAttribute('aria-sort'), 'descending');
  const next = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/sales-channels') && url.searchParams.get('page') === '2' &&
      url.searchParams.get('sort') === '-name' && response.ok();
  });
  await button(pager, 'Página siguiente').click();
  assert.equal((await (await next).json()).items.length, 10);
  await pager.getByText('11–20 de 23 canales').waitFor();
  await pager.getByRole('combobox', { name: 'Por página' }).selectOption('50');
  await pager.getByText('1–23 de 23 canales').waitFor();
  assert.deepEqual(await page.getByRole('region', { name: 'Resumen del catálogo de canales' }).locator('strong').allTextContents(), ['23', '23', '0']);
  await verifyCatalogLayout(page, 'Nuevo canal', 'Paginación de canales');

  const member = await login('MEMBER');
  await row(member, 'Evento 01').waitFor();
  assert.equal(await button(member, 'Nuevo canal').count(), 0);
  assert.equal(await button(member, 'Acciones de Evento 01').count(), 0);
  assert.deepEqual(errors, []);
  console.log('CRX-024: CRUD, filtros, paginación, orden, permisos y tres resoluciones.');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
