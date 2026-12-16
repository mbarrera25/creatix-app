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
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? '5433'),
  database: process.env.DB_DATABASE ?? 'creatix',
  user: process.env.DB_USERNAME ?? 'creatix',
  password: process.env.DB_PASSWORD,
});
const app = process.env.CREATIX_APP_URL ?? 'http://localhost:4200';
const attributes = '/configuracion/catalogos/productos/atributos';
const route = `${attributes}/valores`;
const evidence = process.env.CREATIX_UI_EVIDENCE;
const password = randomUUID();
const userIds = [];
let tenantId;

async function createUser(role) {
  const email = `${role.toLowerCase()}-${randomUUID().slice(0, 8)}@crx014.test`;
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

function tableMenu(page, name) {
  return page.getByRole('table', { name: 'Valores de atributos' }).getByRole('button', { name: `Acciones de ${name}`, exact: true });
}

async function verifyResponsive(page) {
  for (const [width, height, device] of [[1440, 1000, 'desktop'], [768, 1024, 'tablet'], [390, 844, 'mobile']]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    const table = page.getByRole('table', { name: 'Valores de atributos' });
    await table.getByRole('rowheader', { name: 'Opción 01', exact: true }).waitFor();
    await page.getByRole('navigation', { name: 'Paginación de atributos' }).getByText('11–12 de 12 atributos').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => {
      const sidebar = document.querySelector('.layout > aside').getBoundingClientRect();
      const panel = document.querySelector('.value-panel').getBoundingClientRect();
      return {
        width: document.documentElement.scrollWidth,
        columns: sidebar.right < panel.left,
        navButtons: document.querySelectorAll('cx-bottom-navigation button').length,
        active: document.querySelector('cx-bottom-navigation [aria-current="page"]')?.textContent,
        bottomPadding: parseFloat(getComputedStyle(document.querySelector('main')).paddingBottom),
      };
    });
    assert.equal(layout.width, width);
    assert.equal(layout.columns, width > 850);
    assert.equal(layout.navButtons, 7);
    assert.match(layout.active, /Configuración/);
    assert.ok(layout.bottomPadding >= 100);
    if (evidence) await page.screenshot({ path: resolve(evidence, `values-${device}.png`), fullPage: true });

    const trigger = tableMenu(page, 'Opción 01');
    await trigger.scrollIntoViewIfNeeded();
    await trigger.focus();
    const bounds = await table.boundingBox();
    await trigger.press('ArrowDown');
    const menu = page.getByRole('menu');
    await menu.waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Editar');
    assert.deepEqual(await table.boundingBox(), bounds);
    assert.ok(await menu.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return element.matches(':popover-open') && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
    }));
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate((element) => document.activeElement === element));
    const pagerFits = await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const pager = document.querySelector('[aria-label="Paginación de valores"]').getBoundingClientRect();
      const nav = document.querySelector('cx-bottom-navigation nav').getBoundingClientRect();
      return pager.bottom < nav.top;
    });
    assert.ok(pagerFits);
  }
}

async function main() {
  if (evidence) await mkdir(evidence, { recursive: true });
  await db.connect();
  let browser;
  try {
    const { rows: [tenant] } = await db.query('INSERT INTO tenants (slug, name, status) VALUES ($1, $2, $3) RETURNING id',
      [`crx014-browser-${randomUUID()}`, 'Catálogo de verificación', 'ACTIVE']);
    tenantId = tenant.id;
    const owner = await createUser('OWNER');
    const member = await createUser('MEMBER');
    const { rows: [attribute] } = await db.query(`
      INSERT INTO product_attributes ("tenantId", name, code, type, "generatesVariants")
      VALUES ($1, 'Talla de prueba', 'TALLA', 'SELECT', true) RETURNING id
    `, [tenantId]);
    const { rows: [inactiveAttribute] } = await db.query(`
      INSERT INTO product_attributes ("tenantId", name, code, type, "isActive")
      VALUES ($1, 'Atributo inactivo', 'INACTIVO', 'SELECT', false) RETURNING id
    `, [tenantId]);
    await db.query(`
      INSERT INTO product_attributes ("tenantId", name, code, type)
      SELECT $1, 'Forma ' || lpad(item::text, 2, '0'), 'FORMA-' || item, 'SELECT' FROM generate_series(1, 10) AS item
    `, [tenantId]);
    await db.query(`
      INSERT INTO product_attribute_values ("tenantId", "attributeId", name, code, "displayOrder")
      SELECT $1, $2, 'Opción ' || lpad(item::text, 2, '0'), 'OP-' || item, item FROM generate_series(1, 11) AS item
    `, [tenantId, attribute.id]);

    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await login(page, owner);
    await openSetting(page, 'Atributos y valores');
    await page.waitForURL(`**${attributes}`);
    await page.getByRole('searchbox', { name: 'Buscar atributo' }).fill('talla');
    await page.getByRole('button', { name: 'Acciones de Talla de prueba' }).click();
    const valuesRequest = `**/product-attributes/${attribute.id}/values?*`;
    let releaseValues;
    const release = new Promise((resolveRequest) => { releaseValues = resolveRequest; });
    await page.route(valuesRequest, async (intercepted) => {
      await release;
      await intercepted.continue();
    }, { times: 1 });
    await page.getByRole('menuitem', { name: 'Administrar valores' }).click();
    const deepLink = `${app}${route}?attributeId=${attribute.id}`;
    await page.waitForURL(deepLink);
    try {
      await page.getByText('Cargando valores', { exact: true }).waitFor();
    } finally {
      releaseValues();
    }
    const attributePager = page.getByRole('navigation', { name: 'Paginación de atributos' });
    const valuePager = page.getByRole('navigation', { name: 'Paginación de valores' });
    await attributePager.getByText('11–12 de 12 atributos').waitFor();
    await page.getByRole('button', { name: /Talla de prueba 11 valores/, pressed: true }).waitFor();
    await valuePager.getByText('1–10 de 11 valores').waitFor();
    await attributePager.getByRole('button', { name: 'Página anterior' }).click();
    await attributePager.getByText('1–10 de 12 atributos').waitFor();
    await page.getByRole('heading', { name: 'Talla de prueba' }).waitFor();
    await valuePager.getByRole('button', { name: 'Página siguiente' }).click();
    await valuePager.getByText('11–11 de 11 valores').waitFor();
    await page.getByRole('button', { name: 'Subir Opción 11' }).click();
    await page.getByRole('rowheader', { name: 'Opción 10', exact: true }).waitFor();
    await valuePager.getByRole('button', { name: 'Página anterior' }).click();
    await page.getByRole('rowheader', { name: 'Opción 11', exact: true }).waitFor();
    await page.getByRole('searchbox', { name: 'Buscar valor' }).fill('OP-11');
    await valuePager.getByText('1 de 1 valor', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Bajar Opción 11' }).click();
    await page.getByRole('status').filter({ hasText: 'Orden actualizado' }).waitFor();
    await page.getByRole('searchbox', { name: 'Buscar valor' }).clear();
    await valuePager.getByText('1–10 de 11 valores').waitFor();

    await page.getByRole('button', { name: 'Nuevo valor' }).click();
    const dialog = page.getByRole('dialog');
    const save = dialog.getByRole('button', { name: 'Guardar valor' });
    assert.equal(await dialog.getByLabel('Atributo asociado').inputValue(), 'Talla de prueba · TALLA');
    assert.equal(await dialog.getByLabel('Atributo asociado').getAttribute('readonly'), '');
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-drawer-focus'));
    if (evidence) await page.screenshot({ path: resolve(evidence, 'values-drawer.png') });
    await save.click();
    await dialog.getByRole('alert').getByText(/Completa el nombre/).waitFor();
    await dialog.getByLabel('Nombre').fill(' Extra   grande ');
    await dialog.getByLabel('Código').fill('op-1');
    await dialog.getByLabel('Orden de visualización').fill('1');
    await save.click();
    await dialog.getByRole('alert').getByText(/Ya existe un valor con ese código/).waitFor();
    await dialog.getByLabel('Código').fill(' xl ');
    await save.click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('rowheader', { name: 'Extra grande', exact: true }).waitFor();
    await tableMenu(page, 'Extra grande').click();
    await page.getByRole('menuitem', { name: 'Editar' }).click();
    await dialog.getByLabel('Descripción').fill('Talla adicional');
    await save.click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByText('Talla adicional', { exact: true }).waitFor();
    await tableMenu(page, 'Extra grande').click();
    await page.getByRole('menuitem', { name: 'Desactivar' }).click();
    await dialog.getByRole('button', { name: 'Desactivar' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('combobox', { name: 'Filtrar valores por estado' }).selectOption('inactive');
    await valuePager.getByText('1 de 1 valor', { exact: true }).waitFor();
    await tableMenu(page, 'Extra grande').click();
    await page.getByRole('menuitem', { name: 'Activar', exact: true }).click();
    await dialog.getByRole('button', { name: 'Activar', exact: true }).click();
    await page.getByText('Sin valores coincidentes').waitFor();
    await page.getByRole('combobox', { name: 'Filtrar valores por estado' }).selectOption('');

    let errorOnce = true;
    await page.route(valuesRequest, async (intercepted) => {
      if (!errorOnce) return intercepted.continue();
      errorOnce = false;
      await intercepted.fulfill({ status: 500, body: '{}' });
    });
    await page.getByRole('searchbox', { name: 'Buscar valor' }).fill('Opción');
    await page.getByText('No se pudieron cargar los valores').waitFor();
    await page.getByRole('button', { name: 'Reintentar valores' }).click();
    await valuePager.getByText('1–10 de 11 valores').waitFor();
    await page.unroute(valuesRequest);

    await page.getByRole('searchbox', { name: 'Buscar atributo' }).fill('INACTIVO');
    await attributePager.getByText('1 de 1 atributo', { exact: true }).waitFor();
    await page.getByRole('button', { name: /Atributo inactivo 0 valores/ }).click();
    await page.getByText('Aún no hay valores').waitFor();
    assert.ok(await page.getByRole('button', { name: 'Nuevo valor' }).isDisabled());
    await page.getByText('Activa el atributo para administrar sus valores.').waitFor();
    await page.goto(deepLink);
    await verifyResponsive(page);

    const memberPage = await browser.newPage();
    await login(memberPage, member);
    await memberPage.goto(`${app}${attributes}`);
    await memberPage.getByRole('searchbox', { name: 'Buscar atributo' }).fill('talla');
    await memberPage.getByRole('button', { name: 'Acciones de Talla de prueba' }).click();
    await memberPage.getByRole('menuitem', { name: 'Administrar valores' }).click();
    await memberPage.waitForURL(deepLink);
    await memberPage.getByRole('table', { name: 'Valores de atributos' }).waitFor();
    assert.equal(await memberPage.getByRole('button', { name: 'Nuevo valor' }).count(), 0);
    assert.equal(await memberPage.getByRole('columnheader', { name: 'Acciones' }).count(), 0);
    assert.deepEqual(errors, []);
    console.log('CRX-014 Chromium: navegación, dos paginadores, orden, formularios, estados, permisos y tres resoluciones.');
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
