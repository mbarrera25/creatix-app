import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth, ApiCreatedResponse, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CatalogStatusDto } from './catalog-record.dto';
import {
  ActiveProductColorListDto, CreateProductColorDto, ProductColorListDto, ProductColorPageDto, ProductColorResponseDto, UpdateProductColorDto,
} from './product-color.dto';
import { ProductColorsService } from './product-colors.service';

type CatalogRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Colores de productos')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({ description: 'Empresa activa o permiso de catálogos no disponible.' })
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/product-colors')
export class ProductColorsController {
  constructor(private readonly colors: ProductColorsService) {}

  @Get()
  @ApiOperation({ summary: 'Lista paginada de colores de la empresa activa' })
  @ApiOkResponse({ type: ProductColorPageDto, description: 'Lista filtrada con indicadores del catálogo completo.' })
  list(@Req() { user }: CatalogRequest, @Query() query: ProductColorListDto) {
    return this.colors.list(user.id, user.tenantId, query);
  }

  @Get('active')
  @ApiOperation({ summary: 'Lista paginada de colores activos para nuevas asociaciones' })
  @ApiOkResponse({ type: ProductColorPageDto, description: 'Lista de colores activos e indicadores del catálogo completo.' })
  listActive(@Req() { user }: CatalogRequest, @Query() query: ActiveProductColorListDto) {
    return this.colors.list(user.id, user.tenantId, { ...query, status: 'active' });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta un color, incluido si está inactivo' })
  @ApiOkResponse({ type: ProductColorResponseDto, description: 'Color de la empresa activa.' })
  find(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string) {
    return this.colors.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea un color sólido, multicolor o estampado' })
  @ApiCreatedResponse({ type: ProductColorResponseDto, description: 'Color creado.' })
  create(@Req() { user }: CatalogRequest, @Body() dto: CreateProductColorDto) {
    return this.colors.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita la definición y la apariencia del color' })
  @ApiOkResponse({ type: ProductColorResponseDto, description: 'Color actualizado.' })
  update(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string, @Body() dto: UpdateProductColorDto) {
    return this.colors.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activa o desactiva un color' })
  @ApiOkResponse({ type: ProductColorResponseDto, description: 'Color con su estado actualizado.' })
  setStatus(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string, @Body() dto: CatalogStatusDto) {
    return this.colors.update(user.id, user.tenantId, id, dto);
  }
}
