const assert = require('node:assert/strict');
const { action, button, dialog, withCatalogBrowser } = require('./catalog-browser-fixtures.cjs');

withCatalogBrowser({ catalog: 'product-configuration', path: '/productos', title: 'Productos' }, async ({ db, tenantId, login }) => {
  const owner = await login('OWNER');
  const errors = [];
  owner.on('pageerror', (error) => errors.push(error.message));
  const { rows: [meter] } = await db.query("SELECT id FROM units_of_measure WHERE code = 'M' AND origin = 'STANDARD'");
  const { rows: [centimeter] } = await db.query("SELECT id FROM units_of_measure WHERE code = 'CM' AND origin = 'STANDARD'");
  const { rows: [attribute] } = await db.query(`
    INSERT INTO product_attributes ("tenantId", name, code, type, "generatesVariants")
    VALUES ($1, 'Talla', 'TALLA', 'SELECT', true) RETURNING id
  `, [tenantId]);
  await db.query(`
    INSERT INTO product_attribute_values ("tenantId", "attributeId", name, code, "displayOrder")
    VALUES ($1, $2, 'Grande', 'GRANDE', 1)
  `, [tenantId, attribute.id]);
  const { rows: [location] } = await db.query(`
    INSERT INTO customization_locations ("tenantId", name, code) VALUES ($1, 'Frente', 'FRENTE') RETURNING id
  `, [tenantId]);
  const { rows: [technique] } = await db.query(`
    INSERT INTO personalization_techniques ("tenantId", name, code) VALUES ($1, 'Vinil', 'VINIL') RETURNING id
  `, [tenantId]);

  await button(owner, 'Nuevo producto').click();
  const create = dialog(owner, 'Nuevo producto');
  await create.getByLabel('Código *').fill('OLA-2');
  await create.getByLabel('Nombre *').fill('Producto configurable');
  await create.getByLabel('Unidad base *').selectOption(meter.id);
  await button(create, 'Guardar').click();
  await create.waitFor({ state: 'hidden' });
  await action(owner, 'Producto configurable', 'Ver ficha');
  await owner.waitForURL('**/productos/*/general');
  const detail = owner.url().replace(/general$/, '');
  const tab = (page, name) => page.getByRole('navigation', { name: 'Secciones de la ficha' }).getByRole('link', { name, exact: true });

  await tab(owner, 'Atributos').click();
  await button(owner, 'Agregar atributo').click();
  const addAttribute = dialog(owner, 'Agregar atributo');
  await addAttribute.getByLabel('Atributo', { exact: true }).selectOption(attribute.id);
  await addAttribute.getByLabel('Finalidad').selectOption('VARIANT');
  await addAttribute.getByLabel('Valores permitidos').selectOption({ label: 'Grande' });
  await button(addAttribute, 'Guardar').click();
  await addAttribute.waitFor({ state: 'hidden' });
  await owner.getByRole('cell', { name: 'Grande', exact: true }).waitFor();
  await action(owner, 'Talla', 'Editar');
  const editAttribute = dialog(owner, 'Editar atributo');
  await editAttribute.getByLabel('Finalidad').selectOption('DESCRIPTIVE');
  const discard = owner.waitForEvent('dialog').then(async (confirmation) => {
    assert.match(confirmation.message(), /Descartar/);
    await confirmation.dismiss();
  });
  await owner.keyboard.press('Escape');
  await discard;
  assert.equal(await editAttribute.getByLabel('Finalidad').inputValue(), 'DESCRIPTIVE');
  await button(editAttribute, 'Guardar').click();
  await editAttribute.waitFor({ state: 'hidden' });
  await owner.getByRole('cell', { name: 'Descriptivo', exact: true }).waitFor();

  await tab(owner, 'Personalización').click();
  await button(owner, 'Agregar asociación').click();
  const addPair = dialog(owner, 'Agregar asociación');
  await addPair.getByLabel('Ubicación').selectOption(location.id);
  await addPair.getByLabel('Técnica').selectOption(technique.id);
  await button(addPair, 'Guardar').click();
  await addPair.waitFor({ state: 'hidden' });
  await button(owner, 'Acciones de Frente / Vinil').click();
  await owner.getByRole('menuitem', { name: 'Desactivar', exact: true }).click();
  await button(dialog(owner, 'Desactivar Frente / Vinil'), 'Desactivar').click();
  await owner.getByRole('cell', { name: 'Inactivo', exact: true }).waitFor();

  await tab(owner, 'Unidades').click();
  await button(owner, 'Agregar equivalencia').click();
  const addUnit = dialog(owner, 'Agregar equivalencia');
  await addUnit.getByLabel('Unidad alternativa', { exact: true }).selectOption(centimeter.id);
  await addUnit.getByLabel('Uso', { exact: true }).selectOption('CONSUMPTION');
  await button(addUnit, 'Guardar').click();
  await addUnit.waitFor({ state: 'hidden' });
  await owner.getByRole('cell', { name: '0.01', exact: true }).waitFor();
  await button(owner, 'Acciones de Centímetro / Consumo').click();
  await owner.getByRole('menuitem', { name: 'Probar equivalencia', exact: true }).click();
  const preview = dialog(owner, 'Probar equivalencia');
  await preview.getByLabel('Cantidad en Centímetro').fill('2,5');
  await button(preview, 'Calcular').click();
  await preview.getByText('0.025', { exact: true }).waitFor();
  await button(preview, 'Cerrar').last().click();

  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844]]) {
    await owner.setViewportSize({ width, height });
    for (const [name, label] of [
      ['Atributos', 'Agregar atributo'], ['Personalización', 'Agregar asociación'], ['Unidades', 'Agregar equivalencia'],
    ]) {
      await tab(owner, name).click();
      await owner.getByRole('heading', { name, exact: true }).waitFor();
      await button(owner, label).click();
      const drawer = dialog(owner, label);
      await drawer.getByRole('combobox').first().waitFor();
      const panel = await drawer.boundingBox();
      const footer = await drawer.locator('footer').boundingBox();
      assert.equal(panel.width, Math.min(460, width));
      assert.equal(footer.y + footer.height, height);
      await owner.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
      assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth), width);
    }
  }

  const member = await login('MEMBER');
  for (const [path, title, label] of [
    ['atributos', 'Atributos', 'Agregar atributo'],
    ['personalizacion', 'Personalización', 'Agregar asociación'],
    ['unidades', 'Unidades', 'Agregar equivalencia'],
  ]) {
    await member.goto(detail + path);
    await member.getByRole('heading', { name: title, exact: true }).waitFor();
    await member.getByRole('table', { name: title, exact: true }).waitFor();
    assert.equal(await button(member, label).count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log('Ola 2: Atributos, Personalización y Unidades con API real, roles y tres resoluciones.');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
