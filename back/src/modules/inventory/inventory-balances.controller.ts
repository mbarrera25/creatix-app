import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  InventoryBalanceIdentityQueryDto,
  InventoryBalanceListQueryDto,
  InventoryBalancePageDto,
  InventoryBalanceResponseDto,
} from './inventory-balance.dto';
import { InventoryBalancesService } from './inventory-balances.service';

type InventoryRequest = { user: { id: string; tenantId?: string } };

/**
 * Controlador de consulta técnica de saldos de inventario (estrictamente solo lectura).
 * Las mutaciones ocurren únicamente mediante el motor transaccional de movimientos.
 */
@ApiTags('Modelo de existencias')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description:
    'Los parámetros no son válidos o el artículo no controla inventario.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de operaciones no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/inventory/balances')
export class InventoryBalancesController {
  constructor(private readonly balances: InventoryBalancesService) {}

  @Get()
  @ApiOperation({
    summary:
      'Consulta paginada (solo lectura) de existencias por almacén, ubicación y variante',
  })
  @ApiOkResponse({ type: InventoryBalancePageDto })
  list(
    @Req() { user }: InventoryRequest,
    @Query() query: InventoryBalanceListQueryDto,
  ) {
    return this.balances.list(user.id, user.tenantId, query);
  }

  @Get('identity')
  @ApiOperation({
    summary:
      'Consulta puntual de saldo por identidad (retorna cero si el artículo controlado aún no tiene saldo)',
  })
  @ApiOkResponse({ type: InventoryBalanceResponseDto })
  @ApiNotFoundResponse({
    description: 'Almacén o variante no encontrada en la empresa activa.',
  })
  getByIdentity(
    @Req() { user }: InventoryRequest,
    @Query() query: InventoryBalanceIdentityQueryDto,
  ) {
    return this.balances.getByIdentity(user.id, user.tenantId, query);
  }
}
