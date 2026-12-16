import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth, ApiCreatedResponse, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CatalogStatusDto } from './catalog-record.dto';
import { CatalogStatusPageDto } from './catalog-page.dto';
import {
  CreateProductAttributeValueDto, ReorderProductAttributeValueDto,
  UpdateProductAttributeValueDto, ValueAttributeListDto,
} from './product-attribute-value.dto';
import { ProductAttributeValuesService } from './product-attribute-values.service';

type CatalogRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Valores de atributos')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({ description: 'Empresa activa o permiso de catálogos no disponible.' })
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/product-attributes')
export class ProductAttributeValuesController {
  constructor(private readonly values: ProductAttributeValuesService) {}

  @Get('value-attributes')
  @ApiOperation({ summary: 'Lista paginada de atributos de selección con su cantidad de valores' })
  @ApiOkResponse({ description: 'Página con items (cada atributo incluye valueCount), total, page y pageSize.' })
  listAttributes(@Req() { user }: CatalogRequest, @Query() query: ValueAttributeListDto) {
    return this.values.listAttributes(user.id, user.tenantId, query);
  }

  @Get(':attributeId/values')
  @ApiOperation({ summary: 'Lista paginada de valores e indicadores del atributo' })
  @ApiOkResponse({ description: 'Página con attribute, stats, items (cada valor incluye canMoveUp y canMoveDown), total, page y pageSize.' })
  list(@Req() { user }: CatalogRequest, @Param('attributeId', uuid) attributeId: string, @Query() query: CatalogStatusPageDto) {
    return this.values.list(user.id, user.tenantId, attributeId, query);
  }

  @Get(':attributeId/values/:valueId')
  @ApiOperation({ summary: 'Consulta un valor del atributo indicado' })
  @ApiOkResponse({ description: 'Valor perteneciente al atributo indicado.' })
  find(@Req() { user }: CatalogRequest, @Param('attributeId', uuid) attributeId: string, @Param('valueId', uuid) valueId: string) {
    return this.values.find(user.id, user.tenantId, attributeId, valueId);
  }

  @Post(':attributeId/values')
  @ApiOperation({ summary: 'Crea un valor de atributo' })
  @ApiCreatedResponse({ description: 'Valor creado.' })
  create(@Req() { user }: CatalogRequest, @Param('attributeId', uuid) attributeId: string, @Body() dto: CreateProductAttributeValueDto) {
    return this.values.create(user.id, user.tenantId, attributeId, dto);
  }

  @Patch(':attributeId/values/reorder')
  @ApiOperation({ summary: 'Mueve un valor respecto de su vecino en el orden completo del atributo' })
  @ApiOkResponse({ description: 'Devuelve moved, que indica si el valor pudo cambiar de posición.' })
  reorder(@Req() { user }: CatalogRequest, @Param('attributeId', uuid) attributeId: string, @Body() dto: ReorderProductAttributeValueDto) {
    return this.values.reorder(user.id, user.tenantId, attributeId, dto);
  }

  @Patch(':attributeId/values/:valueId')
  @ApiOperation({ summary: 'Edita un valor y conserva su atributo asociado' })
  @ApiOkResponse({ description: 'Valor actualizado.' })
  update(
    @Req() { user }: CatalogRequest, @Param('attributeId', uuid) attributeId: string, @Param('valueId', uuid) valueId: string,
    @Body() dto: UpdateProductAttributeValueDto,
  ) {
    return this.values.update(user.id, user.tenantId, attributeId, valueId, dto);
  }

  @Patch(':attributeId/values/:valueId/status')
  @ApiOperation({ summary: 'Activa o desactiva un valor de atributo' })
  @ApiOkResponse({ description: 'Valor con su estado actualizado.' })
  setStatus(
    @Req() { user }: CatalogRequest, @Param('attributeId', uuid) attributeId: string, @Param('valueId', uuid) valueId: string,
    @Body() dto: CatalogStatusDto,
  ) {
    return this.values.update(user.id, user.tenantId, attributeId, valueId, dto);
  }
}
