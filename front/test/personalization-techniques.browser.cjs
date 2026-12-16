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
const route = '/configuracion/catalogos/produccion/tecnicas-de-personalizacion';
const title = 'Técnicas de personalización';
const evidence = process.env.CREATIX_UI_EVIDENCE;
const password = randomUUID();
const userIds = [];
let tenantId;

async function createUser(role) {
  const email = `${role.toLowerCase()}-${randomUUID().slice(0, 8)}@crx016.test`;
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

function techniqueRow(page, name) {
  return page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
}

function actions(page, name) {
  return techniqueRow(page, name).getByRole('button', { name: `Acciones de ${name}`, exact: true });
}

async function selectAction(page, technique, action) {
  await actions(page, technique).click();
  await page.getByRole('menuitem', { name: action, exact: true }).click();
}

async function saveTechnique(dialog) {
  await dialog.getByRole('button', { name: 'Guardar técnica' }).click();
  await dialog.waitFor({ state: 'hidden' });
}

async function verifyResponsive(page) {
  for (const [width, height, device] of [[1440, 1000, 'desktop'], [768, 1024, 'tablet'], [390, 844, 'mobile']]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await techniqueRow(page, 'Bordado 01').waitFor();
    const trigger = actions(page, 'Bordado 01');
    await trigger.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      navButtons: document.querySelectorAll('cx-bottom-navigation button').length,
      active: document.querySelector('cx-bottom-navigation [aria-current="page"]')?.textContent,
      contentBottom: document.querySelector('main').getBoundingClientRect().bottom,
      navTop: document.querySelector('cx-bottom-navigation nav').getBoundingClientRect().top,
    }));
    assert.equal(layout.width, width);
    assert.equal(layout.navButtons, 7);
    assert.match(layout.active, /Configuración/);
    assert.ok(layout.contentBottom < layout.navTop);
    if (evidence) await page.screenshot({ path: resolve(evidence, `techniques-${device}.png`), fullPage: true });

    const table = page.getByRole('table', { name: title });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.focus();
    const tableBounds = await table.boundingBox();
    await trigger.press('ArrowDown');
    const menu = page.getByRole('menu', { name: 'Acciones de Bordado 01' });
    await menu.waitFor();
    assert.deepEqual(await table.boundingBox(), tableBounds);
    const anchor = await trigger.boundingBox();
    const panel = await menu.boundingBox();
    assert.ok(Math.abs(anchor.x + anchor.width - panel.x - panel.width) <= 12);
    assert.ok(await menu.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return element.matches(':popover-open') && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
    }));
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Editar');
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Activar');
    if (evidence && device === 'desktop') await page.screenshot({ path: resolve(evidence, 'techniques-menu.png') });
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate((element) => document.activeElement === element));
    await trigger.click();
    await menu.waitFor();
    await page.getByRole('heading', { name: title, exact: true }).click();
    await menu.waitFor({ state: 'hidden' });

    const create = page.getByRole('button', { name: 'Nueva técnica' });
    await create.click();
    const drawer = page.getByRole('dialog', { name: 'Nueva técnica' });
    await drawer.getByText('Configuración de producción').waitFor();
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-drawer-focus'));
    const drawerBounds = await drawer.boundingBox();
    assert.ok(drawerBounds.x >= 0 && drawerBounds.width <= width && drawerBounds.height <= height);
    if (evidence && device !== 'tablet') await page.screenshot({ path: resolve(evidence, `techniques-drawer-${device}.png`) });
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert.ok(await create.evaluate((element) => document.activeElement === element));
    assert.ok(await page.evaluate(() => {
      const main = document.querySelector('main');
      main.scrollTop = main.scrollHeight;
      const pager = document.querySelector('[aria-label="Paginación de técnicas"]').getBoundingClientRect();
      return pager.top >= main.getBoundingClientRect().top && pager.bottom <
        document.querySelector('cx-bottom-navigation nav').getBoundingClientRect().top;
    }));
    if (evidence && device === 'mobile') {
      await page.screenshot({ path: resolve(evidence, 'techniques-mobile-pagination.png') });
    }
  }
}

async function main() {
  if (evidence) await mkdir(evidence, { recursive: true });
  await db.connect();
  let browser;
  try {
    const { rows: [tenant] } = await db.query('INSERT INTO tenants (slug, name, status) VALUES ($1, $2, $3) RETURNING id',
      [`crx016-browser-${randomUUID()}`, 'Catálogo de verificación', 'ACTIVE']);
    tenantId = tenant.id;
    const owner = await createUser('OWNER');
    const member = await createUser('MEMBER');
    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await login(page, owner);
    await openSetting(page, 'Técnicas de personalización');
    await page.waitForURL(`**${route}`);
    await page.getByText('Aún no hay técnicas').waitFor();

    await page.getByRole('button', { name: 'Nueva técnica' }).click();
    const createDialog = page.getByRole('dialog', { name: 'Nueva técnica' });
    const createName = createDialog.getByLabel('Nombre de la técnica *', { exact: true });
    const createCode = createDialog.getByLabel('Código *', { exact: true });
    await createName.fill('   ');
    await createDialog.getByRole('button', { name: 'Guardar técnica' }).click();
    await createDialog.getByRole('alert').getByText(/Completa el nombre y el código/).waitFor();
    assert.equal(await createName.getAttribute('aria-invalid'), 'true');
    await createName.fill('  DTF   textil  ');
    await createCode.fill(' dtf  tx ');
    await createDialog.getByLabel('Descripción', { exact: true }).fill('Transferencia sobre tela.');
    const endpoint = '**/api/tenants/active/catalogs/personalization-techniques';
    let posts = 0;
    page.on('request', (req) => { if (req.url().endsWith('/personalization-techniques') && req.method() === 'POST') posts++; });
    await createDialog.locator('form').evaluate((form) => { form.requestSubmit(); form.requestSubmit(); });
    await createDialog.waitFor({ state: 'hidden' });
    await techniqueRow(page, 'DTF textil').getByText('DTF TX', { exact: true }).waitFor();
    assert.equal(posts, 1);
    await page.getByRole('status').getByText('Técnica guardada.').waitFor();

    await page.getByRole('button', { name: 'Nueva técnica' }).click();
    await createName.fill('Otra técnica');
    await createCode.fill('dtf tx');
    await createDialog.getByRole('button', { name: 'Guardar técnica' }).click();
    await createDialog.getByRole('alert').getByText(/con ese código/).waitFor();
    await createDialog.getByRole('button', { name: 'Cancelar' }).click();

    await selectAction(page, 'DTF textil', 'Editar');
    const edit = page.getByRole('dialog', { name: 'Editar técnica' });
    await edit.getByLabel('Descripción', { exact: true }).fill('Transferencia compatible con algodón.');
    await edit.getByRole('combobox', { name: 'Estado', exact: true }).selectOption('false');
    await edit.getByRole('button', { name: 'Guardar técnica' }).click();
    const deactivate = page.getByRole('dialog', { name: 'Desactivar DTF textil' });
    await deactivate.getByRole('button', { name: 'Volver a editar' }).click();
    assert.equal(await edit.getByLabel('Descripción', { exact: true }).inputValue(), 'Transferencia compatible con algodón.');
    await edit.getByRole('combobox', { name: 'Estado', exact: true }).selectOption('true');
    await saveTechnique(edit);
    await techniqueRow(page, 'DTF textil').getByText('Transferencia compatible con algodón.').waitFor();
    await selectAction(page, 'DTF textil', 'Desactivar');
    await deactivate.getByRole('button', { name: 'Cancelar' }).click();
    await techniqueRow(page, 'DTF textil').getByText('Activo', { exact: true }).waitFor();
    await selectAction(page, 'DTF textil', 'Desactivar');
    if (evidence) await page.screenshot({ path: resolve(evidence, 'techniques-confirmation.png') });
    await deactivate.getByRole('button', { name: 'Desactivar', exact: true }).click();
    await techniqueRow(page, 'DTF textil').getByText('Inactivo', { exact: true }).waitFor();
    const filter = page.getByRole('combobox', { name: 'Filtrar por estado' });
    await filter.selectOption('inactive');
    const pager = page.getByRole('navigation', { name: 'Paginación de técnicas' });
    await pager.getByText('1 de 1 técnica', { exact: true }).waitFor();
    await selectAction(page, 'DTF textil', 'Activar');
    await page.getByRole('dialog', { name: 'Activar DTF textil' }).getByRole('button', { name: 'Activar', exact: true }).click();
    await page.getByText('No hay técnicas que coincidan').waitFor();

    await db.query(`
      INSERT INTO personalization_techniques ("tenantId", name, code, description, "isActive")
      SELECT $1, 'Bordado ' || lpad(n::text, 2, '0'), 'BOR-' || lpad(n::text, 2, '0'),
        'Personalización de prendas con hilo.', n % 2 = 0
      FROM generate_series(1, 23) AS fixture(n)
    `, [tenantId]);
    await page.reload();
    await pager.getByText('1–10 de 24 técnicas', { exact: true }).waitFor();
    const next = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith('/personalization-techniques') && url.searchParams.get('page') === '2' && response.ok();
    });
    await pager.getByRole('button', { name: 'Página siguiente' }).click();
    assert.equal((await (await next).json()).items.length, 10);
    await pager.getByText('11–20 de 24 técnicas', { exact: true }).waitFor();
    await filter.selectOption('inactive');
    await pager.getByText('1–10 de 12 técnicas', { exact: true }).waitFor();
    await pager.getByRole('button', { name: 'Página siguiente' }).click();
    await pager.getByText('11–12 de 12 técnicas', { exact: true }).waitFor();
    const search = page.getByRole('searchbox', { name: 'Buscar técnica' });
    await search.fill('bor-01');
    await pager.getByText('1 de 1 técnica', { exact: true }).waitFor();
    await techniqueRow(page, 'Bordado 01').waitFor();
    assert.deepEqual(await page.getByRole('region', { name: 'Resumen del catálogo de técnicas' }).locator('strong').allTextContents(), ['24', '12', '12']);

    await page.route(`${endpoint}?*`, (request) => request.fulfill({ status: 500, body: '{}' }), { times: 1 });
    await search.clear();
    await page.getByText('No se pudo mostrar el catálogo').waitFor();
    await page.getByRole('button', { name: 'Volver a intentar' }).click();
    await pager.getByText('1–10 de 12 técnicas', { exact: true }).waitFor();
    await filter.selectOption('');
    await pager.getByRole('combobox', { name: 'Por página' }).selectOption('20');
    await pager.getByText('1–20 de 24 técnicas', { exact: true }).waitFor();
    await pager.getByRole('combobox', { name: 'Por página' }).selectOption('50');
    await pager.getByText('1–24 de 24 técnicas', { exact: true }).waitFor();
    await verifyResponsive(page);

    const memberPage = await browser.newPage();
    await login(memberPage, member);
    await memberPage.goto(`${app}${route}`);
    await memberPage.getByRole('searchbox', { name: 'Buscar técnica' }).fill('DTF');
    await techniqueRow(memberPage, 'DTF textil').waitFor();
    assert.equal(await memberPage.getByRole('button', { name: 'Nueva técnica' }).count(), 0);
    assert.equal(await memberPage.getByRole('columnheader', { name: 'Acciones' }).count(), 0);
    assert.deepEqual(errors, []);
    console.log('CRX-016 Chromium: alta, edición, confirmaciones, teclado, paginación, permisos y tres resoluciones.');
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
