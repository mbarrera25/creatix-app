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
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? '5433'),
  database: process.env.DB_DATABASE ?? 'creatix',
  user: process.env.DB_USERNAME ?? 'creatix',
  password: process.env.DB_PASSWORD,
});
const app = process.env.CREATIX_APP_URL ?? 'http://localhost:4200';
const path = '/configuracion/catalogos/monedas';
const password = randomUUID();
const users = [];
let tenantId;

async function createUser(role) {
  const email = `${randomUUID()}@crx020.test`;
  const { rows: [user] } = await db.query(
    'INSERT INTO users (email, "passwordHash", "firstName") VALUES ($1, $2, $3) RETURNING id',
    [email, await hash(password, 10), role],
  );
  users.push(user.id);
  await db.query('INSERT INTO tenant_memberships ("tenantId", "userId", role) VALUES ($1, $2, $3)', [tenantId, user.id, role]);
  return email;
}

const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const trigger = (page, code) => button(page, `Acciones de ${code}`);
const row = (page, code) => page.getByRole('row').filter({
  has: page.getByRole('rowheader', { name: code, exact: true }),
});
const summary = (page) => page.getByRole('region', { name: 'Resumen monetario' });

async function login(page, email) {
  await page.goto(`${app}/login`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await button(page, 'Iniciar sesión').click();
  await page.waitForURL('**/dashboard');
}

async function action(page, code, name) {
  await trigger(page, code).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

async function verifyResponsive(page) {
  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await trigger(page, 'USD').scrollIntoViewIfNeeded();
    await trigger(page, 'USD').focus();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await trigger(page, 'USD').press('ArrowDown');
    const menu = page.getByRole('menu', { name: 'Acciones de USD' });
    await menu.waitFor();
    const blocked = menu.getByRole('menuitem', { name: 'Deshabilitar', exact: true });
    assert.equal(await blocked.getAttribute('aria-disabled'), 'true');
    await blocked.getByText('Asigna otra moneda base antes de deshabilitarla.').waitFor();
    assert.ok(await menu.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return node.matches(':popover-open') && rect.left >= 0 && rect.right <= innerWidth
        && rect.top >= 0 && rect.bottom <= innerHeight;
    }));
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await trigger(page, 'USD').evaluate((node) => node === document.activeElement));

    const configure = button(page, 'Configurar monedas');
    await configure.click();
    const drawer = dialog(page, 'Configurar monedas');
    await drawer.getByLabel('Moneda base').waitFor();
    const bounds = await drawer.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.width <= width && bounds.height <= height);
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert.ok(await configure.evaluate((node) => node === document.activeElement));

    const layout = await page.evaluate(() => {
      const main = document.querySelector('main');
      main.scrollTop = main.scrollHeight;
      return {
        width: document.documentElement.scrollWidth,
        menu: document.querySelectorAll('cx-bottom-navigation button').length,
        active: document.querySelector('cx-bottom-navigation [aria-current="page"]')?.textContent,
        bottom: main.getBoundingClientRect().bottom,
        pagination: document.querySelector('[aria-label="Paginación de monedas"]').getBoundingClientRect().bottom,
        navigation: document.querySelector('cx-bottom-navigation nav').getBoundingClientRect().top,
      };
    });
    assert.equal(layout.width, width, JSON.stringify(layout));
    assert.equal(layout.menu, 7);
    assert.match(layout.active, /Configuración/);
    assert.ok(layout.pagination <= layout.bottom && layout.bottom < layout.navigation, JSON.stringify(layout));
  }
}

async function main() {
  await db.connect();
  let browser;
  try {
    const { rows: [tenant] } = await db.query(
      'INSERT INTO tenants (slug, name, status) VALUES ($1, $2, $3) RETURNING id',
      [`crx020-${randomUUID()}`, 'Monedas de verificación', 'ACTIVE'],
    );
    tenantId = tenant.id;
    const owner = await createUser('OWNER');
    const member = await createUser('MEMBER');
    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await login(page, owner);
    await openSetting(page, 'Monedas');
    await page.waitForURL(`**${path}`);
    await page.getByText('Configuración monetaria pendiente.', { exact: true }).waitFor();
    await button(page, 'Configurar monedas').click();
    let form = dialog(page, 'Configurar monedas');
    await form.getByText('Habilita al menos una moneda para elegir las preferencias.').waitFor();
    assert.ok(await button(form, 'Guardar cambios').isDisabled());
    await button(form, 'Cancelar').click();

    await action(page, 'USD', 'Habilitar');
    await row(page, 'USD').getByText('Habilitada', { exact: true }).waitFor();
    await action(page, 'VES', 'Habilitar');
    await row(page, 'VES').getByText('Habilitada', { exact: true }).waitFor();
    await action(page, 'USD', 'Establecer como moneda base');
    form = dialog(page, 'Configurar monedas');
    const base = form.getByLabel('Moneda base');
    const preferred = form.getByLabel('Moneda predeterminada');
    await base.locator('option', { hasText: 'USD —' }).waitFor({ state: 'attached' });
    assert.match(await base.locator('option:checked').textContent(), /^USD —/);
    assert.equal(await preferred.locator('option').count(), 3);
    await preferred.selectOption({ label: 'VES — Bolívar venezolano' });
    await button(form, 'Guardar cambios').click();
    const confirmBase = dialog(page, 'Establecer moneda base');
    await button(confirmBase, 'Volver a editar').click();
    assert.match(await preferred.locator('option:checked').textContent(), /^VES —/);
    await button(form, 'Guardar cambios').click();
    await button(confirmBase, 'Confirmar').click();
    await row(page, 'USD').getByText('Base', { exact: true }).waitFor();
    await row(page, 'VES').getByText('Predeterminada', { exact: true }).waitFor();
    assert.deepEqual(await summary(page).locator('strong').allTextContents(), ['2', 'USD', 'VES']);

    await action(page, 'USD', 'Establecer como predeterminada');
    await form.getByText('Monedas habilitadas:', { exact: true }).waitFor();
    await button(form, 'Guardar cambios').click();
    await row(page, 'USD').getByText('Predeterminada', { exact: true }).waitFor();
    await action(page, 'VES', 'Deshabilitar');
    const confirmDisable = dialog(page, 'Deshabilitar VES');
    await button(confirmDisable, 'Cancelar').click();
    await row(page, 'VES').getByText('Habilitada', { exact: true }).waitFor();
    await action(page, 'VES', 'Deshabilitar');
    await button(confirmDisable, 'Deshabilitar').click();
    await row(page, 'VES').getByText('No habilitada', { exact: true }).waitFor();
    assert.deepEqual(await summary(page).locator('strong').allTextContents(), ['1', 'USD', 'USD']);

    await page.getByLabel('Filtrar por estado').selectOption('true');
    await row(page, 'VES').waitFor({ state: 'hidden' });
    await page.getByLabel('Buscar moneda').fill('EUR');
    await page.getByText('No hay monedas que coincidan').waitFor();
    assert.deepEqual(await summary(page).locator('strong').allTextContents(), ['1', 'USD', 'USD']);
    await button(page, 'Limpiar filtros').click();
    await row(page, 'EUR').waitFor();

    await verifyResponsive(page);
    assert.deepEqual(errors, []);
    const readOnly = await browser.newPage();
    await login(readOnly, member);
    await readOnly.goto(`${app}${path}`);
    await row(readOnly, 'USD').waitFor();
    assert.equal(await button(readOnly, 'Configurar monedas').count(), 0);
    assert.equal(await trigger(readOnly, 'USD').count(), 0);
    console.log('Monedas: flujos con API real aprobados en escritorio, tablet y móvil, incluido MEMBER de solo lectura.');
  } finally {
    try {
      await browser?.close();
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
