import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ProductCategoriesService } from './product-categories.service';
import { CatalogStatusDto } from './catalog-record.dto';
import { CreateProductCategoryDto, UpdateProductCategoryDto } from './product-category.dto';

type CategoryRequest = { user: { id: string; tenantId?: string } };

@ApiTags('Catálogos de productos')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/product-categories')
export class ProductCategoriesController {
  constructor(private readonly categories: ProductCategoriesService) {}

  @Get()
  list(@Req() { user }: CategoryRequest) {
    return this.categories.list(user.id, user.tenantId);
  }

  @Post()
  create(@Req() { user }: CategoryRequest, @Body() dto: CreateProductCategoryDto) {
    return this.categories.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  update(
    @Req() { user }: CategoryRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateProductCategoryDto,
  ) {
    return this.categories.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  setStatus(
    @Req() { user }: CategoryRequest,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CatalogStatusDto,
  ) {
    return this.categories.update(user.id, user.tenantId, id, dto);
  }
}
