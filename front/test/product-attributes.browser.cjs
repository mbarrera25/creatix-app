const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { mkdir } = require('node:fs/promises');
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
const route = '/configuracion/catalogos/productos/atributos';
const evidence = process.env.CREATIX_UI_EVIDENCE;
const suffix = randomUUID();
const password = randomUUID();
const users = [];
let tenantId;

async function createUser(role) {
  const email = `${role.toLowerCase()}-${suffix.slice(0, 8)}@crx013.test`;
  const { rows: [user] } = await db.query(
    'INSERT INTO users (email, "passwordHash", "firstName") VALUES ($1, $2, $3) RETURNING id',
    [email, await hash(password, 10), role === 'OWNER' ? 'Mariana' : 'Miembro'],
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

async function changeStatus(page, name, action) {
  await page.getByRole('button', { name: `Acciones de ${name}` }).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
  const dialog = page.getByRole('dialog');
  assert.ok(await dialog.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return Math.abs(bounds.left + bounds.width / 2 - innerWidth / 2) < 2;
  }));
  await dialog.getByRole('button', { name: action, exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}

async function verifyResponsive(page) {
  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await page.getByRole('table').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      navButtons: document.querySelectorAll('cx-bottom-navigation button').length,
      active: document.querySelector('cx-bottom-navigation [aria-current="page"]')?.textContent,
      bottomPadding: parseFloat(getComputedStyle(document.querySelector('main')).paddingBottom),
      filterRows: Array.from(document.querySelectorAll('cx-table-toolbar select'), (select) => select.getBoundingClientRect().top),
    }));
    assert.equal(layout.width, width);
    assert.equal(layout.navButtons, 7);
    assert.match(layout.active, /Configuración/);
    assert.ok(layout.bottomPadding >= 100);
    if (width < 600) assert.equal(new Set(layout.filterRows).size, 2);
    assert.deepEqual(await page.locator('.stats cx-stat-card small').allTextContents(),
      ['Total de atributos', 'Permiten generar variantes', 'Atributos activos']);
    if (evidence) await page.screenshot({ path: resolve(evidence, `attributes-${width}.png`) });
    const trigger = page.getByRole('button', { name: 'Acciones de Capacidad' });
    await trigger.scrollIntoViewIfNeeded();
    const dimensions = await page.getByRole('table').boundingBox();
    await trigger.focus();
    await trigger.press('ArrowDown');
    const menu = page.getByRole('menu');
    await menu.waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Ver detalle');
    assert.deepEqual(await page.getByRole('table').boundingBox(), dimensions);
    assert.ok(await menu.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return element.matches(':popover-open') && rect.left >= 0 && rect.right <= innerWidth &&
        rect.top >= 0 && rect.bottom <= innerHeight &&
        element.contains(document.elementFromPoint(rect.left + 5, rect.top + 5));
    }));
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate((element) => element === document.activeElement));
  }
}

async function main() {
  if (evidence) await mkdir(evidence, { recursive: true });
  await db.connect();
  let browser;
  try {
    const { rows: [tenant] } = await db.query(
      'INSERT INTO tenants (slug, name, status) VALUES ($1, $2, $3) RETURNING id',
      [`crx013-browser-${suffix}`, 'Catálogo de verificación', 'ACTIVE'],
    );
    tenantId = tenant.id;
    const owner = await createUser('OWNER');
    const member = await createUser('MEMBER');
    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await login(page, owner);
    await openSetting(page, 'Atributos y valores');
    await page.waitForURL(`**${route}`);
    await page.getByText('Aún no hay atributos').waitFor();
    await page.getByRole('button', { name: 'Nuevo atributo' }).click();
    const dialog = page.getByRole('dialog');
    const type = dialog.getByRole('combobox', { name: 'Tipo de dato', exact: true });
    await type.waitFor();
    assert.equal(await type.locator('option').count(), 7);
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-drawer-focus'));
    await dialog.getByLabel('Nombre del atributo').fill('  Capacidad ');
    await dialog.getByLabel('Código').fill('cap');
    await dialog.getByLabel('Descripción').fill('Volumen de prueba');
    await type.selectOption('MEASURE');
    const save = dialog.getByRole('button', { name: 'Guardar atributo' });
    await save.click();
    await dialog.getByRole('alert').getByText('Indica una unidad para el tipo Medida.').waitFor();
    await dialog.getByRole('combobox', { name: 'Magnitud de la unidad' }).selectOption('VOLUME');
    await dialog.getByRole('combobox', { name: 'Unidad de medida *', exact: true }).selectOption({ label: 'Mililitro (mL)' });
    await save.click();
    await dialog.waitFor({ state: 'hidden' });
    const row = page.getByRole('row', { name: /Capacidad/ });
    await row.getByText('CAP', { exact: true }).waitFor();
    await row.getByText('Medida', { exact: true }).waitFor();
    await row.getByText('No', { exact: true }).waitFor();
    await page.getByRole('searchbox').fill('volumen');
    await row.waitFor();
    await page.getByRole('searchbox').clear();
    await row.getByRole('button', { name: 'Capacidad', exact: true }).click();
    await dialog.getByText('mL', { exact: true }).waitFor();
    await dialog.getByText('Volumen de prueba', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await row.getByRole('button', { name: 'Capacidad', exact: true }).evaluate((element) => element === document.activeElement));

    await page.getByRole('button', { name: 'Nuevo atributo' }).click();
    await dialog.getByLabel('Nombre del atributo').fill('Otro');
    await dialog.getByLabel('Código').fill(' CAP ');
    await save.click();
    await dialog.getByRole('alert').getByText('Ya existe un atributo con ese código en esta empresa.').waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Acciones de Capacidad' }).click();
    await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
    await dialog.getByRole('switch', { name: 'Permite generar variantes' }).check();
    await dialog.getByText('Podrás usar este atributo', { exact: false }).waitFor();
    if (evidence) await page.screenshot({ path: resolve(evidence, 'attributes-drawer.png') });
    await type.selectOption('NUMBER');
    await dialog.getByRole('textbox', { name: 'Unidad de medida *', exact: true }).waitFor({ state: 'hidden' });
    await save.click();
    await dialog.waitFor({ state: 'hidden' });
    await row.getByText('Numérico').waitFor();
    await row.getByText('✓ Sí', { exact: true }).waitFor();

    await changeStatus(page, 'Capacidad', 'Desactivar');
    await page.getByLabel('Filtrar por estado').selectOption('inactive');
    await page.getByLabel('Filtrar por tipo').selectOption('NUMBER');
    await page.getByLabel('Filtrar por uso').selectOption('variants');
    await page.getByRole('searchbox').fill('cap');
    await row.getByText('Inactivo', { exact: true }).waitFor();
    await changeStatus(page, 'Capacidad', 'Activar');
    await page.getByText('No hay atributos que coincidan').waitFor();
    await page.getByLabel('Filtrar por estado').selectOption('active');
    await row.getByText('Activo', { exact: true }).waitFor();
    await db.query(`
      INSERT INTO product_attributes ("tenantId", name, code, type)
      SELECT $1, 'Prueba de paginación ' || lpad(item::text, 2, '0'), 'PAG-' || item, 'TEXT'
      FROM generate_series(1, 11) AS item
    `, [tenantId]);
    await page.reload();
    const pagination = page.getByRole('navigation', { name: 'Paginación' });
    await pagination.getByText('1–10 de 12 atributos').waitFor();
    await pagination.getByRole('button', { name: 'Página siguiente' }).click();
    await pagination.getByText('11–12 de 12 atributos').waitFor();
    await page.getByRole('rowheader', { name: 'Prueba de paginación 11' }).waitFor();
    await page.getByRole('searchbox').fill('cap');
    await row.waitFor();
    await verifyResponsive(page);

    const memberPage = await browser.newPage();
    await login(memberPage, member);
    await memberPage.goto(`${app}${route}`);
    await memberPage.getByRole('rowheader', { name: 'Capacidad' }).waitFor();
    assert.equal(await memberPage.getByRole('button', { name: 'Nuevo atributo' }).count(), 0);
    assert.equal(await memberPage.getByRole('columnheader', { name: 'Acciones' }).count(), 0);
    await memberPage.getByRole('button', { name: 'Capacidad', exact: true }).click();
    await memberPage.getByRole('dialog', { name: 'Capacidad' }).getByText('CAP', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('CRX-013 Chromium: tipos, unidad, variantes, duplicados, filtros, estados, permisos y menú en tres resoluciones.');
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
