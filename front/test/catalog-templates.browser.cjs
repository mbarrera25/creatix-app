const assert = require('node:assert/strict');
const { button, dialog, withCatalogBrowser } = require('./catalog-browser-fixtures.cjs');

const catalog = 'catalog-templates';
const path = '/configuracion/catalogos/plantillas-empresariales';
const title = 'Plantillas empresariales';

withCatalogBrowser({ catalog, path, title, settingLabel: 'Inicialización de catálogos empresariales' }, async ({ db, tenantId, login }) => {
  const page = await login('OWNER');
  const errors = [];
  const card = page.getByRole('article', { name: 'Personalización textil' });
  const open = button(card, 'Ver contenido');
  const target = dialog(page, 'Personalización textil');
  const apply = button(target, 'Aplicar plantilla');
  page.on('pageerror', (error) => errors.push(error.message));

  await page.getByText('Aún no hay aplicaciones').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Ver contenido', exact: true }).count(), 5);

  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await open.click();
    await target.getByText('Nuevos registros', { exact: true }).waitFor();
    const bounds = await target.boundingBox();
    assert.equal(bounds.width, Math.min(460, width));
    assert.equal(bounds.x + bounds.width, width);
    const footer = target.locator('footer');
    const initial = await footer.boundingBox();
    assert.equal(initial.y + initial.height, height);
    assert.ok(await target.locator('.body').evaluate((body) => {
      body.scrollTop = body.scrollHeight;
      return body.scrollTop > 0;
    }));
    assert.deepEqual(await footer.boundingBox(), initial);
    await page.keyboard.press('Escape');
    await target.waitFor({ state: 'hidden' });
    assert.ok(await open.evaluate((element) => element === document.activeElement));
    await page.getByRole("navigation", { name: "Paginación de aplicaciones" }).scrollIntoViewIfNeeded();
    const layout = await page.evaluate(() => {
      const main = document.querySelector('main');
      main.scrollTop = main.scrollHeight;
      return {
        width: document.documentElement.scrollWidth,
        navTop: document.querySelector('cx-bottom-navigation nav').getBoundingClientRect().top,
        pagerBottom: main.querySelector('cx-pagination nav').getBoundingClientRect().bottom,
        cards: [...document.querySelectorAll('.stats article')].map((item) => item.clientHeight),
      };
    });
    assert.equal(layout.width, width);
    assert.ok(layout.pagerBottom < layout.navTop, JSON.stringify(layout));
    assert.equal(new Set(layout.cards).size, 1);
  }

  await open.click();
  await button(target, 'Deseleccionar todo').click();
  await target.getByText('Selecciona al menos un catálogo para previsualizarlo.').waitFor();
  assert.ok(await apply.isDisabled());
  await target.getByRole('checkbox', { name: /Valores de atributos/ }).check();
  await target.getByRole('list', { name: 'Conflictos y dependencias' }).getByText(/Incluye el catálogo de «Talla»/).first().waitFor();
  assert.ok(await apply.isDisabled());
  await target.getByRole('checkbox', { name: /Valores de atributos/ }).uncheck();
  await page.route('**/catalog-templates/*/preview', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 450));
    await route.continue();
  }, { times: 1 });
  await target.getByRole('checkbox', { name: /^Categorías/ }).check();
  await target.getByText('Calculando previsualización…').waitFor();
  assert.ok(await apply.isDisabled());
  await apply.click();
  const confirm = dialog(page, 'Confirmar aplicación');
  await button(confirm, 'Cancelar').click();
  assert.equal((await db.query('SELECT id FROM tenant_template_applications WHERE "tenantId" = $1', [tenantId])).rowCount, 0);
  await apply.click();
  let submissions = 0;
  await page.route('**/catalog-templates/*/apply', async (route) => {
    if (route.request().method() === 'POST') {
      submissions++;
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    await route.continue();
  });
  await button(confirm, 'Confirmar aplicación').click();
  await confirm.getByText('Aplicando plantilla…').waitFor();
  assert.ok(await button(confirm, 'Aplicando…').isDisabled());
  await card.getByText('Aplicada parcialmente', { exact: true }).waitFor();
  assert.equal(submissions, 1);
  await page.getByRole('status').filter({ hasText: '5 creados' }).waitFor();

  await open.click();
  await button(target, 'Deseleccionar todo').click();
  await target.getByText('Selecciona al menos un catálogo para previsualizarlo.').waitFor();
  await target.getByRole('checkbox', { name: /^Categorías/ }).check();
  await apply.click();
  await button(confirm, 'Confirmar aplicación').click();
  await page.getByRole('row').filter({ hasText: 'Sin cambios' }).waitFor();

  await page.getByLabel('Por página').selectOption('5');
  await page.getByRole('searchbox').fill('textil');
  await page.getByLabel('Filtrar por resultado').selectOption('NO_CHANGES');
  await page.getByText('1–1 de 1 aplicaciones', { exact: true }).waitFor();
  const menuTrigger = button(page, 'Acciones de Personalización textil');
  await menuTrigger.scrollIntoViewIfNeeded();
  await menuTrigger.evaluate(async (trigger) => {
    trigger.focus({ preventScroll: true });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.keyboard.press('ArrowDown');
  await page.getByRole('menuitem', { name: 'Ver detalle' }).waitFor();
  await page.keyboard.press('Enter');
  const detail = dialog(page, 'Detalle de la aplicación');
  await detail.getByText('Conservados / omitidos', { exact: true }).waitFor();
  await detail.getByText('Franelas', { exact: true }).waitFor();
  await page.keyboard.press('Escape');

  await page.getByLabel('Hasta', { exact: true }).fill('2001-01-01');
  await page.getByText('No hay aplicaciones que coincidan').waitFor();
  await button(page, 'Limpiar filtros').click();
  await page.getByText('1–2 de 2 aplicaciones', { exact: true }).waitFor();

  const reader = await login('MEMBER');
  await button(reader.getByRole('article', { name: 'Personalización textil' }), 'Ver contenido').click();
  const readOnly = dialog(reader, 'Personalización textil');
  await readOnly.getByText('Nuevos registros', { exact: true }).waitFor();
  await readOnly.getByText(/Acceso de solo lectura/).waitFor();
  assert.ok(await button(readOnly, 'Aplicar plantilla').isDisabled());
  assert.deepEqual(errors, []);
  console.log('Plantillas verificadas con Chrome y API real en escritorio, tablet y móvil.');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
