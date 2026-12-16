import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
  ConfirmInventoryMovementDto,
  CreateInventoryMovementDto,
  InventoryMovementDetailDto,
  InventoryMovementListQueryDto,
  InventoryMovementPageDto,
  InventoryVariantOptionDto,
  ReverseInventoryMovementDto,
  UpdateInventoryMovementDto,
} from './inventory-movement.dto';
import { InventoryMovementsService } from './inventory-movements.service';

type InventoryRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Movimientos de inventario')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los parámetros o líneas del movimiento no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de operaciones no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/inventory/movements')
export class InventoryMovementsController {
  constructor(private readonly movements: InventoryMovementsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Lista paginada de movimientos de inventario (borradores y confirmados)',
  })
  @ApiOkResponse({ type: InventoryMovementPageDto })
  list(
    @Req() { user }: InventoryRequest,
    @Query() query: InventoryMovementListQueryDto,
  ) {
    return this.movements.list(user.id, user.tenantId, query);
  }

  @Get('variants')
  @ApiOperation({
    summary:
      'Lista de variantes controladas por inventario y sus equivalencias de unidad activas',
  })
  @ApiOkResponse({ type: [InventoryVariantOptionDto] })
  listVariants(
    @Req() { user }: InventoryRequest,
    @Query('search') search?: string,
  ) {
    return this.movements.listControlledVariants(
      user.id,
      user.tenantId,
      search,
    );
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Consulta el detalle completo de un movimiento con líneas, factor histórico y cantidad base',
  })
  @ApiOkResponse({ type: InventoryMovementDetailDto })
  @ApiNotFoundResponse({
    description: 'Movimiento no encontrado en la empresa activa.',
  })
  find(@Req() { user }: InventoryRequest, @Param('id', uuid) id: string) {
    return this.movements.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({
    summary:
      'Crea un movimiento de inventario en estado borrador (sin afectar saldos)',
  })
  @ApiCreatedResponse({ type: InventoryMovementDetailDto })
  createDraft(
    @Req() { user }: InventoryRequest,
    @Body() dto: CreateInventoryMovementDto,
  ) {
    return this.movements.createDraft(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edita un borrador de movimiento (los confirmados son inmutables)',
  })
  @ApiOkResponse({ type: InventoryMovementDetailDto })
  @ApiConflictResponse({
    description: 'El movimiento ya está confirmado y no puede editarse.',
  })
  updateDraft(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateInventoryMovementDto,
  ) {
    return this.movements.updateDraft(user.id, user.tenantId, id, dto);
  }

  @Delete(':id')
  @ApiOperation({
    summary:
      'Elimina un borrador de movimiento (los confirmados son inmutables)',
  })
  @ApiOkResponse({ description: 'Borrador eliminado.' })
  @ApiConflictResponse({
    description: 'El movimiento ya está confirmado y no puede eliminarse.',
  })
  deleteDraft(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
  ) {
    return this.movements.deleteDraft(user.id, user.tenantId, id);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Confirma un borrador de forma atómica e idempotente actualizando saldos',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description:
      'Clave de idempotencia opcional para evitar doble confirmación.',
  })
  @ApiOkResponse({ type: InventoryMovementDetailDto })
  @ApiConflictResponse({
    description:
      'Saldo físico o disponible insuficiente, o el movimiento ya fue confirmado.',
  })
  confirmDraft(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
    @Body() dto: ConfirmInventoryMovementDto,
    @Headers('idempotency-key') headerKey?: string,
  ) {
    return this.movements.confirmDraft(
      user.id,
      user.tenantId,
      id,
      dto?.idempotencyKey ?? headerKey ?? null,
    );
  }

  @Post(':id/reverse')
  @ApiOperation({
    summary:
      'Registra y confirma un movimiento de reversión compensatoria vinculado al original',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Clave de idempotencia opcional para evitar doble reversión.',
  })
  @ApiCreatedResponse({ type: InventoryMovementDetailDto })
  @ApiConflictResponse({
    description:
      'El movimiento ya fue revertido o la reversión dejaría saldo insuficiente.',
  })
  reverse(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
    @Body() dto: ReverseInventoryMovementDto,
    @Headers('idempotency-key') headerKey?: string,
  ) {
    return this.movements.reverse(
      user.id,
      user.tenantId,
      id,
      dto,
      headerKey ?? null,
    );
  }
}
