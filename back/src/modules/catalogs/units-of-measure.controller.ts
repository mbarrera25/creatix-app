import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBadRequestResponse, ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CatalogStatusDto } from './catalog-record.dto';
import {
  ActiveUnitOfMeasureListDto, UnitOfMeasureFieldsDto, UnitOfMeasureListDto, UnitOfMeasurePageDto,
  UnitOfMeasureResponseDto, UpdateUnitOfMeasureDto,
} from './unit-of-measure.dto';
import { UnitsOfMeasureService } from './units-of-measure.service';

type CatalogRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Unidades de medida')
@ApiBearerAuth()
@ApiBadRequestResponse({ description: 'Los parámetros o los campos no son válidos.' })
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({ description: 'Sin permiso de catálogo o unidad estándar de solo lectura.' })
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/units-of-measure')
export class UnitsOfMeasureController {
  constructor(private readonly units: UnitsOfMeasureService) {}

  @Get()
  @ApiOperation({ summary: 'Lista paginada de unidades accesibles por la empresa activa' })
  @ApiOkResponse({ type: UnitOfMeasurePageDto })
  list(@Req() { user }: CatalogRequest, @Query() query: UnitOfMeasureListDto) {
    return this.units.list(user.id, user.tenantId, query);
  }

  @Get('active')
  @ApiOperation({ summary: 'Lista unidades activas y permite filtrar por magnitud compatible' })
  @ApiOkResponse({ type: UnitOfMeasurePageDto })
  listActive(@Req() { user }: CatalogRequest, @Query() query: ActiveUnitOfMeasureListDto) {
    return this.units.list(user.id, user.tenantId, { ...query, status: 'active' });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta una unidad accesible por UUID' })
  @ApiOkResponse({ type: UnitOfMeasureResponseDto })
  @ApiNotFoundResponse({ description: 'Unidad no encontrada.' })
  find(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string) {
    return this.units.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea una unidad empresarial' })
  @ApiCreatedResponse({ type: UnitOfMeasureResponseDto })
  @ApiConflictResponse({ description: 'El nombre o código ya existe en el catálogo.' })
  create(@Req() { user }: CatalogRequest, @Body() fields: UnitOfMeasureFieldsDto) {
    return this.units.create(user.id, user.tenantId, fields);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita una unidad empresarial' })
  @ApiOkResponse({ type: UnitOfMeasureResponseDto })
  @ApiNotFoundResponse({ description: 'Unidad no encontrada.' })
  @ApiConflictResponse({ description: 'Nombre o código duplicado o cambio incompatible con referencias.' })
  update(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string, @Body() fields: UpdateUnitOfMeasureDto) {
    return this.units.update(user.id, user.tenantId, id, fields);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activa o desactiva una unidad empresarial' })
  @ApiOkResponse({ type: UnitOfMeasureResponseDto })
  @ApiNotFoundResponse({ description: 'Unidad no encontrada.' })
  setStatus(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string, @Body() fields: CatalogStatusDto) {
    return this.units.update(user.id, user.tenantId, id, fields);
  }
}
