const assert = require('node:assert/strict');
const { action, button, dialog, withCatalogBrowser } = require('./catalog-browser-fixtures.cjs');

withCatalogBrowser({ catalog: 'product-variants-dimensions', path: '/productos', title: 'Productos' }, async ({ db, tenantId, login }) => {
  const owner = await login('OWNER');
  const errors = [];
  owner.on('pageerror', (error) => errors.push(error.message));
  const { rows: [unit] } = await db.query("SELECT id FROM units_of_measure WHERE origin = 'STANDARD' AND code = 'UD'");
  const { rows: [centimeter] } = await db.query("SELECT id FROM units_of_measure WHERE origin = 'STANDARD' AND code = 'CM'");
  const { rows: [attribute] } = await db.query(`
    INSERT INTO product_attributes ("tenantId", name, code, type, "generatesVariants")
    VALUES ($1, 'Color', 'COLOR', 'COLOR', true) RETURNING id
  `, [tenantId]);
  await db.query(`
    INSERT INTO product_colors ("tenantId", name, code, type, tones) VALUES
      ($1, 'Negro', 'NEGRO', 'SOLID', '["#000000"]'),
      ($1, 'Rojo', 'ROJO', 'SOLID', '["#BB2222"]'),
      ($1, 'Vinotinto', 'VINOTINTO', 'SOLID', '["#701832"]')
  `, [tenantId]);
  const { rows: [location] } = await db.query(`
    INSERT INTO customization_locations ("tenantId", name, code) VALUES ($1, 'Frente', 'FRENTE') RETURNING id
  `, [tenantId]);
  const { rows: [technique] } = await db.query(`
    INSERT INTO personalization_techniques ("tenantId", name, code) VALUES ($1, 'Bordado', 'BORDADO') RETURNING id
  `, [tenantId]);

  await button(owner, 'Nuevo producto').click();
  const create = dialog(owner, 'Nuevo producto');
  await create.getByLabel('Código *').fill('OLA-3');
  await create.getByLabel('Nombre *').fill('Corbata');
  await create.getByLabel('Unidad base *').selectOption(unit.id);
  await button(create, 'Guardar').click();
  await create.waitFor({ state: 'hidden' });
  await action(owner, 'Corbata', 'Ver ficha');
  await owner.waitForURL('**/productos/*/general');
  const detail = owner.url().replace(/general$/, '');
  const tab = (page, name) => page.getByRole('navigation', { name: 'Secciones de la ficha' }).getByRole('link', { name, exact: true });
  await tab(owner, 'Atributos').click();
  await button(owner, 'Agregar atributo').click();
  const assign = dialog(owner, 'Agregar atributo');
  await assign.getByLabel('Atributo', { exact: true }).selectOption(attribute.id);
  await assign.getByLabel('Finalidad').selectOption('VARIANT');
  await assign.getByLabel('Valores permitidos').selectOption([{ label: 'Negro' }, { label: 'Rojo' }, { label: 'Vinotinto' }]);
  await button(assign, 'Guardar').click();
  await assign.waitFor({ state: 'hidden' });

  await tab(owner, 'Variantes').click();
  await owner.getByText('Producto simple', { exact: true }).waitFor();
  await button(owner, 'Generar variantes').click();
  const generate = dialog(owner, 'Generar variantes');
  await generate.getByLabel('Negro', { exact: true }).check();
  await generate.getByLabel('Rojo', { exact: true }).check();
  await button(generate, 'Crear seleccionadas (2)').click();
  await generate.waitFor({ state: 'hidden' });
  await owner.getByText('Producto con variantes', { exact: true }).waitFor();
  await owner.getByRole('rowheader', { name: 'Negro', exact: true }).waitFor();
  await owner.getByRole('rowheader', { name: 'Rojo', exact: true }).waitFor();
  assert.equal(await owner.getByRole('rowheader', { name: 'Vinotinto', exact: true }).count(), 0);
  await button(owner, 'Nueva variante').click();
  const manual = dialog(owner, 'Nueva variante');
  await manual.getByLabel('Color', { exact: true }).selectOption({ label: 'Vinotinto' });
  await button(manual, 'Guardar variante').click();
  await manual.waitFor({ state: 'hidden' });
  await owner.getByRole('rowheader', { name: 'Vinotinto', exact: true }).waitFor();
  for (const color of ['Negro', 'Rojo', 'Vinotinto']) {
    await action(owner, color, 'Desactivar');
    const confirm = dialog(owner, 'Desactivar ' + color);
    await button(confirm, 'Desactivar').click();
    await confirm.waitFor({ state: 'hidden' });
    await owner.getByRole('row').filter({ hasText: color }).getByText('Inactiva', { exact: true }).waitFor();
  }
  await owner.getByText('Producto simple', { exact: true }).waitFor();

  await tab(owner, 'Personalización').click();
  await button(owner, 'Agregar asociación').click();
  const add = dialog(owner, 'Agregar asociación');
  await add.getByLabel('Ubicación').selectOption(location.id);
  await add.getByLabel('Técnica').selectOption(technique.id);
  await button(add, 'Guardar').click();
  await add.waitFor({ state: 'hidden' });
  await tab(owner, 'Dimensiones').click();
  await action(owner, 'Frente / Bordado', 'Configurar restricciones');
  const dimensions = dialog(owner, 'Configurar restricciones');
  await dimensions.getByLabel('Ancho mínimo', { exact: true }).fill('9');
  await dimensions.getByLabel('Ancho máximo', { exact: true }).fill('8');
  await dimensions.getByLabel('Unidad de longitud').selectOption(centimeter.id);
  await button(dimensions, 'Guardar').click();
  await dimensions.getByRole('alert').filter({ hasText: 'El mínimo debe ser menor o igual al máximo.' }).waitFor();
  await dimensions.getByLabel('Ancho mínimo', { exact: true }).fill('1,25');
  await dimensions.getByLabel('Notas').fill('Área frontal');
  await button(dimensions, 'Guardar').click();
  await dimensions.waitFor({ state: 'hidden' });
  await owner.getByRole('cell', { name: '1.25', exact: true }).waitFor();
  await owner.getByRole('cell', { name: 'Área frontal', exact: true }).waitFor();

  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
    await owner.setViewportSize({ width, height });
    await tab(owner, 'Dimensiones').click();
    await action(owner, 'Frente / Bordado', 'Configurar restricciones');
    await dimensions.getByLabel('Ancho mínimo', { exact: true }).waitFor();
    assert.equal((await dimensions.boundingBox()).width, Math.min(460, width));
    const footer = await dimensions.locator('footer').boundingBox();
    assert.equal(footer.y + footer.height, height);
    await owner.keyboard.press('Escape');
    await dimensions.waitFor({ state: 'hidden' });
    await tab(owner, 'Variantes').click();
    await button(owner, 'Nueva variante').click();
    await manual.getByLabel('Color', { exact: true }).waitFor();
    assert.equal((await manual.boundingBox()).width, Math.min(460, width));
    await owner.keyboard.press('Escape');
    await manual.waitFor({ state: 'hidden' });
    assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth), width);
  }

  const member = await login('MEMBER');
  await member.goto(detail + 'variantes');
  await member.getByRole('rowheader', { name: 'Rojo', exact: true }).waitFor();
  assert.equal(await button(member, 'Nueva variante').count(), 0);
  await member.goto(detail + 'dimensiones');
  await member.getByRole('cell', { name: 'Área frontal', exact: true }).waitFor();
  assert.equal(await button(member, 'Acciones de Frente / Bordado').count(), 0);
  assert.deepEqual(errors, []);
  console.log('Ola 3: variantes de una corbata, generación parcial, regreso a simple, dimensiones, lectura por rol y tres resoluciones.');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
