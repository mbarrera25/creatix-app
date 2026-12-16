import { ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { WarehouseDeactivationRestrictions } from './warehouse-deactivation-restrictions';
import { Tenant } from '../tenants/tenant.entity';

describe('WarehouseDeactivationRestrictions', () => {
  it('retorna null cuando no hay verificadores registrados', async () => {
    const restrictions = new WarehouseDeactivationRestrictions([]);
    const blocker = await restrictions.findBlocker(
      {} as EntityManager,
      { id: 't1' } as Tenant,
      'w1',
    );
    expect(blocker).toBeNull();
  });

  it('retorna el motivo del primer verificador que bloquea la desactivación', async () => {
    const restrictions = new WarehouseDeactivationRestrictions([
      {
        inspect: () => Promise.resolve(new Map([['w2', 'Otro almacén']])),
      },
      {
        inspect: () =>
          Promise.resolve(
            new Map([
              [
                'w1',
                'No se puede desactivar porque tiene existencias activas.',
              ],
            ]),
          ),
      },
    ]);
    const blocker = await restrictions.findBlocker(
      {} as EntityManager,
      { id: 't1' } as Tenant,
      'w1',
    );
    expect(blocker).toBe(
      'No se puede desactivar porque tiene existencias activas.',
    );
  });

  it('envuelve errores inesperados en ServiceUnavailableException', async () => {
    const restrictions = new WarehouseDeactivationRestrictions([
      {
        inspect: () => Promise.reject(new ConflictException('db error')),
      },
    ]);
    await expect(
      restrictions.findBlocker(
        {} as EntityManager,
        { id: 't1' } as Tenant,
        'w1',
      ),
    ).rejects.toThrow(
      'No se pudieron verificar las existencias, reservas o transferencias del almacén.',
    );
  });
});
