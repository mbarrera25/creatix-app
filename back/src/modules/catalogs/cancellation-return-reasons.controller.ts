import {
  Body,
  Controller,
  Get,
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
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CatalogStatusDto } from './catalog-record.dto';
import {
  CancellationReturnReasonListDto,
  CreateCancellationReturnReasonDto,
  CancellationReturnReasonPageDto,
  CancellationReturnReasonResponseDto,
  UpdateCancellationReturnReasonDto,
} from './cancellation-return-reason.dto';
import { CancellationReturnReasonsService } from './cancellation-return-reasons.service';

type CatalogRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Motivos de cancelación y devolución')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los parámetros o campos no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de catálogos no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/cancellation-return-reasons')
export class CancellationReturnReasonsController {
  constructor(private readonly reasons: CancellationReturnReasonsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista paginada de motivos de la empresa activa',
  })
  @ApiOkResponse({
    type: CancellationReturnReasonPageDto,
    description: 'Lista filtrada con indicadores del catálogo completo.',
  })
  list(
    @Req() { user }: CatalogRequest,
    @Query() query: CancellationReturnReasonListDto,
  ) {
    return this.reasons.list(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta un motivo por UUID, incluso si está inactivo',
  })
  @ApiOkResponse({ type: CancellationReturnReasonResponseDto })
  @ApiNotFoundResponse({
    description: 'Motivo no encontrado en la empresa activa.',
  })
  find(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string) {
    return this.reasons.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea un motivo de cancelación o devolución' })
  @ApiCreatedResponse({ type: CancellationReturnReasonResponseDto })
  @ApiConflictResponse({
    description:
      'Ya existe un motivo con ese nombre o código para el tipo en la empresa.',
  })
  create(
    @Req() { user }: CatalogRequest,
    @Body() dto: CreateCancellationReturnReasonDto,
  ) {
    return this.reasons.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita un motivo de cancelación o devolución' })
  @ApiOkResponse({ type: CancellationReturnReasonResponseDto })
  @ApiNotFoundResponse({
    description: 'Motivo no encontrado en la empresa activa.',
  })
  @ApiConflictResponse({
    description:
      'Conflicto de unicidad o tipo bloqueado por referencias históricas.',
  })
  update(
    @Req() { user }: CatalogRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateCancellationReturnReasonDto,
  ) {
    return this.reasons.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activa o desactiva un motivo' })
  @ApiOkResponse({ type: CancellationReturnReasonResponseDto })
  @ApiNotFoundResponse({
    description: 'Motivo no encontrado en la empresa activa.',
  })
  setStatus(
    @Req() { user }: CatalogRequest,
    @Param('id', uuid) id: string,
    @Body() dto: CatalogStatusDto,
  ) {
    return this.reasons.update(user.id, user.tenantId, id, dto);
  }
}
