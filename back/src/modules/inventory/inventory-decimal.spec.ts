import { InventoryControl, ProductType } from '../products/product.entity';
import {
  computeAvailableQuantity,
  isInventoryControlled,
} from './inventory-balances.service';
import {
  addDecimals,
  formatScaledDecimal,
  isIntegerDecimal,
  isZeroDecimal,
  multiplyDecimalsExact,
  negateDecimal,
  parseScaledDecimal,
  subtractDecimals,
} from './inventory-decimal';
import { WarehouseType } from './warehouse.entity';

describe('inventory-decimal y reglas de existencias', () => {
  it('opera decimales exactos sin errores de punto flotante', () => {
    expect(addDecimals('0.1', '0.2')).toBe('0.3');
    expect(addDecimals('1.250000000005', '0.749999999995')).toBe('2');
    expect(subtractDecimals('10.5', '2.25')).toBe('8.25');
    expect(formatScaledDecimal(parseScaledDecimal('0.000000000001'))).toBe(
      '0.000000000001',
    );
  });

  it('rechaza valores decimales mal formados o con exceso de escala', () => {
    expect(() => parseScaledDecimal('abc')).toThrow();
    expect(() => parseScaledDecimal('1.0000000000001')).toThrow();
  });

  it('multiplica decimales exactamente sin redondeo y soporta utilidades auxiliares', () => {
    expect(multiplyDecimalsExact('2.5', '12')).toBe('30');
    expect(multiplyDecimalsExact('0.000001', '0.000001')).toBe(
      '0.000000000001',
    );
    expect(multiplyDecimalsExact('0.0000001', '0.0000001')).toBeNull();
    expect(negateDecimal('3.25')).toBe('-3.25');
    expect(isZeroDecimal('0.000')).toBe(true);
    expect(isIntegerDecimal('4.000')).toBe(true);
    expect(isIntegerDecimal('4.5')).toBe(false);
  });

  it('calcula disponible solo para almacenes físicos no tránsito', () => {
    expect(
      computeAvailableQuantity(WarehouseType.PHYSICAL, false, '12.5', '2.5'),
    ).toBe('10');
    expect(
      computeAvailableQuantity(WarehouseType.VIRTUAL, false, '12.5', '0'),
    ).toBe('0');
    expect(
      computeAvailableQuantity(WarehouseType.VIRTUAL, true, '12.5', '0'),
    ).toBe('0');
  });

  it('excluye servicios y modalidad sin control del seguimiento de inventario', () => {
    expect(
      isInventoryControlled(ProductType.SERVICE, InventoryControl.EXACT),
    ).toBe(false);
    expect(
      isInventoryControlled(ProductType.FINISHED, InventoryControl.NONE),
    ).toBe(false);
    expect(
      isInventoryControlled(ProductType.FINISHED, InventoryControl.EXACT),
    ).toBe(true);
    expect(
      isInventoryControlled(ProductType.SUPPLY, InventoryControl.ESTIMATED),
    ).toBe(true);
  });
});
