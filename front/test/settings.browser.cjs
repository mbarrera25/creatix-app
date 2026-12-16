const assert = require('node:assert/strict');
const { join } = require('node:path');
const { button, withCatalogBrowser } = require('./catalog-browser-fixtures.cjs');

const catalog = '/configuracion/catalogos';
const directory = {
  Empresa: ['/mi-empresa', '/sucursales'],
  Seguridad: ['/usuarios', '/roles-permisos', '/auditoria'],
  Catálogos: [
    '/productos', `${catalog}/productos/categorias`, `${catalog}/productos/atributos`, `${catalog}/productos/colores`,
    `${catalog}/productos/atributos/valores`, `${catalog}/produccion/unidades-de-medida`,
  ],
  Personalización: [`${catalog}/produccion/tecnicas-de-personalizacion`, `${catalog}/ubicaciones-de-personalizacion`],
  Finanzas: [`${catalog}/monedas`, `${catalog}/tasas-de-cambio`],
  Comercial: [`${catalog}/modalidades-de-entrega`, `${catalog}/canales-de-venta`, `${catalog}/motivos-de-cancelacion-y-devolucion`],
  'Plantillas empresariales': [`${catalog}/plantillas-empresariales`],
  'Mi cuenta': ['/perfil'],
};

async function openDirectory(page) {
  await button(page, 'Configuración').click();
  const settings = page.locator('app-settings');
  await settings.getByRole('heading', { name: 'Configuración', exact: true }).waitFor();
  return settings;
}

function searchBox(settings) {
  return settings.getByRole('searchbox', { name: 'Buscar configuraciones' });
}

async function checkBottom(page, width) {
  const layout = await page.evaluate(async () => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise(requestAnimationFrame);
    return {
      documentWidth: document.documentElement.scrollWidth,
      contentBottom: document.querySelector('app-settings').getBoundingClientRect().bottom,
      navTop: document.querySelector('cx-bottom-navigation nav').getBoundingClientRect().top,
    };
  });
  assert.equal(layout.documentWidth, width);
  assert.ok(layout.contentBottom <= layout.navTop, JSON.stringify(layout));
}

withCatalogBrowser({ catalog: 'settings', title: 'Configuración' }, async ({ login }) => {
  const owner = await login('OWNER');
  const errors = [];
  owner.on('pageerror', error => errors.push(error.message));
  const settings = await openDirectory(owner);
  const groupNav = settings.getByRole('navigation', { name: 'Grupos de configuración' });
  const links = settings.locator('cx-settings-card a:visible');
  const search = searchBox(settings);

  for (const [name, expected] of Object.entries(directory)) {
    const select = button(groupNav, name);
    await select.focus();
    await owner.keyboard.press('Enter');
    await owner.waitForFunction(label => Array.from(document.querySelectorAll('.groups button')).some(
      item => item.textContent.trim() === label && item.getAttribute('aria-pressed') === 'true',
    ), name);
    assert.deepEqual(await links.evaluateAll(cards => cards.map(card => card.getAttribute('href'))), expected);
  }

  await button(groupNav, 'Catálogos').click();
  const heights = await links.evaluateAll(cards => cards.slice(0, 3).map(card => card.getBoundingClientRect().height));
  assert.equal(heights.length, 3);
  assert.equal(new Set(heights).size, 1);
  await checkBottom(owner, 1440);
  await search.fill('eMpReSa');
  const results = settings.locator('.result-group');
  await results.first().waitFor();
  assert.ok(await results.count() > 1);
  await search.fill('bCv tasAs');
  const rates = settings.getByRole('link', { name: /^Tasas de cambio/ });
  await rates.waitFor();
  assert.equal(await links.count(), 1);
  await rates.focus();
  await owner.keyboard.press('Enter');
  await owner.waitForURL(`**${catalog}/tasas-de-cambio`);
  await owner.getByRole('heading', { name: 'Tasas de cambio', exact: true }).waitFor();
  assert.equal(await owner.getByRole('dialog').count(), 0);
  await owner.goBack();
  await rates.waitFor();
  assert.equal(await search.inputValue(), 'bCv tasAs');
  await owner.goForward();
  await owner.waitForURL(`**${catalog}/tasas-de-cambio`);
  const breadcrumb = owner.getByRole('navigation', { name: 'Ruta de navegación', exact: true });
  await breadcrumb.getByRole('link', { name: 'Finanzas', exact: true }).click();
  await owner.waitForURL('**/configuracion?grupo=finanzas');
  assert.equal(await button(groupNav, 'Finanzas').getAttribute('aria-pressed'), 'true');
  await rates.click();
  await owner.waitForURL(`**${catalog}/tasas-de-cambio`);
  await breadcrumb.getByRole('link', { name: 'Configuración', exact: true }).click();
  await button(groupNav, 'Catálogos').waitFor();
  assert.equal(await search.inputValue(), '');
  await search.fill('bCv tasAs');
  await rates.click();
  await owner.setViewportSize({ width: 390, height: 844 });
  await breadcrumb.getByRole('link', { name: 'Volver a Finanzas', exact: true }).click();
  await owner.waitForURL('**/configuracion?grupo=finanzas');
  assert.equal(await settings.getByRole('button', { name: /^Configuración financiera/ }).getAttribute('aria-expanded'), 'true');
  await owner.setViewportSize({ width: 1440, height: 1000 });
  await button(groupNav, 'Catálogos').click();

  await search.fill('AUDITORIA');
  await settings.getByRole('link', { name: /^Auditoría/ }).waitFor();
  await search.fill('sin-coincidencias');
  await settings.getByText('No encontramos configuraciones', { exact: true }).waitFor();
  await search.clear();
  await settings.getByRole('link', { name: /^Categorías y subcategorías/ }).waitFor();

  const evidence = process.env.CREATIX_UI_EVIDENCE;
  if (evidence) await owner.screenshot({ path: join(evidence, 'settings-desktop.png') });
  for (const [width, height, surface] of [[768, 1024, 'tablet'], [390, 844, 'mobile'], [320, 740, 'narrow']]) {
    await owner.setViewportSize({ width, height });
    assert.ok(await groupNav.isHidden());
    const commercial = settings.getByRole('button', { name: /^Configuración comercial/ });
    const profile = settings.getByRole('button', { name: /^Mi cuenta/ });
    await commercial.click();
    assert.equal(await commercial.getAttribute('aria-expanded'), 'true');
    assert.match(await commercial.innerText(), /3 opciones/);
    await commercial.click();
    assert.equal(await commercial.getAttribute('aria-expanded'), 'false');
    await profile.click();
    const profileLink = settings.getByRole('link', { name: /^Perfil/ });
    await profileLink.waitFor();
    await checkBottom(owner, width);
    if (evidence) await owner.screenshot({ path: join(evidence, `settings-${surface}.png`), fullPage: true });
    await search.fill('envios');
    await settings.getByRole('link', { name: /^Modalidades de entrega/ }).waitFor();
    await search.clear();
  }
  await settings.getByRole('link', { name: /^Perfil/ }).click();
  await owner.waitForURL('**/perfil');
  await owner.setViewportSize({ width: 1440, height: 1000 });
  await openDirectory(owner);
  for (const [label, route] of [['Usuarios', '/usuarios'], ['Roles y permisos', '/roles-permisos']]) {
    await button(groupNav, 'Seguridad').click();
    await settings.getByRole('link', { name: new RegExp('^' + label) }).click();
    await owner.waitForURL('**' + route);
    await breadcrumb.getByRole('link', { name: 'Inicio', exact: true }).waitFor();
    assert.equal(await breadcrumb.locator('[aria-current=page]:visible').textContent(), label);
    await breadcrumb.getByRole('link', { name: 'Configuración', exact: true }).click();
    await owner.waitForURL('**/configuracion');
  }
  assert.deepEqual(errors, []);

  const admin = await openDirectory(await login('ADMIN'));
  await searchBox(admin).fill('Auditoría');
  await admin.getByRole('link', { name: /^Auditoría/ }).waitFor();

  const member = await openDirectory(await login('MEMBER'));
  await member.getByRole('link', { name: /^Categorías y subcategorías/ }).waitFor();
  for (const query of ['Auditoría', 'Usuarios']) {
    await searchBox(member).fill(query);
    await member.getByText('No encontramos configuraciones', { exact: true }).waitFor();
  }

  const viewerPage = await login('VIEWER');
  await viewerPage.route('**/api/tenants/active/permissions', route => route.abort(), { times: 1 });
  const viewer = await openDirectory(viewerPage);
  await viewer.getByRole('status').getByText('No se pudieron consultar los permisos', { exact: false }).waitFor();
  assert.equal(await viewer.locator('cx-settings-card a:visible').count(), 1);
  await button(viewer, 'Reintentar').click();
  const viewerNav = viewer.getByRole('navigation', { name: 'Grupos de configuración' });
  await button(viewerNav, 'Empresa').waitFor();
  assert.deepEqual(await viewerNav.getByRole('button').allTextContents().then(labels => labels.map(label => label.trim())), ['Empresa', 'Seguridad', 'Mi cuenta']);
  await button(viewerNav, 'Seguridad').click();
  await viewer.getByRole('link', { name: /^Roles y permisos/ }).waitFor();
  assert.equal(await viewer.locator('cx-settings-card a:visible').count(), 1);
  await searchBox(viewer).fill('categorias');
  await viewer.getByText('No encontramos configuraciones', { exact: true }).waitFor();
  console.log('Configuración: rutas, historial, búsqueda, permisos, teclado y cuatro tamaños de pantalla verificados.');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
