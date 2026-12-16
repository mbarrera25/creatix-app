const assert = require('node:assert/strict');
const { action, button, dialog, withCatalogBrowser } = require('./catalog-browser-fixtures.cjs');

const app = process.env.CREATIX_APP_URL ?? 'http://localhost:4200';
const imageFixture = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGElEQVQokWNoYGggCTGMamAYDaWG4Zo0ABoIABDA3qs/AAAAAElFTkSuQmCC',
  'base64',
);
const tabs = [
  ['sku-codigos', 'SKU y códigos', 'SKU y códigos de barras'],
  ['imagenes', 'Imágenes', 'Imágenes'],
  ['componentes', 'Componentes', 'Componentes'],
];
const tabNavigation = (page) => page.getByRole('navigation', { name: 'Secciones de la ficha' });
const tab = (page, name) => tabNavigation(page).getByRole('link', { name, exact: true });

async function createProduct(page, code, name, type, unitId) {
  await button(page, 'Nuevo producto').click();
  const drawer = dialog(page, 'Nuevo producto');
  await drawer.getByLabel('Código *').fill(code);
  await drawer.getByLabel('Nombre *').fill(name);
  await drawer.getByLabel('Tipo', { exact: true }).selectOption(type);
  await drawer.getByLabel('Unidad base *').selectOption(unitId);
  await button(drawer, 'Guardar').click();
  await drawer.waitFor({ state: 'hidden' });
  await page.getByRole('rowheader', { name, exact: true }).waitFor();
}

withCatalogBrowser({ catalog: 'product-wave-4', path: '/productos', title: 'Productos' }, async ({ db, login }) => {
  const owner = await login('OWNER');
  const errors = [];
  owner.on('pageerror', (error) => errors.push(error.message));
  const { rows: [unit] } = await db.query("SELECT id FROM units_of_measure WHERE origin = 'STANDARD' AND code = 'UD'");

  await createProduct(owner, 'OLA4-BOLSA', 'Bolsa de regalo', 'BASE', unit.id);
  await createProduct(owner, 'OLA4-KIT', 'Kit de regalo', 'KIT', unit.id);
  await action(owner, 'Kit de regalo', 'Ver ficha');
  await owner.waitForURL('**/productos/*/general');
  const detail = new URL(owner.url()).pathname.replace(/general$/, '');

  await tab(owner, 'SKU y códigos').click();
  await button(owner, 'Generar SKU faltantes').click();
  const generation = dialog(owner, 'Generar SKU faltantes');
  await generation.getByRole('textbox', { name: /Prefijo/ }).fill(' edición 4 ');
  await button(generation, 'Ver vista previa').click();
  const selection = generation.getByRole('checkbox', { name: /EDICION-4/ });
  await selection.check();
  await button(generation, 'Generar seleccionados (1)').click();
  await generation.waitFor({ state: 'hidden' });
  await owner.getByRole('cell', { name: 'EDICION-4', exact: true }).waitFor();
  await action(owner, 'Variante predeterminada', 'Editar identificadores');
  const identifiers = dialog(owner, 'Editar identificadores de Variante predeterminada');
  await identifiers.getByRole('textbox', { name: /Código de barras/ }).fill('000420');
  await button(identifiers, 'Guardar identificadores').click();
  await identifiers.waitFor({ state: 'hidden' });
  await owner.getByRole('searchbox', { name: 'Buscar identificadores' }).fill('000420');
  await owner.getByRole('cell', { name: '000420', exact: true }).waitFor();

  await tab(owner, 'Imágenes').click();
  await owner.getByText('Sin imagen de producto', { exact: true }).waitFor();
  await button(owner, 'Agregar imagen').click();
  const image = dialog(owner, 'Agregar imagen');
  await image.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Portada violeta');
  await image.getByRole('checkbox', { name: 'Imagen principal' }).check();
  await image.locator('input[type="file"]').setInputFiles({ name: 'portada.png', mimeType: 'image/png', buffer: imageFixture });
  await button(image, 'Guardar imagen').click();
  await image.waitFor({ state: 'hidden' });
  const cover = owner.getByRole('img', { name: 'Portada violeta', exact: true });
  await cover.waitFor();
  await owner.waitForFunction(() => document.querySelector('img[alt="Portada violeta"]')?.naturalWidth === 16);
  await owner.getByRole('rowheader', { name: 'Portada violeta', exact: true }).waitFor();

  await button(owner, 'Agregar imagen').click();
  await image.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Foto de variante');
  await image.getByRole('combobox', { name: 'Ámbito', exact: true }).selectOption('variant');
  await image.getByRole('combobox', { name: 'Variante', exact: true }).selectOption({ label: 'Variante predeterminada' });
  await image.locator('input[type="file"]').setInputFiles({ name: 'variante.png', mimeType: 'image/png', buffer: imageFixture });
  await button(image, 'Guardar imagen').click();
  await image.waitFor({ state: 'hidden' });
  await action(owner, 'Foto de variante', 'Editar imagen');
  const editImage = dialog(owner, 'Editar imagen');
  const variant = editImage.getByRole('combobox', { name: 'Variante', exact: true });
  await variant.locator('option:checked').filter({ hasText: 'Variante predeterminada' }).waitFor({ state: 'attached' });
  await editImage.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Vista de variante');
  await button(editImage, 'Guardar imagen').click();
  await editImage.waitFor({ state: 'hidden' });
  await owner.getByRole('rowheader', { name: 'Vista de variante', exact: true }).waitFor();
  assert.ok(await cover.isVisible());

  await tab(owner, 'Componentes').click();
  await button(owner, 'Agregar componente').click();
  const component = dialog(owner, 'Agregar componente');
  await component.getByRole('combobox', { name: 'Producto del componente', exact: true })
    .selectOption({ label: 'Bolsa de regalo · OLA4-BOLSA' });
  await component.getByRole('textbox', { name: 'Cantidad', exact: true }).fill('2,50');
  await component.getByRole('combobox', { name: 'Unidad', exact: true }).selectOption(unit.id);
  await button(component, 'Guardar componente').click();
  await component.waitFor({ state: 'hidden' });
  await owner.getByRole('table').getByText('Bolsa de regalo', { exact: true }).waitFor();

  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
    await owner.setViewportSize({ width, height });
    await owner.goto(app + detail + 'componentes');
    for (const [path, label, title] of [...tabs].reverse()) {
      if (path !== 'componentes') await tab(owner, label).click();
      await owner.waitForURL(`**${detail}${path}`);
      await owner.getByRole('heading', { name: title, exact: true }).waitFor();
      await owner.waitForFunction(({ label }) => {
        const sections = document.querySelector('nav[aria-label="Secciones de la ficha"]');
        const active = sections?.querySelector('a[aria-current="page"]');
        if (active?.textContent?.trim() !== label) return false;
        const viewport = sections.getBoundingClientRect();
        const bounds = active.getBoundingClientRect();
        return bounds.left >= viewport.left - 1 && bounds.right <= viewport.right + 1;
      }, { label });
      assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth), width);
    }
  }

  const member = await login('MEMBER');
  for (const [path, , title] of tabs) {
    await member.goto(app + detail + path);
    await member.getByRole('heading', { name: title, exact: true }).waitFor();
    await member.getByRole('table').waitFor();
    assert.equal(await button(member, 'Generar SKU faltantes').count(), 0);
    assert.equal(await button(member, 'Agregar imagen').count(), 0);
    assert.equal(await button(member, 'Agregar componente').count(), 0);
  }
  await member.goto(app + detail + 'imagenes');
  await button(member, 'Acciones de Portada violeta').click();
  await member.getByRole('menuitem', { name: 'Ver imagen', exact: true }).waitFor();
  assert.equal(await member.getByRole('menuitem', { name: 'Quitar imagen', exact: true }).count(), 0);
  await member.keyboard.press('Escape');

  await tab(owner, 'Imágenes').click();
  await action(owner, 'Portada violeta', 'Quitar imagen');
  const remove = dialog(owner, 'Quitar imagen');
  await button(remove, 'Quitar imagen').click();
  await remove.waitFor({ state: 'hidden' });
  await owner.getByText('Sin imagen de producto', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('Ola 4: generación y edición de SKU, carga y retiro de imagen, componentes, navegación directa, permisos y tres resoluciones.');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
