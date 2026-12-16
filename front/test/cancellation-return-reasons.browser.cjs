const assert = require('node:assert/strict');
const { action, button, dialog, row, verifyCatalogLayout, withCatalogBrowser } = require('./catalog-browser-fixtures.cjs');

const catalog = 'cancellation-return-reasons';
const path = '/configuracion/catalogos/motivos-de-cancelacion-y-devolucion';
const title = 'Motivos de cancelación y devolución';

withCatalogBrowser({ catalog, path, title }, async ({ db, tenantId, login }) => {
  const page = await login('OWNER');
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.getByText('Aún no hay motivos').waitFor();
  const newReason = button(page, 'Nuevo motivo');
  await newReason.click();
  const create = dialog(page, 'Nuevo motivo');
  const name = create.getByLabel('Nombre *', { exact: true });
  const code = create.getByLabel('Código *', { exact: true });
  const type = create.getByRole('combobox', { name: 'Tipo *', exact: true });
  const observations = create.getByRole('switch', { name: 'Requiere observaciones' });
  await button(create, 'Guardar').click();
  await create.getByText('Selecciona un tipo.', { exact: true }).waitFor();
  assert.equal(await code.getAttribute('aria-invalid'), 'true');
  assert.equal(await name.getAttribute('aria-invalid'), 'true');
  assert.equal(await type.getAttribute('aria-invalid'), 'true');
  await name.fill('Solicitud de cliente');
  await code.fill(' sol ');
  await type.selectOption('CANCELLATION');
  await observations.check();
  await button(create, 'Guardar').click();
  const cancellation = row(page, 'Solicitud de cliente').filter({ hasText: 'Cancelación' });
  await cancellation.getByText('Obligatorias', { exact: true }).waitFor();

  await newReason.click();
  await name.fill('SOLICITUD DE CLIENTE');
  await code.fill('sol');
  await type.selectOption('CANCELLATION');
  await button(create, 'Guardar').click();
  await create.getByText(/con ese nombre|con ese código/).waitFor();
  await name.fill('Solicitud de cliente');
  await type.selectOption('RETURN');
  await button(create, 'Guardar').click();
  const returned = row(page, 'Solicitud de cliente').filter({ hasText: 'Devolución' });
  await returned.getByText('Opcionales', { exact: true }).waitFor();

  const filter = page.getByRole('combobox', { name: 'Filtrar por tipo' });
  const status = page.getByRole('combobox', { name: 'Filtrar por estado' });
  const search = page.getByRole('searchbox', { name: 'Buscar motivo' });
  const pager = page.getByRole('navigation', { name: 'Paginación de motivos' });
  await filter.selectOption('CANCELLATION');
  await status.selectOption('active');
  await search.fill('sol');
  await pager.getByText('1 de 1 motivo').waitFor();
  await action(page, 'Solicitud de cliente', 'Editar');
  const edit = dialog(page, 'Editar motivo');
  const editType = edit.getByRole('combobox', { name: 'Tipo *', exact: true });
  await editType.selectOption('RETURN');
  await db.query(`
    INSERT INTO cancellation_return_reason_uses ("tenantId", "reasonId", type)
    SELECT "tenantId", id, type FROM cancellation_return_reasons
    WHERE "tenantId" = $1 AND code = 'SOL' AND type = 'CANCELLATION'
  `, [tenantId]);
  await edit.getByLabel('Descripción', { exact: true }).fill('Solicitud registrada');
  await button(edit, 'Guardar cambios').click();
  await edit.getByText('El tipo está bloqueado porque el motivo tiene referencias históricas.', { exact: true }).waitFor();
  assert.ok(await editType.isDisabled());
  assert.equal(await editType.inputValue(), 'CANCELLATION');
  await button(edit, 'Guardar cambios').click();
  await cancellation.getByText('Solicitud registrada', { exact: true }).waitFor();
  assert.equal(await filter.inputValue(), 'CANCELLATION');
  assert.equal(await status.inputValue(), 'active');
  assert.equal(await search.inputValue(), 'sol');

  await action(page, 'Solicitud de cliente', 'Editar');
  await edit.getByText('El tipo se conserva para las operaciones que ya usan este motivo.').waitFor();
  assert.ok(await editType.isDisabled());
  assert.ok(await edit.getByRole('switch', { name: 'Requiere observaciones' }).isChecked());
  await edit.getByRole('switch', { name: 'Requiere observaciones' }).uncheck();
  await edit.getByRole('combobox', { name: 'Estado' }).selectOption('false');
  await button(edit, 'Guardar cambios').click();
  await button(dialog(page, 'Desactivar Solicitud de cliente'), 'Desactivar').click();
  await page.getByText('No hay motivos que coincidan').waitFor();
  await status.selectOption('inactive');
  await cancellation.getByText('Inactivo', { exact: true }).waitFor();
  await cancellation.getByText('Opcionales', { exact: true }).waitFor();
  await action(page, 'Solicitud de cliente', 'Activar');
  await button(dialog(page, 'Activar Solicitud de cliente'), 'Activar').click();
  await page.getByText('No hay motivos que coincidan').waitFor();

  await db.query(`
    INSERT INTO cancellation_return_reasons ("tenantId", code, name, type)
    SELECT $1, 'EVT-' || lpad(n::text, 2, '0'), 'Evento ' || lpad(n::text, 2, '0'), 'RETURN'
    FROM generate_series(1, 21) AS fixture(n)
  `, [tenantId]);
  await page.route('**/api/tenants/active/catalogs/cancellation-return-reasons?*',
    (route) => route.fulfill({ status: 500 }), { times: 1 });
  await button(page, 'Limpiar filtros').click();
  await page.getByText('No se pudo mostrar el catálogo').waitFor();
  await button(page, 'Volver a intentar').click();
  await pager.getByText('1–10 de 23 motivos').waitFor();
  await filter.selectOption('RETURN');
  await pager.getByText('1–10 de 22 motivos').waitFor();
  await button(page, 'Nombre').click();
  await returned.waitFor();
  const next = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/cancellation-return-reasons') && url.searchParams.get('type') === 'RETURN' &&
      url.searchParams.get('page') === '2' && url.searchParams.get('sort') === '-name' && response.ok();
  });
  await button(pager, 'Página siguiente').click();
  assert.equal((await (await next).json()).items.length, 10);
  await pager.getByText('11–20 de 22 motivos').waitFor();
  await pager.getByRole('combobox', { name: 'Por página' }).selectOption('50');
  await pager.getByText('1–22 de 22 motivos').waitFor();
  assert.deepEqual(await page.getByRole('region', { name: 'Resumen del catálogo de motivos' }).locator('strong').allTextContents(), ['23', '23', '0']);
  await verifyCatalogLayout(page, 'Nuevo motivo', 'Paginación de motivos');

  const member = await login('MEMBER');
  await row(member, 'Evento 01').waitFor();
  assert.equal(await button(member, 'Nuevo motivo').count(), 0);
  assert.equal(await button(member, 'Acciones de Evento 01').count(), 0);
  assert.deepEqual(errors, []);
  console.log('CRX-025: tipos, observaciones, bloqueo histórico, filtros, permisos y tres resoluciones.');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
