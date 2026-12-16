import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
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
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  CreateInventoryAdjustmentDto,
  InventoryAdjustmentListQueryDto,
  InventoryAdjustmentPageDto,
} from './inventory-adjustment.dto';
import { InventoryAdjustmentsService } from './inventory-adjustments.service';
import {
  InventoryMovementDetailDto,
  ReverseInventoryMovementDto,
} from './inventory-movement.dto';

type InventoryRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Ajustes de inventario')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Parámetros inválidos o artículo sin control de inventario.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de operaciones no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/inventory/adjustments')
export class InventoryAdjustmentsController {
  constructor(private readonly adjustments: InventoryAdjustmentsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Listado paginado de ajustes confirmados con saldo antes, diferencia y saldo después',
  })
  @ApiOkResponse({ type: InventoryAdjustmentPageDto })
  list(
    @Req() { user }: InventoryRequest,
    @Query() query: InventoryAdjustmentListQueryDto,
  ) {
    return this.adjustments.list(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un ajuste de inventario' })
  @ApiOkResponse({ type: InventoryMovementDetailDto })
  @ApiNotFoundResponse({ description: 'Ajuste no encontrado.' })
  find(@Req() { user }: InventoryRequest, @Param('id', uuid) id: string) {
    return this.adjustments.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({
    summary:
      'Registra y confirma un ajuste positivo o negativo a través del motor transaccional con validación de versión',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: InventoryMovementDetailDto })
  @ApiConflictResponse({
    description:
      'El saldo cambió concurrentemente, es insuficiente o viola reservas existentes.',
  })
  create(
    @Req() { user }: InventoryRequest,
    @Body() dto: CreateInventoryAdjustmentDto,
    @Headers('idempotency-key') headerKey?: string,
  ) {
    return this.adjustments.create(
      user.id,
      user.tenantId,
      dto,
      headerKey ?? null,
    );
  }

  @Post(':id/reverse')
  @ApiOperation({
    summary: 'Registra una reversión compensatoria de un ajuste confirmado',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: InventoryMovementDetailDto })
  @ApiConflictResponse({
    description:
      'El ajuste ya fue revertido o la reversión dejaría saldo negativo.',
  })
  reverse(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
    @Body() dto: ReverseInventoryMovementDto,
    @Headers('idempotency-key') headerKey?: string,
  ) {
    return this.adjustments.reverse(
      user.id,
      user.tenantId,
      id,
      dto,
      headerKey ?? null,
    );
  }
}
