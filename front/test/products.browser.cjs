const assert = require('node:assert/strict');
const { join } = require('node:path');
const { action, button, dialog, row, verifyCatalogLayout, withCatalogBrowser } = require('./catalog-browser-fixtures.cjs');

withCatalogBrowser({ catalog: 'products', path: '/productos', title: 'Productos' }, async ({ db, tenantId, login }) => {
  const page = await login('OWNER');
  const productName = 'Estampado por encargo para telas, accesorios y prendas personalizadas';
  const crumbs = page.getByRole('navigation', { name: 'Ruta de navegación', exact: true });
  const current = crumbs.locator('[aria-current=page]:visible');
  const evidence = process.env.CREATIX_BREADCRUMB_EVIDENCE;
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.getByText('Aún no hay productos').waitFor();
  const { rows: [category] } = await db.query(
    'INSERT INTO product_categories ("tenantId", name, code) VALUES ($1, $2, $3) RETURNING id',
    [tenantId, 'Textiles', 'TEXT'],
  );
  const { rows: [unit] } = await db.query("SELECT id FROM units_of_measure WHERE origin = 'STANDARD' AND code = 'UD'");
  await button(page, 'Nuevo producto').click();
  const create = dialog(page, 'Nuevo producto');
  await create.getByLabel('Código *').fill(' s-01 ');
  await create.getByLabel('Nombre *').fill(productName);
  await create.getByLabel('Tipo', { exact: true }).selectOption('SERVICE');
  assert.equal(await create.locator('[formControlName=supplyPreference]').inputValue(), 'ON_DEMAND');
  assert.equal(await create.getByLabel('Control de inventario').inputValue(), 'NONE');
  assert.ok(await create.getByLabel('Control de inventario').isDisabled());
  await button(create, 'Guardar').click();
  await create.getByText('Selecciona la unidad base.').waitFor();
  await create.getByLabel('Categoría').selectOption(category.id);
  await create.getByLabel('Unidad base *').selectOption(unit.id);
  await create.getByLabel('Material').fill('Textil');
  await create.getByLabel('Personalizable').check();
  await button(create, 'Guardar').click();
  await create.waitFor({ state: 'hidden' });
  await page.getByRole('status').filter({ hasText: 'Producto guardado.' }).waitFor();
  const named = row(page, productName);
  await named.getByRole('cell', { name: 'S-01' }).waitFor();
  await named.getByRole('cell', { name: 'Bajo pedido' }).waitFor();
  assert.deepEqual((await crumbs.getByRole('link').allTextContents()).map((label) => label.trim()), ['Inicio', 'Configuración']);
  assert.equal(await current.textContent(), 'Productos');
  assert.equal(await current.evaluate((element) => element.tagName), 'SPAN');
  const desktopStyle = await crumbs.evaluate((nav) => ({
    margin: getComputedStyle(nav.parentElement).marginBottom,
    font: getComputedStyle(nav).fontSize,
    gap: getComputedStyle(nav.querySelector('.trail')).gap,
    links: [...nav.querySelectorAll('.trail a')].map((link) => [getComputedStyle(link).textDecorationLine, getComputedStyle(link).color]),
    active: [getComputedStyle(nav.querySelector('.trail [aria-current]')).color, getComputedStyle(nav.querySelector('.trail [aria-current]')).fontWeight],
    icons: [...nav.querySelectorAll('.trail svg')].map((icon) => [icon.getAttribute('aria-hidden'), getComputedStyle(icon).width, getComputedStyle(icon).color]),
  }));
  assert.deepEqual(desktopStyle, {
    margin: '16px',
    font: '13px',
    gap: '8px',
    links: [['none', 'rgb(100, 116, 139)'], ['none', 'rgb(100, 116, 139)']],
    active: ['rgb(15, 23, 42)', '600'],
    icons: [['true', '16px', 'rgb(124, 58, 237)'], ['true', '16px', 'rgb(148, 163, 184)'], ['true', '16px', 'rgb(148, 163, 184)']],
  });
  if (evidence) await crumbs.screenshot({ path: join(evidence, 'desktop.png') });
  const home = crumbs.getByRole('link', { name: 'Inicio', exact: true });
  assert.equal(await home.evaluate((link) => getComputedStyle(link).transitionDuration), '0.16s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await home.hover();
  assert.deepEqual(await home.evaluate((link) => {
    const style = getComputedStyle(link);
    return [style.color, style.textDecorationLine, style.transitionDuration];
  }), ['rgb(124, 58, 237)', 'none', '0s']);
  await page.emulateMedia({ reducedMotion: null });
  await page.getByRole('searchbox', { name: 'Buscar producto' }).fill('s-01');
  await page.getByLabel('Filtrar por tipo').selectOption('SERVICE');
  await page.getByLabel('Por página').selectOption('5');
  await page.getByText('1 de 1 producto').waitFor();
  await action(page, productName, 'Editar');
  const edit = dialog(page, 'Editar producto');
  await edit.getByLabel('Material').fill('Algodón');
  const dismissed = page.waitForEvent('dialog').then(async (prompt) => {
    assert.match(prompt.message(), /Descartar/);
    await prompt.dismiss();
  });
  await page.keyboard.press('Escape');
  await dismissed;
  await edit.waitFor();
  await button(edit, 'Guardar cambios').click();
  await edit.waitFor({ state: 'hidden' });
  await action(page, productName, 'Desactivar');
  const confirm = dialog(page, 'Desactivar ' + productName);
  await button(confirm, 'Desactivar').click();
  await named.getByRole('cell', { name: 'Inactivo' }).waitFor();
  await action(page, productName, 'Ver ficha');
  await page.waitForURL('**/productos/*/general');
  await page.getByRole('heading', { name: productName }).waitFor();
  await page.getByText('Algodón', { exact: true }).waitFor();
  const detail = page.url();
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  let documentLoads = 0;
  const countLoad = (request) => {
    if (request.resourceType() === 'document') documentLoads++;
  };
  page.on('request', countLoad);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('navigation', { name: 'Secciones de la ficha' }).getByRole('link', { name: 'Variantes' }).click();
  await current.filter({ hasText: 'Variantes' }).waitFor();
  const productLink = crumbs.getByRole('link', { name: productName, exact: true });
  await productLink.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await productLink.evaluate((link) => getComputedStyle(link).outlineStyle), 'solid');
  await page.keyboard.press('Enter');
  await page.waitForURL(detail);
  await current.filter({ hasText: productName }).waitFor();
  await page.setViewportSize({ width: 320, height: 740 });
  const back = crumbs.getByRole('link', { name: 'Volver a Productos', exact: true });
  assert.equal(await crumbs.getByRole('link').count(), 1);
  assert.ok((await back.boundingBox()).height >= 44);
  if (evidence) await crumbs.screenshot({ path: join(evidence, 'mobile.png') });
  await page.getByRole('navigation', { name: 'Secciones de la ficha' }).getByRole('link', { name: 'Variantes' }).click();
  const backToProduct = crumbs.getByRole('link', { name: 'Volver a ' + productName, exact: true });
  await backToProduct.waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await backToProduct.click();
  await page.waitForURL(detail);
  await back.click();
  await page.waitForURL('**/productos');
  await crumbs.getByRole('link', { name: 'Volver a Configuración', exact: true }).waitFor();
  await page.setViewportSize({ width: 768, height: 1024 });
  await crumbs.getByRole('link', { name: 'Inicio', exact: true }).waitFor();
  await page.goBack();
  await page.waitForURL(detail);
  await crumbs.getByRole('link', { name: 'Productos', exact: true }).click();
  await page.waitForURL('**/productos');
  await current.filter({ hasText: 'Productos' }).waitFor();
  await crumbs.getByRole('link', { name: 'Configuración', exact: true }).click();
  await page.waitForURL('**/configuracion');
  await page.getByRole('heading', { name: 'Configuración', exact: true }).waitFor();
  await page.goBack();
  await page.waitForURL('**/productos');
  assert.equal(documentLoads, 0);
  page.off('request', countLoad);
  await page.getByText('1 de 1 producto').waitFor();
  await verifyCatalogLayout(page, 'Nuevo producto', 'Paginación de productos');

  const member = await login('MEMBER');
  await row(member, productName).waitFor();
  assert.equal(await button(member, 'Nuevo producto').count(), 0);
  await button(row(member, productName), 'Acciones de ' + productName).click();
  assert.equal(await member.getByRole('menuitem', { name: 'Editar' }).count(), 0);
  await member.getByRole('menuitem', { name: 'Ver ficha' }).click();
  await member.waitForURL(detail);
  await member.getByText('Algodón', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('Productos: alta, edición, filtros, ficha, breadcrumbs sin recarga, historial, permisos y tres tamaños.');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
