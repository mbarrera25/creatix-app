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
import { ConfigurationQueryDto } from './product-configuration.dto';
import { VariantBatchDto, VariantCombinationDto } from './product-variant.dto';
import { ProductVariantsService } from './product-variants.service';

type Request = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });
const scope = ({ user }: Request, productId: string) => ({
  userId: user.id,
  tenantId: user.tenantId,
  productId,
});

@ApiTags('Variantes de producto')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/products/:productId/variants')
export class ProductVariantsController {
  constructor(private readonly variants: ProductVariantsService) {}

  @Get()
  list(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Query() query: ConfigurationQueryDto,
  ) {
    return this.variants.list(scope(req, productId), query);
  }

  @Get('options')
  options(@Req() req: Request, @Param('productId', uuid) productId: string) {
    return this.variants.options(scope(req, productId));
  }

  @Get('preview')
  preview(@Req() req: Request, @Param('productId', uuid) productId: string) {
    return this.variants.preview(scope(req, productId));
  }

  @Post()
  async create(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Body() fields: VariantCombinationDto,
  ) {
    const [variant] = await this.variants.create(scope(req, productId), [
      fields,
    ]);
    return variant;
  }

  @Post('batch')
  createBatch(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Body() fields: VariantBatchDto,
  ) {
    return this.variants.create(scope(req, productId), fields.combinations);
  }

  @Patch(':id/status')
  setStatus(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
    @Body() fields: CatalogStatusDto,
  ) {
    return this.variants.setStatus(scope(req, productId), id, fields.isActive);
  }
}
