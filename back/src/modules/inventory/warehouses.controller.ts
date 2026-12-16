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
  CreateWarehouseDto,
  UpdateWarehouseDto,
  WarehouseListQueryDto,
  WarehousePageDto,
  WarehouseResponseDto,
  WarehouseStatusDto,
} from './warehouse.dto';
import { WarehousesService } from './warehouses.service';

type InventoryRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Almacenes')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los parámetros o campos del almacén no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de catálogos no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/warehouses')
export class WarehousesController {
  constructor(private readonly warehouses: WarehousesService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista paginada de almacenes por sucursal de la empresa activa',
  })
  @ApiOkResponse({ type: WarehousePageDto })
  list(
    @Req() { user }: InventoryRequest,
    @Query() query: WarehouseListQueryDto,
  ) {
    return this.warehouses.list(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta un almacén por UUID, incluso si está inactivo',
  })
  @ApiOkResponse({ type: WarehouseResponseDto })
  @ApiNotFoundResponse({
    description: 'Almacén no encontrado en la empresa activa.',
  })
  find(@Req() { user }: InventoryRequest, @Param('id', uuid) id: string) {
    return this.warehouses.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea un almacén físico o virtual por sucursal' })
  @ApiCreatedResponse({ type: WarehouseResponseDto })
  @ApiConflictResponse({
    description: 'Ya existe un almacén con ese código en la empresa.',
  })
  create(@Req() { user }: InventoryRequest, @Body() dto: CreateWarehouseDto) {
    return this.warehouses.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita un almacén de la empresa activa' })
  @ApiOkResponse({ type: WarehouseResponseDto })
  @ApiNotFoundResponse({
    description: 'Almacén no encontrado en la empresa activa.',
  })
  @ApiConflictResponse({
    description: 'Ya existe un almacén con ese código en la empresa.',
  })
  update(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateWarehouseDto,
  ) {
    return this.warehouses.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activa o desactiva un almacén' })
  @ApiOkResponse({ type: WarehouseResponseDto })
  @ApiNotFoundResponse({
    description: 'Almacén no encontrado en la empresa activa.',
  })
  @ApiConflictResponse({
    description:
      'El almacén no puede desactivarse porque tiene existencias, reservas o transferencias pendientes.',
  })
  setStatus(
    @Req() { user }: InventoryRequest,
    @Param('id', uuid) id: string,
    @Body() { isActive }: WarehouseStatusDto,
  ) {
    return this.warehouses.setStatus(user.id, user.tenantId, id, isActive);
  }
}
