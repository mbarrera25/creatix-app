import { EntityManager } from 'typeorm';
import { Tenant } from '../tenants/tenant.entity';
import {
  InventoryMovement,
  InventoryMovementLine,
} from './inventory-movement.entity';

export const INVENTORY_MOVEMENT_HOOKS = Symbol('INVENTORY_MOVEMENT_HOOKS');

export interface InventoryMovementHookContext {
  manager: EntityManager;
  tenant: Tenant;
  userId: string;
  movement: InventoryMovement;
  lines: readonly InventoryMovementLine[];
}

/**
 * Contrato de extensión transaccional para módulos consumidores del motor
 * (reservas, transferencias, alertas, etc.). Se ejecuta dentro de la misma
 * transacción de confirmación/reversión.
 */
export interface InventoryMovementHook {
  onBeforeConfirm?(ctx: InventoryMovementHookContext): Promise<void>;
  onAfterConfirm?(ctx: InventoryMovementHookContext): Promise<void>;
}
