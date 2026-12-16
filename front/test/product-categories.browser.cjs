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

const appUrl = process.env.CREATIX_APP_URL ?? 'http://localhost:4200';
const pagePath = '/configuracion/catalogos/productos/categorias';
const db = new Client({
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? '5433'),
  database: process.env.DB_DATABASE ?? 'creatix',
  user: process.env.DB_USERNAME ?? 'creatix',
  password: process.env.DB_PASSWORD,
});
const scope = randomUUID();
const userIds = [];
const password = randomUUID();
let tenantId;

async function createUser(role) {
  const email = `${role.toLowerCase()}-${scope}@crx012.test`;
  const { rows: [user] } = await db.query(
    'INSERT INTO users (email, "passwordHash", "firstName") VALUES ($1, $2, $3) RETURNING id',
    [email, await hash(password, 10), role === 'OWNER' ? 'Mariana' : 'Miembro'],
  );
  userIds.push(user.id);
  await db.query('INSERT INTO tenant_memberships ("tenantId", "userId", role) VALUES ($1, $2, $3)', [tenantId, user.id, role]);
  return email;
}

async function login(page, email) {
  await page.goto(`${appUrl}/login`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/dashboard');
}

async function saveCategory(page, { name, code, parent, icon }) {
  const drawer = page.getByRole('dialog');
  const nameInput = drawer.getByLabel('Nombre de la categoría');
  await nameInput.waitFor();
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-drawer-focus'));
  await nameInput.fill(name);
  await drawer.getByLabel('Código').fill(code);
  if (parent) await drawer.getByLabel('Categoría superior').selectOption({ label: parent });
  if (icon) await drawer.getByLabel('Icono').selectOption({ label: icon });
  await drawer.getByRole('button', { name: 'Guardar categoría' }).click();
  await drawer.waitFor({ state: 'hidden' });
  await page.getByRole('rowheader', { name: new RegExp(name.trim()) }).waitFor();
}

async function verifyMenu(page, name) {
  const trigger = page.getByRole('button', { name: `Acciones de ${name}`, exact: true });
  await trigger.scrollIntoViewIfNeeded();
  const tableSize = await page.getByRole('table').boundingBox();
  await trigger.focus();
  await trigger.press('ArrowDown');
  const menu = page.getByRole('menu');
  await menu.waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Editar');
  await page.keyboard.press('End');
  await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Desactivar');
  assert.deepEqual(await page.getByRole('table').boundingBox(), tableSize);
  assert.ok(await menu.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return element.matches(':popover-open') && rect.left >= 0 && rect.right <= innerWidth &&
      rect.top >= 0 && rect.bottom <= innerHeight &&
      element.contains(document.elementFromPoint(rect.left + 5, rect.top + 5));
  }));
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  assert.ok(await trigger.evaluate((element) => element === document.activeElement));
  await trigger.click();
  await page.getByRole('heading', { name: 'Categorías' }).click();
  await menu.waitFor({ state: 'hidden' });
}

async function verifyResponsive(page, evidence) {
  const sizes = [
    ['desktop', 1440, 1000],
    ['tablet', 768, 1024],
    ['mobile', 390, 844],
  ];
  if (evidence) await mkdir(evidence, { recursive: true });
  for (const [name, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await page.getByRole('table').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => {
      const nav = document.querySelector('cx-bottom-navigation');
      const note = document.querySelector('app-product-categories .note');
      window.scrollTo(0, document.documentElement.scrollHeight);
      const reserved = note.getBoundingClientRect().bottom <= nav.getBoundingClientRect().top;
      window.scrollTo(0, 0);
      return { reserved, pageWidth: document.documentElement.scrollWidth, options: nav.querySelectorAll('button').length };
    });
    if (evidence) await page.screenshot({ path: resolve(evidence, `categories-${name}.png`) });
    if (layout.pageWidth > width) {
      const overflow = await page.evaluate(() => Array.from(document.querySelectorAll('body *'))
        .filter((element) => element.getBoundingClientRect().right > innerWidth && !element.closest('cx-table'))
        .slice(0, 8).map((element) => element.outerHTML.split('>')[0]));
      console.error('Elementos fuera del ancho de la página', overflow);
    }
    assert.deepEqual(layout, { reserved: true, pageWidth: width, options: 7 }, name);
    await verifyMenu(page, 'Textiles');
  }
}

async function main() {
  await db.connect();
  let browser;
  try {
    const { rows: [tenant] } = await db.query(
      'INSERT INTO tenants (slug, name, status) VALUES ($1, $2, $3) RETURNING id',
      [`crx012-browser-${scope}`, 'Catálogo de verificación', 'ACTIVE'],
    );
    tenantId = tenant.id;
    const owner = await createUser('OWNER');
    const member = await createUser('MEMBER');
    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await login(page, owner);
    await openSetting(page, 'Categorías y subcategorías');
    await page.waitForURL(`**${pagePath}`);
    await page.getByText('Aún no hay categorías').waitFor();
    await page.getByRole('button', { name: 'Nueva categoría' }).click();
    await saveCategory(page, { name: 'Textiles', code: 'TEX' });
    await page.getByRole('button', { name: 'Acciones de Textiles' }).click();
    await page.getByRole('menuitem', { name: 'Agregar subcategoría' }).click();
    assert.equal(await page.getByRole('dialog').getByLabel('Categoría superior').locator('option:checked').textContent(), 'Textiles');
    await saveCategory(page, { name: 'Franelas', code: 'FRA', icon: 'Etiqueta' });
    await page.getByRole('button', { name: 'Nueva categoría' }).click();
    await saveCategory(page, { name: 'Accesorios', code: 'ACC' });
    await page.getByRole('button', { name: 'Acciones de Accesorios' }).click();
    await page.getByRole('menuitem', { name: 'Agregar subcategoría' }).click();
    await saveCategory(page, { name: 'Corbatas', code: 'COR' });
    await page.getByRole('button', { name: 'Contraer todo' }).click();
    await page.getByRole('rowheader', { name: 'Franelas' }).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Expandir todo' }).click();
    await page.getByRole('rowheader', { name: 'Franelas' }).waitFor();
    await page.getByRole('searchbox').fill('fra');
    await page.getByRole('rowheader', { name: 'Textiles', exact: false }).waitFor();
    await page.getByRole('rowheader', { name: 'Corbatas' }).waitFor({ state: 'hidden' });
    await page.getByRole('searchbox').clear();

    await page.getByRole('button', { name: 'Acciones de Textiles' }).click();
    await page.getByRole('menuitem', { name: 'Desactivar' }).click();
    let dialog = page.getByRole('dialog', { name: 'Desactivar categoría' });
    await dialog.getByRole('button', { name: 'Desactivar' }).click();
    await dialog.getByRole('alert').getByText('Desactiva primero las subcategorías activas.').waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await page.getByRole('button', { name: 'Acciones de Textiles' }).evaluate((el) => el === document.activeElement));

    await page.getByRole('button', { name: 'Acciones de Corbatas' }).click();
    await page.getByRole('menuitem', { name: 'Desactivar' }).click();
    dialog = page.getByRole('dialog', { name: 'Desactivar categoría' });
    await dialog.getByRole('button', { name: 'Desactivar' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('row', { name: /Corbatas/ }).getByText('Inactivo').waitFor();
    await page.getByRole('combobox', { name: 'Estado' }).selectOption('inactive');
    await page.getByRole('rowheader', { name: 'Corbatas' }).waitFor();
    await page.getByRole('rowheader', { name: 'Franelas' }).waitFor({ state: 'hidden' });
    await page.getByRole('combobox', { name: 'Estado' }).selectOption('');
    await verifyResponsive(page, process.env.CREATIX_UI_EVIDENCE);

    const memberPage = await browser.newPage();
    await login(memberPage, member);
    await memberPage.goto(`${appUrl}${pagePath}`);
    await memberPage.getByRole('table').waitFor();
    assert.equal(await memberPage.getByRole('button', { name: 'Nueva categoría' }).count(), 0);
    assert.equal(await memberPage.getByRole('columnheader', { name: 'Acciones' }).count(), 0);
    assert.deepEqual(pageErrors, []);
    console.log('CRX-012 Chromium: alta, jerarquía, filtros, estados, permisos, drawer y acciones en 3 resoluciones.');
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
