import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CatalogStatusDto } from './catalog-record.dto';
import { CreateProductAttributeDto, UpdateProductAttributeDto } from './product-attribute.dto';
import { ProductAttributesService } from './product-attributes.service';

type CatalogRequest = { user: { id: string; tenantId?: string } };

@ApiTags('Atributos de productos')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/product-attributes')
export class ProductAttributesController {
  constructor(private readonly attributes: ProductAttributesService) {}

  @Get()
  list(@Req() { user }: CatalogRequest) {
    return this.attributes.list(user.id, user.tenantId);
  }

  @Post()
  create(@Req() { user }: CatalogRequest, @Body() dto: CreateProductAttributeDto) {
    return this.attributes.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  update(
    @Req() { user }: CatalogRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateProductAttributeDto,
  ) {
    return this.attributes.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  setStatus(
    @Req() { user }: CatalogRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CatalogStatusDto,
  ) {
    return this.attributes.update(user.id, user.tenantId, id, dto);
  }
}
