import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  InventoryStockListQueryDto,
  InventoryStockPageDto,
} from './inventory-stock.dto';
import { InventoryStockService } from './inventory-stock.service';

type InventoryRequest = { user: { id: string; tenantId?: string } };

@ApiTags('Consulta general de existencias')
@ApiBearerAuth()
@ApiBadRequestResponse({ description: 'Filtros de consulta inválidos.' })
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de operaciones no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/inventory/stock')
export class InventoryStockController {
  constructor(private readonly stock: InventoryStockService) {}

  @Get()
  @ApiOperation({
    summary:
      'Consulta paginada de existencias actuales por producto, variante, almacén y ubicación (MVP)',
  })
  @ApiOkResponse({ type: InventoryStockPageDto })
  list(
    @Req() { user }: InventoryRequest,
    @Query() query: InventoryStockListQueryDto,
  ) {
    return this.stock.list(user.id, user.tenantId, query);
  }
}
