import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  CreateInventoryConsumptionDto,
  InventoryConsumptionHistoryPageDto,
  InventoryConsumptionListQueryDto,
  InventoryConsumptionPageDto,
} from './inventory-consumption.dto';
import { InventoryConsumptionsService } from './inventory-consumptions.service';
import { InventoryMovementDetailDto } from './inventory-movement.dto';

type InventoryRequest = { user: { id: string; tenantId?: string } };

@ApiTags('Consumos de inventario')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Parámetros inválidos o artículo sin control de inventario.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de operaciones no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/inventory/consumptions')
export class InventoryConsumptionsController {
  constructor(private readonly consumptions: InventoryConsumptionsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Listado paginado de artículos por modalidad de control para consumos y revisiones periódicas',
  })
  @ApiOkResponse({ type: InventoryConsumptionPageDto })
  list(
    @Req() { user }: InventoryRequest,
    @Query() query: InventoryConsumptionListQueryDto,
  ) {
    return this.consumptions.list(user.id, user.tenantId, query);
  }

  @Get('history')
  @ApiOperation({
    summary:
      'Historial paginado de consumos manuales y regularizaciones periódicas confirmadas',
  })
  @ApiOkResponse({ type: InventoryConsumptionHistoryPageDto })
  history(
    @Req() { user }: InventoryRequest,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('warehouseId') warehouseId?: string,
  ) {
    const parsedPage = Math.max(1, Number(page) || 1);
    const parsedSize = ([5, 10, 20, 50] as const).includes(
      Number(pageSize) as 5 | 10 | 20 | 50,
    )
      ? (Number(pageSize) as 5 | 10 | 20 | 50)
      : 10;
    return this.consumptions.listHistory(
      user.id,
      user.tenantId,
      parsedPage,
      parsedSize,
      warehouseId || undefined,
    );
  }

  @Post()
  @ApiOperation({
    summary:
      'Registra un consumo manual (real o estimado) o una regularización periódica por saldo observado',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: InventoryMovementDetailDto })
  @ApiConflictResponse({
    description:
      'Existencia insuficiente o conflicto de concurrencia en el saldo.',
  })
  register(
    @Req() { user }: InventoryRequest,
    @Body() dto: CreateInventoryConsumptionDto,
    @Headers('idempotency-key') headerKey?: string,
  ) {
    return this.consumptions.register(
      user.id,
      user.tenantId,
      dto,
      headerIdempotencyKeyOrNull(headerKey),
    );
  }
}

function headerIdempotencyKeyOrNull(value?: string): string | null {
  return value?.trim() ? value.trim() : null;
}
