const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdir } = require('node:fs/promises');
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
const route = '/configuracion/catalogos/produccion/unidades-de-medida';
const title = 'Unidades de medida';
const evidence = process.env.CREATIX_UI_EVIDENCE;
const password = randomUUID();
const userIds = [];
let tenantId;

async function createUser(role) {
  const email = `${role.toLowerCase()}-${randomUUID().slice(0, 8)}@crx017.test`;
  const { rows: [user] } = await db.query(
    'INSERT INTO users (email, "passwordHash", "firstName") VALUES ($1, $2, $3) RETURNING id',
    [email, await hash(password, 10), role === 'OWNER' ? 'Mariana' : 'Miembro'],
  );
  userIds.push(user.id);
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


function row(page, name) {
  return page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
}

function actions(page, name) {
  return row(page, name).getByRole('button', { name: 'Acciones de ' + name, exact: true });
}

async function menuAction(page, name, action) {
  await actions(page, name).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

async function screenshot(page, filename) {
  if (evidence) await page.screenshot({ path: resolve(evidence, filename + '.png'), fullPage: true });
}

async function verifyResponsive(page) {
  for (const [width, height, device] of [[1440, 1000, 'desktop'], [768, 1024, 'tablet'], [390, 844, 'mobile']]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await row(page, 'Caja de 24').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      navButtons: document.querySelectorAll('cx-bottom-navigation button').length,
      bottom: document.querySelector('main').getBoundingClientRect().bottom,
      nav: document.querySelector('cx-bottom-navigation nav').getBoundingClientRect().top,
    }));
    assert.equal(layout.width, width);
    assert.equal(layout.navButtons, 7);
    assert.ok(layout.bottom < layout.nav);
    await screenshot(page, 'units-' + device);

    const table = page.getByRole('table', { name: title });
    const trigger = actions(page, 'Caja de 24');
    await trigger.scrollIntoViewIfNeeded();
    await trigger.focus();
    const tableBefore = await table.boundingBox();
    const anchor = await trigger.boundingBox();
    await trigger.press('ArrowDown');
    const menu = page.getByRole('menu', { name: 'Acciones de Caja de 24' });
    await menu.waitFor();
    const panel = await menu.boundingBox();
    assert.deepEqual(await table.boundingBox(), tableBefore);
    assert.ok(Math.abs(anchor.x + anchor.width - panel.x - panel.width) <= 12);
    assert.ok(panel.x >= 0 && panel.x + panel.width <= width);
    if (device === 'desktop') await screenshot(page, 'units-menu');
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate((element) => document.activeElement === element));

    const create = page.getByRole('button', { name: 'Nueva unidad' });
    await create.click();
    const drawer = page.getByRole('dialog', { name: 'Nueva unidad' });
    await drawer.getByText('Unidad base de referencia').waitFor();
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-drawer-focus'));
    const drawerBounds = await drawer.boundingBox();
    assert.ok(drawerBounds.x >= 0 && drawerBounds.width <= width && drawerBounds.height <= height);
    if (device === 'mobile') await screenshot(page, 'units-drawer-mobile');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert.ok(await create.evaluate((element) => document.activeElement === element));
    if (device === 'mobile') {
      assert.ok(await page.evaluate(() => {
        const main = document.querySelector('main');
        main.scrollTop = main.scrollHeight;
        const pager = document.querySelector('[aria-label="Paginación de unidades"]').getBoundingClientRect();
        return pager.top >= main.getBoundingClientRect().top && pager.bottom <
          document.querySelector('cx-bottom-navigation nav').getBoundingClientRect().top;
      }));
      await screenshot(page, 'units-mobile-pagination');
    }
  }
}

async function main() {
  if (evidence) await mkdir(evidence, { recursive: true });
  await db.connect();
  let browser;
  try {
    const { rows: [tenant] } = await db.query(
      'INSERT INTO tenants (slug, name, status) VALUES ($1, $2, $3) RETURNING id',
      ['crx017-browser-' + randomUUID(), 'Catálogo de verificación', 'ACTIVE'],
    );
    tenantId = tenant.id;
    const owner = await createUser('OWNER');
    const member = await createUser('MEMBER');
    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await login(page, owner);
    await openSetting(page, 'Unidades de medida');
    await page.waitForURL('**' + route);
    await row(page, 'Docena').getByText('Solo lectura').waitFor();
    assert.equal(await actions(page, 'Docena').count(), 0);

    await page.getByRole('button', { name: 'Nueva unidad' }).click();
    const drawer = page.getByRole('dialog', { name: 'Nueva unidad' });
    await drawer.getByRole('button', { name: 'Guardar unidad' }).click();
    await drawer.getByRole('alert').getByText(/Completa el nombre/).waitFor();
    await drawer.getByLabel('Nombre de la unidad *', { exact: true }).fill('Caja de 24');
    await drawer.getByLabel('Código *', { exact: true }).fill('cx24');
    await drawer.getByLabel('Símbolo *', { exact: true }).fill('caja');
    const factor = drawer.getByLabel('Factor de conversión *', { exact: true });
    const magnitude = drawer.getByRole('combobox', { name: 'Magnitud *', exact: true });
    await magnitude.selectOption('AREA');
    await factor.fill('0,0001');
    await drawer.getByText('Metro cuadrado (m²)', { exact: true }).waitFor();
    await drawer.getByText('1 caja = 0,0001 m²', { exact: true }).waitFor();
    await magnitude.selectOption('QUANTITY');
    await factor.fill('24');
    await drawer.getByText('1 caja = 24 ud', { exact: true }).waitFor();
    await screenshot(page, 'units-preview');
    let posts = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/units-of-measure')) posts++;
    });
    await drawer.locator('form').evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
    await drawer.waitFor({ state: 'hidden' });
    await row(page, 'Caja de 24').getByText('CX24').waitFor();
    assert.equal(posts, 1);

    await menuAction(page, 'Caja de 24', 'Editar');
    const edit = page.getByRole('dialog', { name: 'Editar unidad' });
    await edit.getByLabel('Descripción', { exact: true }).fill('Presentación fija');
    await edit.getByRole('button', { name: 'Guardar unidad' }).click();
    await edit.waitFor({ state: 'hidden' });
    await menuAction(page, 'Caja de 24', 'Desactivar');
    const deactivate = page.getByRole('dialog', { name: 'Desactivar Caja de 24' });
    await deactivate.getByRole('button', { name: 'Cancelar' }).click();
    await row(page, 'Caja de 24').getByText('Activo', { exact: true }).waitFor();
    await menuAction(page, 'Caja de 24', 'Desactivar');
    await deactivate.getByRole('button', { name: 'Desactivar', exact: true }).click();
    await page.getByRole('combobox', { name: 'Filtrar por estado' }).selectOption('inactive');
    await row(page, 'Caja de 24').getByText('Inactivo', { exact: true }).waitFor();
    await menuAction(page, 'Caja de 24', 'Activar');
    await page.getByRole('dialog', { name: 'Activar Caja de 24' }).getByRole('button', { name: 'Activar', exact: true }).click();
    await page.getByText('No hay unidades que coincidan').waitFor();

    await page.getByRole('combobox', { name: 'Filtrar por estado' }).selectOption('');
    await page.getByRole('combobox', { name: 'Filtrar por origen' }).selectOption('STANDARD');
    await row(page, 'Docena').waitFor();
    await row(page, 'Caja de 24').waitFor({ state: 'hidden' });
    const pager = page.getByRole('navigation', { name: 'Paginación de unidades' });
    const request = page.waitForResponse((response) => response.url().includes('page=2') && response.ok());
    await pager.getByRole('button', { name: 'Página siguiente' }).click();
    assert.equal((await (await request).json()).items.length, 4);
    await pager.getByText('11–14 de 14 unidades').waitFor();
    await page.getByRole('combobox', { name: 'Filtrar por magnitud' }).selectOption('VOLUME');
    await page.getByRole('searchbox', { name: 'Buscar unidad' }).fill('mL');
    await row(page, 'Mililitro').getByText('mL', { exact: true }).waitFor();
    await pager.getByText('1 de 1 unidad').waitFor();
    assert.deepEqual(await page.getByRole('region', { name: 'Resumen del catálogo de unidades' }).locator('strong').allTextContents(), ['15', '15', '0']);

    await verifyResponsive(page);
    const memberPage = await browser.newPage();
    await login(memberPage, member);
    await memberPage.goto(app + route);
    await row(memberPage, 'Caja de 24').waitFor();
    assert.equal(await memberPage.getByRole('button', { name: 'Nueva unidad' }).count(), 0);
    assert.equal(await actions(memberPage, 'Caja de 24').count(), 0);
    assert.deepEqual(errors, []);
    console.log('CRX-017 Chromium: catálogo, equivalencia, estados, permisos, paginación y tres resoluciones.');
  } finally {
    await browser?.close();
    try {
      if (tenantId) await db.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
      if (userIds.length) {
        await db.query('DELETE FROM refresh_tokens WHERE "userId" = ANY($1)', [userIds]);
        await db.query('DELETE FROM users WHERE id = ANY($1)', [userIds]);
      }
    } finally {
      await db.end();
    }
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
