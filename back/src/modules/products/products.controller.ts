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
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CatalogStatusDto } from '../catalogs/catalog-record.dto';
import { ProductHistoryQueryDto } from './product-history.dto';
import {
  CreateProductDto,
  ProductListDto,
  UpdateProductDto,
} from './product.dto';
import { ProductsService } from './products.service';

type ProductRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Productos')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list(@Req() { user }: ProductRequest, @Query() query: ProductListDto) {
    return this.products.list(user.id, user.tenantId, query);
  }

  @Get('options')
  options(@Req() { user }: ProductRequest) {
    return this.products.options(user.id, user.tenantId);
  }

  @Get(':id')
  find(@Req() { user }: ProductRequest, @Param('id', uuid) id: string) {
    return this.products.find(user.id, user.tenantId, id);
  }

  @Get(':id/history')
  history(
    @Req() { user }: ProductRequest,
    @Param('id', uuid) id: string,
    @Query() query: ProductHistoryQueryDto,
  ) {
    return this.products.history(user.id, user.tenantId, id, query);
  }

  @Post()
  create(@Req() { user }: ProductRequest, @Body() dto: CreateProductDto) {
    return this.products.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  update(
    @Req() { user }: ProductRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.products.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  setStatus(
    @Req() { user }: ProductRequest,
    @Param('id', uuid) id: string,
    @Body() dto: CatalogStatusDto,
  ) {
    return this.products.update(user.id, user.tenantId, id, dto);
  }
}
