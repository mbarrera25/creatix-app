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
  InventoryMovementDetailDto,
} from './inventory-movement.dto';
import {
  CreateInventoryOpeningDto,
  InventoryOpeningListQueryDto,
  InventoryOpeningPageDto,
} from './inventory-opening.dto';
import { InventoryOpeningsService } from './inventory-openings.service';

type InventoryRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Inventario inicial (Apertura)')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Líneas duplicadas, cantidad inválida o artículo no controlado.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de operaciones no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/inventory/openings')
export class InventoryOpeningsController {
  constructor(private readonly openings: InventoryOpeningsService) {}

  @Get()
  @ApiOperation({
    summary: 'Listado paginado de documentos de inventario inicial (apertura)',
  })
  @ApiOkResponse({ type: InventoryOpeningPageDto })
  list(
    @Req() { user }: InventoryRequest,
    @Query() query: InventoryOpeningListQueryDto,
  ) {
    return this.openings.list(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de una apertura de inventario' })
  @ApiOkResponse({ type: InventoryMovementDetailDto })
  @ApiNotFoundResponse({ description: 'Apertura no encontrada.' })
  find(@Req() { user }: InventoryRequest, @Param('id', uuid) id: string) {
    return this.openings.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({
    summary:
      'Crea una apertura de inventario en borrador o confirmada de forma idempotente',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiCreatedResponse({ type: InventoryMovementDetailDto })
  @ApiConflictResponse({
    description:
      'Alguna identidad ya fue abierta u operada; debe usarse un ajuste.',
  })
  create(
    @Req() { user }: InventoryRequest,
    @Body() dto: CreateInventoryOpeningDto,
    @Headers('idempotency-key') headerKey?: string,
  ) {
    return this.openings.create(user.id, user.tenantId, dto, headerKey ?? null);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirma un borrador de apertura de forma atómica e idempotente',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOkResponse({ type: InventoryMovementDetailDto })
  @ApiConflictResponse({
    description: 'La apertura ya fue confirmada o alguna identidad ya operó.',
  })
  confirmDraft(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
    @Body() dto: ConfirmInventoryMovementDto,
    @Headers('idempotency-key') headerKey?: string,
  ) {
    return this.openings.confirmDraft(
      user.id,
      user.tenantId,
      id,
      dto?.idempotencyKey ?? headerKey ?? null,
    );
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Elimina un borrador de apertura no confirmado' })
  @ApiOkResponse({ description: 'Borrador eliminado.' })
  deleteDraft(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
  ) {
    return this.openings.deleteDraft(user.id, user.tenantId, id);
  }
}
