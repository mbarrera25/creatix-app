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
const path = '/configuracion/catalogos/tasas-de-cambio';
const password = randomUUID();
const users = [];
let tenantId;

async function createUser(role) {
  const email = randomUUID() + '@crx021-browser.test';
  const { rows: [user] } = await db.query(
    'INSERT INTO users (email, "passwordHash", "firstName") VALUES ($1,$2,$3) RETURNING id',
    [email, await hash(password, 10), role],
  );
  users.push(user.id);
  await db.query('INSERT INTO tenant_memberships ("tenantId", "userId", role) VALUES ($1,$2,$3)', [tenantId, user.id, role]);
  return email;
}

const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });

async function login(page, email) {
  await page.goto(app + '/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await button(page, 'Iniciar sesión').click();
  await page.waitForURL('**/dashboard');
}

async function verifyIndicatorCards(page) {
  const summary = page.getByRole('region', { name: 'Resumen de tasas' });
  const currentRates = page.getByRole('region', { name: 'Tasas vigentes de proveedores' });
  const finishedAt = '2026-12-15T20:30:00Z';
  let lastRun = null;
  await page.route('**/exchange-rates/indicators', async (route) => {
    const response = await route.fetch();
    const indicators = await response.json();
    const rates = indicators.currentRates.map((pair) => pair.key === 'USD/VES'
      ? { ...pair, rate: { id: randomUUID(), rate: '318.56789123', effectiveAt: finishedAt, capturedAt: finishedAt } }
      : pair);
    await route.fulfill({ response, json: { ...indicators, lastRun, currentRates: rates } });
  });
  const cardSizes = () => summary.locator('article').evaluateAll((cards) => cards.map((card) => {
    const text = card.querySelector('strong');
    const bounds = card.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(text);
    const valueBounds = range.getBoundingClientRect();
    return {
      width: bounds.width, height: bounds.height, font: getComputedStyle(text).fontSize,
      fits: valueBounds.left >= bounds.left && valueBounds.right <= bounds.right
        && valueBounds.top >= bounds.top && valueBounds.bottom <= bounds.bottom,
    };
  }));
  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844], [320, 700]]) {
    await page.setViewportSize({ width, height });
    lastRun = null;
    await page.reload();
    await summary.getByText('Pendiente', { exact: true }).waitFor();
    await currentRates.getByText('318,57', { exact: true }).waitFor();
    const pending = await cardSizes();
    assert.equal(pending.length, 4);
    for (const card of pending) {
      assert.ok(Math.abs(card.width - pending[0].width) < 1, JSON.stringify(pending));
      assert.equal(card.height, pending[0].height);
      assert.equal(card.font, '16px');
      assert.ok(card.fits);
    }
    lastRun = { runId: randomUUID(), finishedAt, status: 'PARTIAL', errors: 987654, results: [] };
    await page.reload();
    const dateTime = new Intl.DateTimeFormat('es-VE', {
      timeZone: 'America/Caracas', dateStyle: 'short', timeStyle: 'short',
    }).format(new Date(finishedAt));
    await summary.getByText(dateTime, { exact: true }).waitFor();
    await summary.getByText('987654', { exact: true }).waitFor();
    assert.deepEqual(await cardSizes(), pending);
  }
  await page.unroute('**/exchange-rates/indicators');
}

async function main() {
  await db.connect();
  let browser;
  try {
    const { rows: [tenant] } = await db.query(
      "INSERT INTO tenants (slug, name, status) VALUES ($1, 'Tasas de verificación', 'ACTIVE') RETURNING id",
      ['crx021-' + randomUUID()],
    );
    tenantId = tenant.id;
    const { rows: currencies } = await db.query(
      'SELECT id, code FROM currencies WHERE code = ANY($1)', [['USD', 'EUR', 'VES', 'USDT']],
    );
    const ids = Object.fromEntries(currencies.map(({ id, code }) => [code, id]));
    await db.query('INSERT INTO tenant_currencies ("tenantId","currencyId") SELECT $1, unnest($2::uuid[])', [tenantId, Object.values(ids)]);
    const owner = await createUser('OWNER');
    const member = await createUser('MEMBER');
    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await login(page, owner);
    await openSetting(page, 'Tasas de cambio');
    await page.waitForURL('**' + path);
    await page.getByText('No hay tasas en este listado', { exact: true }).waitFor();
    assert.equal(await button(page, 'Actualizar ahora').isDisabled(), true);
    await button(page.locator('app-exchange-rates'), 'Configuración').click();
    let settings = dialog(page, 'Configuración de sincronización');
    await settings.getByLabel('Modo de sincronización').selectOption('AUTOMATIC');
    await settings.getByRole('checkbox', { name: /^USD → VES/ }).check();
    await settings.getByText('America/Caracas', { exact: true }).waitFor();
    await button(settings, 'Guardar').click();
    await page.getByText('Configuración de sincronización guardada.', { exact: true }).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('button')]
      .some((item) => item.textContent.trim() === 'Actualizar ahora' && !item.disabled));

    await button(page, 'Actualizar ahora').click();
    const confirm = dialog(page, 'Actualizar ahora');
    await confirm.getByText('Consulta los proveedores de los pares configurados para esta empresa.').waitFor();
    await button(confirm, 'Cancelar').click();

    await button(page, 'Nueva tasa').click();
    const form = dialog(page, 'Nueva tasa de cambio');
    await form.getByLabel('Moneda origen').selectOption(ids.USD);
    await form.getByLabel('Moneda destino').selectOption(ids.VES);
    const rateInput = form.getByLabel(/^Tasa/);
    for (const [raw, display] of [
      ['350', '350,00'],
      ['275,1234', '275,12'],
      ['412,5', '412,50'],
      ['9007199254740993,125', '9.007.199.254.740.993,13'],
      ['0,00499999', '0,00 (tasa positiva redondeada)'],
    ]) {
      await rateInput.fill(raw);
      await form.getByText('1 USD = ' + display + ' VES', { exact: true }).waitFor();
    }
    await rateInput.fill('120,12345678');
    await form.getByLabel(/Fecha y hora de vigencia/).fill('2099-04-01T08:15');
    await form.getByLabel('Fuente').selectOption('BCV');
    await form.getByLabel('Referencia').fill('Prueba programada');
    await form.getByLabel('Observaciones').fill('Registro de navegador');
    await form.getByText('1 USD = 120,12 VES', { exact: true }).waitFor();
    assert.equal(await rateInput.inputValue(), '120.12345678');
    await button(form, 'Guardar').click();
    await page.getByText('Tasa registrada.', { exact: true }).waitFor();
    const history = page.getByRole('table', { name: 'Historial de tasas' });
    const future = history.getByRole('row').filter({ hasText: '120,12' });
    await future.getByText('Programada', { exact: true }).waitFor();
    await future.getByText('Manual', { exact: true }).waitFor();
    const { rows: [stored] } = await db.query('SELECT rate::text FROM tenant_exchange_rates WHERE "tenantId" = $1', [tenantId]);
    assert.equal(stored.rate, '120.12345678');
    await page.getByRole('region', { name: 'Tasas vigentes de proveedores' }).getByText('Tasa no disponible').first().waitFor();
    await button(future, 'Acciones de USD/VES').click();
    await page.getByRole('menuitem', { name: 'Ver detalle', exact: true }).click();
    const detail = dialog(page, 'Detalle de tasa');
    await detail.getByText('Prueba programada', { exact: true }).waitFor();
    await detail.getByText('Registro de navegador', { exact: true }).waitFor();
    await detail.getByText('120,12', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await detail.waitFor({ state: 'hidden' });
    await button(future, 'Acciones de USD/VES').click();
    await page.getByRole('menuitem', { name: 'Consultar historial del par', exact: true }).click();
    await page.waitForFunction((id) => document.querySelector('[aria-label="Filtrar moneda origen"]')?.value === id, ids.USD);
    assert.equal(await page.getByLabel('Filtrar moneda origen').inputValue(), ids.USD);
    assert.equal(await page.getByLabel('Filtrar moneda destino').inputValue(), ids.VES);
    await button(future, 'Acciones de USD/VES').click();
    await page.getByRole('menuitem', { name: 'Registrar nueva tasa para este par', exact: true }).click();
    await form.getByLabel('Moneda origen').waitFor();
    assert.equal(await form.getByLabel('Moneda origen').inputValue(), ids.USD);
    assert.equal(await form.getByLabel('Moneda destino').inputValue(), ids.VES);
    await button(form, 'Cancelar').click();

    await db.query(
      'INSERT INTO tenant_exchange_rates ("tenantId","sourceCurrencyId","targetCurrencyId",provider,"captureMethod",rate,"effectiveAt","capturedAt","createdBy") ' +
      "SELECT $1,$2,$3,'MANUAL','MANUAL',CASE WHEN n = 12 THEN 412.5 ELSE n END,timestamp '2020-01-01' + make_interval(days => n),now(),$4 " +
      'FROM generate_series(1, 12) n', [tenantId, ids.USD, ids.VES, users[0]],
    );
    await button(page, 'Limpiar filtros').click();
    await page.getByText('13 tasas', { exact: true }).waitFor();
    await history.getByRole('cell', { name: '412,50', exact: true }).waitFor();
    assert.equal(await history.getByRole('row').count(), 11);
    const pagination = page.getByRole('navigation', { name: 'Paginación de tasas' });
    await pagination.getByRole('button', { name: /siguiente/i }).click();
    await history.getByRole('cell', { name: '1,00', exact: true }).waitFor();
    assert.equal(await history.getByRole('row').count(), 4);
    await page.getByLabel('Filtrar estado').selectOption('scheduled');
    await page.getByText('1 tasa', { exact: true }).waitFor();
    await future.getByText('Programada', { exact: true }).waitFor();

    for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const action = button(page, 'Acciones de USD/VES');
      await action.first().scrollIntoViewIfNeeded();
      await action.first().evaluate(async (trigger) => {
        trigger.focus({ preventScroll: true });
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      await page.keyboard.press('ArrowDown');
      const menu = page.getByRole('menu', { name: 'Acciones de USD/VES' });
      await menu.waitFor();
      const bounds = await menu.boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width);
      await page.keyboard.press('Escape');
      const newRate = button(page, 'Nueva tasa');
      await newRate.click();
      await form.getByLabel('Moneda origen').waitFor();
      await form.getByLabel('Moneda origen').selectOption(ids.USD);
      await form.getByLabel('Moneda destino').selectOption(ids.VES);
      await form.getByText(/412,50 · captura manual/).waitFor();
      const drawerBounds = await form.boundingBox();
      assert.ok(drawerBounds.x >= 0 && drawerBounds.width <= width);
      const footer = await form.locator('footer').boundingBox();
      assert.ok(footer.y + footer.height <= height);
      await page.keyboard.press('Escape');
      await form.waitFor({ state: 'hidden' });
      assert.ok(await newRate.evaluate((node) => node === document.activeElement));
      assert.ok(await page.evaluate(() => {
        const main = document.querySelector('main');
        main.scrollTop = main.scrollHeight;
        const navigation = document.querySelector('cx-bottom-navigation nav');
        const controls = document.querySelector('[aria-label="Paginación de tasas"]');
        return document.documentElement.scrollWidth === innerWidth && controls.getBoundingClientRect().bottom <= navigation.getBoundingClientRect().top;
      }));
    }

    await verifyIndicatorCards(page);

    const readOnly = await browser.newPage();
    await login(readOnly, member);
    await readOnly.goto(app + path);
    await readOnly.getByRole('table', { name: 'Historial de tasas' }).waitFor();
    assert.equal(await button(readOnly, 'Nueva tasa').count(), 0);
    assert.equal(await button(readOnly, 'Actualizar ahora').count(), 0);
    await button(readOnly.locator('app-exchange-rates'), 'Configuración').click();
    settings = dialog(readOnly, 'Configuración de sincronización');
    await settings.getByLabel('Modo de sincronización').waitFor();
    assert.equal(await settings.getByLabel('Modo de sincronización').isDisabled(), true);
    assert.equal(await button(settings, 'Guardar').count(), 0);
    assert.deepEqual(pageErrors, []);
    console.log('CRX-021: historial, detalle, vista previa, tasas vigentes, precisión guardada e indicadores en cuatro resoluciones verificados.');
  } finally {
    await browser?.close();
    if (tenantId) {
      await db.query('DELETE FROM audit_logs WHERE "tenantId" = $1', [tenantId]);
      await db.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
    }
    if (users.length) await db.query('DELETE FROM users WHERE id = ANY($1)', [users]);
    await db.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
