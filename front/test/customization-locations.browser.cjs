const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { chromium } = require('playwright');
const { openSetting } = require('./catalog-browser-fixtures.cjs');

const requireBackend = createRequire(resolve(__dirname, '../../back/package.json'));
const { Client } = requireBackend('pg');
const { hash } = requireBackend('bcrypt');
const db = new Client({
  host: process.env.DB_HOST ?? 'localhost', port: Number(process.env.DB_PORT ?? '5433'),
  database: process.env.DB_DATABASE ?? 'creatix', user: process.env.DB_USERNAME ?? 'creatix',
  password: process.env.DB_PASSWORD,
});
const app = process.env.CREATIX_APP_URL ?? 'http://localhost:4200';
const path = '/configuracion/catalogos/ubicaciones-de-personalizacion';
const endpoint = '**/api/tenants/active/catalogs/customization-locations';
const title = 'Ubicaciones de personalización';
const password = randomUUID();
const users = [];
let tenantId;

async function createUser(role) {
  const email = `${randomUUID()}@crx019.test`;
  const { rows: [user] } = await db.query(
    'INSERT INTO users (email, "passwordHash", "firstName") VALUES ($1, $2, $3) RETURNING id',
    [email, await hash(password, 10), role],
  );
  users.push(user.id);
  await db.query('INSERT INTO tenant_memberships ("tenantId", "userId", role) VALUES ($1, $2, $3)', [tenantId, user.id, role]);
  return email;
}

async function login(page, email) {
  await page.goto(`${app}/login`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/dashboard');
}

const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const row = (page, name) => page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
const stats = (page) => page.getByRole('region', { name: 'Resumen del catálogo de ubicaciones' }).locator('strong').allTextContents();

async function action(page, item, name) {
  await button(row(page, item), `Acciones de ${item}`).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

async function verifyResponsive(page) {
  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    const trigger = button(row(page, 'Frente completo'), 'Acciones de Frente completo');
    await trigger.scrollIntoViewIfNeeded();
    await trigger.focus();
    await trigger.press('ArrowDown');
    const menu = page.getByRole('menu', { name: 'Acciones de Frente completo' });
    await menu.waitFor();
    assert.ok(await menu.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return element.matches(':popover-open') && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
    }));
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate((element) => element === document.activeElement));
    await button(page, 'Nueva ubicación').click();
    const drawer = dialog(page, 'Nueva ubicación');
    await page.waitForFunction(() => document.activeElement?.getAttribute('formControlName') === 'code');
    const bounds = await drawer.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.width <= width && bounds.height <= height);
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert.ok(await button(page, 'Nueva ubicación').evaluate((element) => element === document.activeElement));
    const layout = await page.evaluate(() => {
      const main = document.querySelector('main');
      main.scrollTop = main.scrollHeight;
      const pager = document.querySelector('[aria-label="Paginación de ubicaciones"]').getBoundingClientRect();
      const nav = document.querySelector('cx-bottom-navigation nav');
      return {
        width: document.documentElement.scrollWidth,
        buttons: document.querySelectorAll('cx-bottom-navigation button').length,
        active: document.querySelector('cx-bottom-navigation [aria-current="page"]')?.textContent,
        contentBottom: main.getBoundingClientRect().bottom,
        pagerBottom: pager.bottom,
        navTop: nav.getBoundingClientRect().top,
      };
    });
    assert.equal(layout.width, width, JSON.stringify(layout));
    assert.equal(layout.buttons, 7, JSON.stringify(layout));
    assert.match(layout.active ?? '', /Configuración/);
    assert.ok(layout.pagerBottom <= layout.contentBottom && layout.contentBottom < layout.navTop, JSON.stringify(layout));
  }
}

async function main() {
  await db.connect();
  let browser;
  try {
    const { rows: [tenant] } = await db.query(
      'INSERT INTO tenants (slug, name, status) VALUES ($1, $2, $3) RETURNING id',
      [`crx019-${randomUUID()}`, 'Ubicaciones de verificación', 'ACTIVE'],
    );
    tenantId = tenant.id;
    const owner = await createUser('OWNER');
    const member = await createUser('MEMBER');
    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await login(page, owner);
    await openSetting(page, 'Ubicaciones de personalización');
    await page.waitForURL(`**${path}`);
    await page.getByText('Aún no hay ubicaciones').waitFor();

    await button(page, 'Nueva ubicación').click();
    const create = dialog(page, 'Nueva ubicación');
    const name = create.getByLabel('Nombre *', { exact: true });
    const code = create.getByLabel('Código *', { exact: true });
    await button(create, 'Guardar ubicación').click();
    assert.equal(await code.getAttribute('aria-invalid'), 'true');
    assert.equal(await name.getAttribute('aria-invalid'), 'true');
    await name.fill(' Frente   completo ');
    await code.fill(' frente ');
    let posts = 0;
    page.on('request', (req) => { if (req.url().endsWith('/customization-locations') && req.method() === 'POST') posts++; });
    await create.locator('form').evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
    await create.waitFor({ state: 'hidden' });
    await row(page, 'Frente completo').getByText('FRENTE', { exact: true }).waitFor();
    assert.equal(posts, 1);
    assert.deepEqual(await stats(page), ['1', '1', '0']);
    await page.getByText('Ubicación guardada.').waitFor();

    await button(page, 'Nueva ubicación').click();
    await name.fill('Otra zona');
    await code.fill('frente');
    await button(create, 'Guardar ubicación').click();
    await create.locator('#location-code-error').getByText(/con ese código/).waitFor();
    await name.fill('FRENTE COMPLETO');
    await code.fill('OTRA');
    await button(create, 'Guardar ubicación').click();
    await create.locator('#location-name-error').getByText(/con ese nombre/).waitFor();
    await button(create, 'Cancelar').click();

    await action(page, 'Frente completo', 'Editar');
    const edit = dialog(page, 'Editar ubicación');
    const description = edit.getByLabel('Descripción', { exact: true });
    const search = page.getByRole('searchbox', { name: 'Buscar ubicación' });
    await description.fill('Zona central de la prenda');
    await page.route(`${endpoint}/*`, (route) => route.fulfill({ status: 500, body: '{}' }), { times: 1 });
    await button(edit, 'Guardar cambios').click();
    await edit.getByText('No fue posible guardar la ubicación.').waitFor();
    assert.equal(await description.inputValue(), 'Zona central de la prenda');
    await edit.getByRole('combobox', { name: 'Estado' }).selectOption('false');
    await button(edit, 'Guardar cambios').click();
    const deactivate = dialog(page, 'Desactivar Frente completo');
    await deactivate.getByText(/conservará sus referencias históricas/).waitFor();
    await button(deactivate, 'Volver a editar').click();
    assert.equal(await description.inputValue(), 'Zona central de la prenda');
    await button(edit, 'Guardar cambios').click();
    await button(deactivate, 'Desactivar').click();
    await row(page, 'Frente completo').getByText('Inactivo', { exact: true }).waitFor();
    assert.deepEqual(await stats(page), ['1', '0', '1']);
    const filter = page.getByRole('combobox', { name: 'Filtrar por estado' });
    await filter.selectOption('inactive');
    await search.fill('frente');
    const pager = page.getByRole('navigation', { name: 'Paginación de ubicaciones' });
    await pager.getByText('1 de 1 ubicación').waitFor();
    await page.waitForFunction(() => document.querySelector('[aria-busy="false"]') !== null);
    await action(page, 'Frente completo', 'Activar');
    await button(dialog(page, 'Activar Frente completo'), 'Activar').click();
    await page.getByText('No hay ubicaciones que coincidan').waitFor();
    assert.equal(await filter.inputValue(), 'inactive');
    assert.equal(await search.inputValue(), 'frente');
    assert.deepEqual(await stats(page), ['1', '1', '0']);

    await db.query(`
      INSERT INTO customization_locations ("tenantId", name, code, "isActive")
      SELECT $1, 'Lateral ' || lpad(n::text, 2, '0'), 'LAT-' || lpad(n::text, 2, '0'), n % 2 = 0
      FROM generate_series(1, 23) AS fixture(n)
    `, [tenantId]);
    await page.route(`${endpoint}?*`, (route) => route.fulfill({ status: 500, body: '{}' }), { times: 1 });
    await button(page, 'Limpiar filtros').click();
    await page.getByText('No se pudo mostrar el catálogo').waitFor();
    await button(page, 'Volver a intentar').click();
    await pager.getByText('1–10 de 24 ubicaciones').waitFor();
    const next = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith('/customization-locations') && url.searchParams.get('page') === '2' && response.ok();
    });
    await button(pager, 'Página siguiente').click();
    assert.equal((await (await next).json()).items.length, 10);
    await pager.getByText('11–20 de 24 ubicaciones').waitFor();
    await pager.getByRole('combobox', { name: 'Por página' }).selectOption('50');
    await pager.getByText('1–24 de 24 ubicaciones').waitFor();
    assert.deepEqual(await stats(page), ['24', '12', '12']);
    await verifyResponsive(page);

    const memberPage = await browser.newPage();
    await login(memberPage, member);
    await memberPage.goto(`${app}${path}`);
    await row(memberPage, 'Frente completo').waitFor();
    assert.equal(await button(memberPage, 'Nueva ubicación').count(), 0);
    assert.equal(await memberPage.getByRole('columnheader', { name: 'Acciones' }).count(), 0);
    assert.deepEqual(errors, []);
    console.log('CRX-019 Chromium: CRUD, validación, errores, indicadores, permisos, teclado y tres resoluciones.');
  } finally {
    await browser?.close();
    try {
      if (tenantId) await db.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
      if (users.length) {
        await db.query('DELETE FROM refresh_tokens WHERE "userId" = ANY($1)', [users]);
        await db.query('DELETE FROM users WHERE id = ANY($1)', [users]);
      }
    } finally {
      await db.end();
    }
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
