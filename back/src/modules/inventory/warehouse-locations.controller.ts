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
import {
  CreateWarehouseLocationDto,
  UpdateWarehouseLocationDto,
  WarehouseLocationListQueryDto,
  WarehouseLocationPageDto,
  WarehouseLocationResponseDto,
  WarehouseLocationStatusDto,
} from './warehouse-location.dto';
import { WarehouseLocationsService } from './warehouse-locations.service';

type InventoryRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Ubicaciones de almacén')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los parámetros o campos de la ubicación no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de catálogos no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/warehouse-locations')
export class WarehouseLocationsController {
  constructor(private readonly locations: WarehouseLocationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista paginada de ubicaciones internas por almacén',
  })
  @ApiOkResponse({ type: WarehouseLocationPageDto })
  list(
    @Req() { user }: InventoryRequest,
    @Query() query: WarehouseLocationListQueryDto,
  ) {
    return this.locations.list(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta una ubicación por UUID, incluso si está inactiva',
  })
  @ApiOkResponse({ type: WarehouseLocationResponseDto })
  @ApiNotFoundResponse({
    description: 'Ubicación no encontrada en la empresa activa.',
  })
  find(@Req() { user }: InventoryRequest, @Param('id', uuid) id: string) {
    return this.locations.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea una ubicación interna dentro de un almacén' })
  @ApiCreatedResponse({ type: WarehouseLocationResponseDto })
  @ApiConflictResponse({
    description: 'Ya existe una ubicación con ese código en el almacén.',
  })
  create(
    @Req() { user }: InventoryRequest,
    @Body() dto: CreateWarehouseLocationDto,
  ) {
    return this.locations.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita una ubicación interna' })
  @ApiOkResponse({ type: WarehouseLocationResponseDto })
  @ApiNotFoundResponse({
    description: 'Ubicación no encontrada en la empresa activa.',
  })
  @ApiConflictResponse({
    description: 'Ya existe una ubicación con ese código en el almacén.',
  })
  update(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateWarehouseLocationDto,
  ) {
    return this.locations.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activa o desactiva una ubicación interna' })
  @ApiOkResponse({ type: WarehouseLocationResponseDto })
  @ApiNotFoundResponse({
    description: 'Ubicación no encontrada en la empresa activa.',
  })
  @ApiConflictResponse({
    description:
      'La ubicación es predeterminada, tiene sub-ubicaciones activas o tiene saldo, reserva o tránsito.',
  })
  setStatus(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
    @Body() { isActive }: WarehouseLocationStatusDto,
  ) {
    return this.locations.setStatus(user.id, user.tenantId, id, isActive);
  }
}
