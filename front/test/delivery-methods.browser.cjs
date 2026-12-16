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
const path = '/configuracion/catalogos/modalidades-de-entrega';
const endpoint = '**/api/tenants/active/catalogs/delivery-methods';
const password = randomUUID();
const users = [];
let tenantId;

async function createUser(role) {
  const email = `${randomUUID()}@crx023.test`;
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
const stats = (page) => page.getByRole('region', { name: 'Resumen del catálogo de modalidades' }).locator('strong').allTextContents();

async function action(page, item, name) {
  await button(row(page, item), `Acciones de ${item}`).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

async function verifyResponsive(page) {
  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    const trigger = button(row(page, 'Entrega local'), 'Acciones de Entrega local');
    await trigger.scrollIntoViewIfNeeded();
    await trigger.focus();
    await trigger.press('ArrowDown');
    const menu = page.getByRole('menu', { name: 'Acciones de Entrega local' });
    await menu.waitFor();
    assert.ok(await menu.evaluate((element) => element.matches(':popover-open')));
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate((element) => element === document.activeElement));

    await button(page, 'Nueva modalidad').click();
    const drawer = dialog(page, 'Nueva modalidad');
    await page.waitForFunction(() => document.activeElement?.getAttribute('formControlName') === 'code');
    assert.equal((await drawer.boundingBox()).width, Math.min(460, width));
    const current = async () => drawer.evaluate((panel) => {
      const footer = panel.querySelector('footer').getBoundingClientRect();
      const header = panel.querySelector('header').getBoundingClientRect();
      return { footerBottom: footer.bottom, footerTop: footer.top, headerTop: header.top };
    });
    const before = await current();
    assert.equal(before.footerBottom, height);
    assert.equal(before.headerTop, 0);
    await drawer.locator('textarea').evaluate((element) => { element.style.height = '650px'; });
    assert.ok(await drawer.locator('.body').evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return element.scrollTop > 0;
    }));
    assert.deepEqual(await current(), before);
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert.ok(await button(page, 'Nueva modalidad').evaluate((element) => element === document.activeElement));

    const layout = await page.evaluate(() => {
      const main = document.querySelector('main');
      main.scrollTop = main.scrollHeight;
      const pager = document.querySelector('[aria-label="Paginación de modalidades"]').getBoundingClientRect();
      const nav = document.querySelector('cx-bottom-navigation nav');
      const indicators = [...document.querySelectorAll('.stats article')].map((element) => {
        const { width, height } = element.getBoundingClientRect();
        return [Math.round(width), Math.round(height)];
      });
      return {
        width: document.documentElement.scrollWidth,
        buttons: document.querySelectorAll('cx-bottom-navigation button').length,
        pagerBottom: pager.bottom,
        navTop: nav.getBoundingClientRect().top,
        indicators,
      };
    });
    assert.equal(layout.width, width);
    assert.equal(layout.buttons, 7);
    assert.ok(layout.pagerBottom < layout.navTop);
    assert.equal(new Set(layout.indicators.map(([, height]) => height)).size, 1);
    assert.ok(Math.max(...layout.indicators.map(([width]) => width)) - Math.min(...layout.indicators.map(([width]) => width)) <= 1);
  }
}

async function main() {
  await db.connect();
  let browser;
  try {
    const { rows: [tenant] } = await db.query(
      'INSERT INTO tenants (slug, name, status) VALUES ($1, $2, $3) RETURNING id',
      [`crx023-${randomUUID()}`, 'Modalidades de verificación', 'ACTIVE'],
    );
    tenantId = tenant.id;
    const owner = await createUser('OWNER');
    const member = await createUser('MEMBER');
    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await login(page, owner);
    await openSetting(page, 'Modalidades de entrega');
    await page.waitForURL(`**${path}`);
    await page.getByText('Aún no hay modalidades').waitFor();

    await button(page, 'Nueva modalidad').click();
    const create = dialog(page, 'Nueva modalidad');
    const name = create.getByLabel('Nombre *', { exact: true });
    const code = create.getByLabel('Código *', { exact: true });
    await button(create, 'Guardar').click();
    await create.getByText('Completa este campo.').first().waitFor();
    assert.equal(await code.getAttribute('aria-invalid'), 'true');
    assert.equal(await name.getAttribute('aria-invalid'), 'true');
    await name.fill(' Entrega   local ');
    await code.fill(' local ');
    await create.getByRole('switch', { name: 'Requiere dirección' }).check();
    await create.getByRole('switch', { name: 'Permite costo adicional' }).check();
    let posts = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/delivery-methods') && request.method() === 'POST') posts++;
    });
    await create.locator('form').evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
    await create.waitFor({ state: 'hidden' });
    const local = row(page, 'Entrega local');
    await local.getByText('LOCAL', { exact: true }).waitFor();
    assert.equal(posts, 1);
    assert.deepEqual(await stats(page), ['1', '1', '0']);
    assert.deepEqual(await local.locator('.requirements cx-badge').allTextContents(), ['Dirección', 'Costo adicional']);

    await button(page, 'Nueva modalidad').click();
    await name.fill('Retiro personal');
    await code.fill('local');
    await button(create, 'Guardar').click();
    await create.locator('#delivery-code-error').getByText(/con ese código/).waitFor();
    await code.fill('RETIRO');
    await button(create, 'Guardar').click();
    await row(page, 'Retiro personal').locator('.requirements').getByText('—', { exact: true }).waitFor();

    await action(page, 'Entrega local', 'Editar');
    const edit = dialog(page, 'Editar modalidad');
    const address = edit.getByRole('switch', { name: 'Requiere dirección' });
    const tracking = edit.getByRole('switch', { name: 'Requiere seguimiento' });
    assert.ok(await address.isChecked());
    assert.equal(await tracking.isChecked(), false);
    await address.uncheck();
    await tracking.check();
    await edit.getByRole('switch', { name: 'Requiere fecha' }).check();
    await edit.getByRole('combobox', { name: 'Estado' }).selectOption('false');
    await button(edit, 'Guardar cambios').click();
    const deactivate = dialog(page, 'Desactivar Entrega local');
    await deactivate.getByText(/conservará sus referencias históricas/).waitFor();
    await button(deactivate, 'Volver a editar').click();
    assert.ok(await tracking.isChecked());
    await button(edit, 'Guardar cambios').click();
    await button(deactivate, 'Desactivar').click();
    await local.getByText('Inactiva', { exact: true }).waitFor();
    assert.deepEqual(await local.locator('.requirements cx-badge').allTextContents(), ['Fecha', 'Costo adicional', 'Seguimiento']);

    const search = page.getByRole('searchbox', { name: 'Buscar modalidad' });
    const filter = page.getByRole('combobox', { name: 'Filtrar por estado' });
    const pager = page.getByRole('navigation', { name: 'Paginación de modalidades' });
    await filter.selectOption('inactive');
    await search.fill('local');
    await pager.getByText('1 de 1 modalidad').waitFor();
    await action(page, 'Entrega local', 'Activar');
    await button(dialog(page, 'Activar Entrega local'), 'Activar').click();
    await page.getByText('No hay modalidades que coincidan').waitFor();
    assert.equal(await search.inputValue(), 'local');
    assert.equal(await filter.inputValue(), 'inactive');
    assert.deepEqual(await stats(page), ['2', '2', '0']);

    await db.query(`
      INSERT INTO delivery_methods ("tenantId", name, code, "isActive")
      SELECT $1, 'Evento ' || lpad(n::text, 2, '0'), 'EVT-' || lpad(n::text, 2, '0'), n % 2 = 0
      FROM generate_series(1, 23) AS fixture(n)
    `, [tenantId]);
    await page.route(`${endpoint}?*`, (route) => route.fulfill({ status: 500, body: '{}' }), { times: 1 });
    await button(page, 'Limpiar filtros').click();
    await page.getByText('No se pudo mostrar el catálogo').waitFor();
    await button(page, 'Volver a intentar').click();
    await pager.getByText('1–10 de 25 modalidades').waitFor();
    const next = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith('/delivery-methods') && url.searchParams.get('page') === '2' && response.ok();
    });
    await button(pager, 'Página siguiente').click();
    assert.equal((await (await next).json()).items.length, 10);
    await pager.getByText('11–20 de 25 modalidades').waitFor();
    await pager.getByRole('combobox', { name: 'Por página' }).selectOption('50');
    await pager.getByText('1–25 de 25 modalidades').waitFor();
    assert.deepEqual(await stats(page), ['25', '13', '12']);
    await verifyResponsive(page);

    const readOnly = await browser.newPage();
    await login(readOnly, member);
    await readOnly.goto(`${app}${path}`);
    await row(readOnly, 'Entrega local').getByText('Activa', { exact: true }).waitFor();
    assert.equal(await button(readOnly, 'Nueva modalidad').count(), 0);
    assert.equal(await button(readOnly, 'Acciones de Entrega local').count(), 0);
    assert.deepEqual(errors, []);
    console.log('CRX-023: CRUD, requisitos, filtros, permisos y adaptación verificados en Chromium.');
  } finally {
    await browser?.close();
    try {
      if (tenantId) await db.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
      if (users.length) await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [users]);
    } finally {
      await db.end();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

