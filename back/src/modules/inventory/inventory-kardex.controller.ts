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
  InventoryKardexPageDto,
  InventoryKardexQueryDto,
} from './inventory-kardex.dto';
import { InventoryKardexService } from './inventory-kardex.service';

type InventoryRequest = { user: { id: string; tenantId?: string } };

@ApiTags('Kardex de inventario')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Parámetros inválidos o artículo sin control de inventario.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de operaciones no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/inventory/kardex')
export class InventoryKardexController {
  constructor(private readonly kardex: InventoryKardexService) {}

  @Get()
  @ApiOperation({
    summary:
      'Consulta paginada del Kardex por variante con saldo de apertura, entradas, salidas y saldo acumulado determinista',
  })
  @ApiOkResponse({ type: InventoryKardexPageDto })
  @ApiNotFoundResponse({
    description: 'Variante, almacén o ubicación no encontrados.',
  })
  query(
    @Req() { user }: InventoryRequest,
    @Query() query: InventoryKardexQueryDto,
  ) {
    return this.kardex.query(user.id, user.tenantId, query);
  }
}
