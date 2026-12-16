const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { chromium } = require('playwright');

const requireBackend = createRequire(resolve(__dirname, '../../back/package.json'));
const { Client } = requireBackend('pg');
const { hash } = requireBackend('bcrypt');
const app = process.env.CREATIX_APP_URL ?? 'http://localhost:4200';
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });
const row = (page, name) => page.getByRole('row').filter({
  has: page.getByRole('rowheader', { name, exact: true }),
});

async function openSetting(page, label) {
  await button(page, 'Configuración').click();
  await page.getByRole('searchbox', { name: 'Buscar configuraciones' }).fill(label);
  await page.getByRole('link').filter({ has: page.getByText(label, { exact: true }) }).click();
}

async function action(page, item, name) {
  await button(row(page, item), `Acciones de ${item}`).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

async function withCatalogBrowser({ catalog, path, title, settingLabel = title }, run) {
  const db = new Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? '5433'),
    database: process.env.DB_DATABASE ?? 'creatix',
    user: process.env.DB_USERNAME ?? 'creatix',
    password: process.env.DB_PASSWORD,
  });
  await db.connect();
  let browser;
  let tenantId;
  const users = [];
  const password = randomUUID();
  try {
    const { rows: [tenant] } = await db.query(
      'INSERT INTO tenants (slug, name, status) VALUES ($1, $2, $3) RETURNING id',
      [`${catalog}-browser-${randomUUID()}`, `${title} de verificación`, 'ACTIVE'],
    );
    tenantId = tenant.id;
    async function login(role) {
      const email = `${randomUUID()}@${catalog}.test`;
      const { rows: [user] } = await db.query(
        'INSERT INTO users (email, "passwordHash", "firstName") VALUES ($1, $2, $3) RETURNING id',
        [email, await hash(password, 10), role],
      );
      users.push(user.id);
      await db.query(
        'INSERT INTO tenant_memberships ("tenantId", "userId", role) VALUES ($1, $2, $3)', [tenantId, user.id, role],
      );
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      await page.goto(`${app}/login`);
      await page.locator('input[type=email]').fill(email);
      await page.locator('input[type=password]').fill(password);
      await button(page, 'Iniciar sesión').click();
      await page.waitForURL('**/dashboard');
      if (path) {
        await openSetting(page, settingLabel);
        await page.waitForURL(`**${path}`);
        await page.getByRole('heading', { name: title, exact: true }).waitFor();
      }
      return page;
    }
    browser = await chromium.launch({ channel: process.env.CREATIX_CHROMIUM_CHANNEL });
    await run({ db, tenantId, login });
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

async function verifyCatalogLayout(page, createLabel, paginationLabel) {
  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const create = button(page, createLabel);
    await create.click();
    const drawer = dialog(page, createLabel);
    await page.waitForFunction(() => document.activeElement?.getAttribute('formControlName') === 'code');
    assert.equal((await drawer.boundingBox()).width, Math.min(460, width));
    const footer = drawer.locator('footer');
    const bounds = await footer.boundingBox();
    assert.equal(bounds.y + bounds.height, height);
    await drawer.locator('textarea').evaluate((element) => { element.style.height = '650px'; });
    assert.ok(await drawer.locator('.body').evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return element.scrollTop > 0;
    }));
    assert.deepEqual(await footer.boundingBox(), bounds);
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert.ok(await create.evaluate((element) => element === document.activeElement));
    await page.getByRole('navigation', { name: paginationLabel }).scrollIntoViewIfNeeded();
    const layout = await page.evaluate(() => {
      const main = document.querySelector('main');
      main.scrollTop = main.scrollHeight;
      return {
        width: document.documentElement.scrollWidth,
        navTop: document.querySelector('cx-bottom-navigation nav').getBoundingClientRect().top,
        pagerBottom: main.querySelector('cx-pagination nav').getBoundingClientRect().bottom,
        cards: [...document.querySelectorAll('.stats article')].map((card) => card.clientHeight),
      };
    });
    assert.equal(layout.width, width);
    assert.ok(layout.pagerBottom < layout.navTop);
    assert.equal(new Set(layout.cards).size, 1);
  }
}

module.exports = { action, button, dialog, openSetting, row, verifyCatalogLayout, withCatalogBrowser };
