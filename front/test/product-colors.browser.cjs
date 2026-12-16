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
const route = '/configuracion/catalogos/productos/colores';
const attributes = '/configuracion/catalogos/productos/atributos';
const evidence = process.env.CREATIX_UI_EVIDENCE;
const password = randomUUID();
const userIds = [];
let tenantId;

async function createUser(role) {
  const email = `${role.toLowerCase()}-${randomUUID().slice(0, 8)}@crx015.test`;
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

function colorRow(page, name) {
  return page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
}

function colorActions(page, name) {
  return colorRow(page, name).getByRole('button', { name: `Acciones de ${name}`, exact: true });
}

async function openEditor(page, name, code) {
  await page.getByRole('button', { name: 'Nuevo color' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nuevo color' });
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-drawer-focus'));
  await dialog.getByLabel('Nombre *', { exact: true }).fill(name);
  await dialog.getByLabel('Código *', { exact: true }).fill(code);
  return dialog;
}

async function submit(dialog) {
  await dialog.getByRole('button', { name: 'Guardar color' }).click();
  await dialog.waitFor({ state: 'hidden' });
}

async function verifyResponsive(page) {
  for (const [width, height, device] of [[1440, 1000, 'desktop'], [768, 1024, 'tablet'], [390, 844, 'mobile']]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    const table = page.getByRole('table', { name: 'Colores de productos' });
    await colorRow(page, 'Blanco de prueba').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      navButtons: document.querySelectorAll('cx-bottom-navigation button').length,
      active: document.querySelector('cx-bottom-navigation [aria-current="page"]')?.textContent,
      bottomPadding: parseFloat(getComputedStyle(document.querySelector('main')).paddingBottom),
    }));
    assert.equal(layout.width, width);
    assert.equal(layout.navButtons, 7);
    assert.match(layout.active, /Configuración/);
    assert.ok(layout.bottomPadding >= 100);
    if (evidence) await page.screenshot({ path: resolve(evidence, `colors-${device}.png`), fullPage: true });

    const trigger = colorActions(page, 'Blanco de prueba');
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
    await trigger.click();
    await menu.waitFor();
    await page.getByRole('heading', { name: 'Colores', exact: true }).click();
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      return document.querySelector('[aria-label="Paginación de colores"]').getBoundingClientRect().bottom <
        document.querySelector('cx-bottom-navigation nav').getBoundingClientRect().top;
    }));
  }
}

async function main() {
  if (evidence) await mkdir(evidence, { recursive: true });
  await db.connect();
  let browser;
  try {
    const { rows: [tenant] } = await db.query('INSERT INTO tenants (slug, name, status) VALUES ($1, $2, $3) RETURNING id',
      [`crx015-browser-${randomUUID()}`, 'Catálogo de verificación', 'ACTIVE']);
    tenantId = tenant.id;
    const owner = await createUser('OWNER');
    const member = await createUser('MEMBER');
    await db.query(`
      INSERT INTO product_attributes ("tenantId", name, code, type, "generatesVariants")
      VALUES ($1, 'Color de tela', 'TELA', 'COLOR', true), ($1, 'Talla', 'TALLA', 'SELECT', true)
    `, [tenantId]);

    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await login(page, owner);
    await openSetting(page, 'Colores');
    await page.waitForURL(`**${route}`);
    await page.getByText('Aún no hay colores').waitFor();

    let dialog = await openEditor(page, '  Blanco   de prueba  ', ' bl ');
    const hex = dialog.getByRole('textbox', { name: 'Código HEX', exact: true });
    const picker = dialog.getByLabel('Selector de color: Código HEX', { exact: true });
    await hex.fill('#e1e2e3');
    assert.equal(await picker.inputValue(), '#e1e2e3');
    await picker.fill('#ffffff');
    assert.equal((await hex.inputValue()).toUpperCase(), '#FFFFFF');
    const preview = dialog.locator('.preview cx-color-swatch .swatch');
    assert.equal(await preview.evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(255, 255, 255)');
    await hex.fill('#fff');
    await dialog.getByRole('button', { name: 'Guardar color' }).click();
    await dialog.getByRole('alert').getByText(/formato #RRGGBB/).waitFor();
    await hex.fill('#ffffff');
    await submit(dialog);
    await colorRow(page, 'Blanco de prueba').getByText('#FFFFFF', { exact: true }).waitFor();
    const white = colorRow(page, 'Blanco de prueba').locator('.swatch');
    assert.equal(await white.evaluate((element) => getComputedStyle(element).borderTopWidth), '1px');

    dialog = await openEditor(page, 'Dúo coral', 'duo');
    await dialog.getByRole('combobox', { name: 'Tipo de color' }).selectOption('MULTICOLOR');
    const tone1 = dialog.getByRole('textbox', { name: 'HEX del tono 1', exact: true });
    const tone2 = dialog.getByRole('textbox', { name: 'HEX del tono 2', exact: true });
    await tone1.fill('#ffffff');
    await dialog.getByRole('button', { name: 'Guardar color' }).click();
    await dialog.getByRole('alert').getByText(/tonos.*distintos/).waitFor();
    await tone1.fill('#E45B56');
    await tone2.fill('#FDDDAF');
    const addTone = dialog.getByRole('button', { name: 'Agregar tono' });
    for (let i = 3; i <= 6; i++) {
      await addTone.click();
      await dialog.getByRole('textbox', { name: `HEX del tono ${i}`, exact: true }).waitFor();
    }
    await dialog.locator('button:disabled').getByText('Agregar tono', { exact: true }).waitFor();
    for (let i = 6; i > 3; i--) await dialog.getByRole('button', { name: `Quitar tono ${i}` }).click();
    await dialog.getByLabel('Selector de color: HEX del tono 3', { exact: true }).fill('#70243b');
    const fill = await preview.evaluate((element) => getComputedStyle(element).backgroundImage);
    assert.match(fill, /rgb\(228, 91, 86\).*rgb\(253, 221, 175\).*rgb\(112, 36, 59\)/);
    await submit(dialog);
    await colorRow(page, 'Dúo coral').getByText('#E45B56 · #FDDDAF · #70243B', { exact: true }).waitFor();

    dialog = await openEditor(page, 'Floral', 'flor');
    await dialog.getByRole('combobox', { name: 'Tipo de color' }).selectOption('PATTERN');
    await dialog.getByLabel('Nombre del estampado').fill('Flores grandes');
    await dialog.getByText('Muestra simbólica del estampado.').waitFor();
    assert.equal(await dialog.getByRole('textbox', { name: 'Código HEX' }).count(), 0);
    await submit(dialog);
    await colorRow(page, 'Floral').getByText('Flores grandes').waitFor();

    await colorActions(page, 'Floral').click();
    await page.getByRole('menuitem', { name: 'Editar' }).click();
    dialog = page.getByRole('dialog', { name: 'Editar color' });
    await dialog.getByRole('combobox', { name: 'Tipo de color' }).selectOption('SOLID');
    await dialog.getByRole('textbox', { name: 'Código HEX', exact: true }).fill('#304050');
    await dialog.getByRole('combobox', { name: 'Estado', exact: true }).selectOption('false');
    await dialog.getByRole('button', { name: 'Guardar color' }).click();
    const confirm = page.getByRole('dialog', { name: 'Desactivar Floral' });
    await confirm.getByRole('button', { name: 'Volver a editar' }).waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Volver a editar');
    await confirm.getByRole('button', { name: 'Volver a editar' }).click();
    assert.equal(await dialog.getByRole('textbox', { name: 'Código HEX', exact: true }).inputValue(), '#304050');
    await dialog.getByRole('button', { name: 'Guardar color' }).click();
    await confirm.getByRole('button', { name: 'Desactivar', exact: true }).click();
    await colorRow(page, 'Floral').getByText('Inactivo', { exact: true }).waitFor();
    await page.getByRole('combobox', { name: 'Filtrar por estado' }).selectOption('inactive');
    await page.getByRole('navigation', { name: 'Paginación de colores' }).getByText('1 de 1 color', { exact: true }).waitFor();
    await colorRow(page, 'Floral').getByText('#304050', { exact: true }).waitFor();
    await colorActions(page, 'Floral').click();
    await page.getByRole('menuitem', { name: 'Activar' }).click();
    await page.getByRole('dialog', { name: 'Activar Floral' }).getByRole('button', { name: 'Activar', exact: true }).click();
    await page.getByText('No hay colores que coincidan').waitFor();
    await page.getByRole('combobox', { name: 'Filtrar por estado' }).selectOption('');

    await db.query(`
      INSERT INTO product_colors ("tenantId", name, code, type, tones)
      SELECT $1, 'Muestra ' || lpad(n::text, 2, '0'), 'MUE-' || n, 'SOLID', '["#42A9BA"]'::jsonb
      FROM generate_series(1, 22) AS fixture(n)
    `, [tenantId]);
    await db.query(`INSERT INTO product_colors ("tenantId", name, code, type, "patternName") VALUES ($1, 'Estampado de rayas', 'RAYAS', 'PATTERN', 'Rayas finas')`, [tenantId]);
    await page.reload();
    const table = page.getByRole('table', { name: 'Colores de productos' });
    const pager = page.getByRole('navigation', { name: 'Paginación de colores' });
    await pager.getByText('1–10 de 26 colores', { exact: true }).waitFor();
    const next = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith('/product-colors') && url.searchParams.get('page') === '2' && response.ok();
    });
    await pager.getByRole('button', { name: 'Página siguiente' }).click();
    assert.equal((await (await next).json()).items.length, 10);
    await pager.getByText('11–20 de 26 colores', { exact: true }).waitFor();
    await pager.getByRole('combobox', { name: 'Por página' }).selectOption('20');
    await pager.getByText('1–20 de 26 colores', { exact: true }).waitFor();
    await colorRow(page, 'Muestra 16').waitFor();
    assert.equal(await table.locator('tbody tr').count(), 20);
    await pager.getByRole('combobox', { name: 'Por página' }).selectOption('50');
    await pager.getByText('1–26 de 26 colores', { exact: true }).waitFor();
    await colorRow(page, 'Muestra 22').waitFor();
    assert.equal(await table.locator('tbody tr').count(), 26);
    const summary = page.getByRole('region', { name: 'Resumen del catálogo de colores' });
    await summary.getByText('26', { exact: true }).first().waitFor();
    const search = page.getByRole('searchbox', { name: 'Buscar color' });
    await search.fill('#e45b56');
    await pager.getByText('1 de 1 color', { exact: true }).waitFor();
    await colorRow(page, 'Dúo coral').waitFor();
    await page.getByRole('combobox', { name: 'Filtrar por tipo' }).selectOption('PATTERN');
    await page.getByText('No hay colores que coincidan').waitFor();
    await summary.getByText('26', { exact: true }).first().waitFor();

    await page.route('**/product-colors?*', (intercepted) => intercepted.fulfill({ status: 500, body: '{}' }), { times: 1 });
    await search.clear();
    await page.getByText('No se pudo mostrar el catálogo').waitFor();
    await page.getByRole('button', { name: 'Volver a intentar' }).click();
    await colorRow(page, 'Estampado de rayas').waitFor();

    await page.goto(`${app}${attributes}`);
    const row = page.getByRole('row').filter({ has: page.getByRole('button', { name: 'Color de tela', exact: true }) });
    await row.getByRole('button', { name: 'Acciones de Color de tela' }).click();
    await page.getByRole('menuitem', { name: 'Consultar catálogo de colores' }).click();
    await page.waitForURL(`**${route}`);
    await verifyResponsive(page);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('searchbox', { name: 'Buscar color' }).fill('Dúo coral');
    await pager.getByText('1 de 1 color', { exact: true }).waitFor();
    await colorActions(page, 'Dúo coral').click();
    await page.getByRole('menuitem', { name: 'Editar' }).click();
    const colorDrawer = page.getByRole('dialog', { name: 'Editar color' });
    await colorDrawer.getByRole('textbox', { name: 'HEX del tono 3', exact: true }).waitFor();
    if (evidence) await page.screenshot({ path: resolve(evidence, 'colors-drawer.png') });
    await page.keyboard.press('Escape');
    await colorDrawer.waitFor({ state: 'hidden' });

    const memberPage = await browser.newPage();
    await login(memberPage, member);
    await memberPage.goto(`${app}${attributes}`);
    await memberPage.getByRole('button', { name: 'Acciones de Color de tela' }).click();
    await memberPage.getByRole('menuitem', { name: 'Consultar catálogo de colores' }).click();
    await memberPage.waitForURL(`**${route}`);
    await colorRow(memberPage, 'Blanco de prueba').waitFor();
    assert.equal(await memberPage.getByRole('button', { name: 'Nuevo color' }).count(), 0);
    assert.equal(await memberPage.getByRole('columnheader', { name: 'Acciones' }).count(), 0);
    assert.deepEqual(errors, []);
    console.log('CRX-015 Chromium: apariencias, selector HEX, cambios de estado, permisos, paginación y tres resoluciones.');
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
