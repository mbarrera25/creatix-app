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
import { ConfigurationQueryDto } from './product-configuration.dto';
import {
  ApplyProductSkuDto,
  ProductIdentifierFieldsDto,
  ProductSkuPatternDto,
} from './product-identifier.dto';
import { ProductIdentifiersService } from './product-identifiers.service';

type Request = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });
const scope = ({ user }: Request, productId: string) => ({
  userId: user.id,
  tenantId: user.tenantId,
  productId,
});

@ApiTags('SKU y códigos de producto')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/products/:productId/identifiers')
export class ProductIdentifiersController {
  constructor(private readonly identifiers: ProductIdentifiersService) {}

  @Get()
  list(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Query() query: ConfigurationQueryDto,
  ) {
    return this.identifiers.list(scope(req, productId), query);
  }

  @Patch(':variantId')
  update(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('variantId', uuid) variantId: string,
    @Body() fields: ProductIdentifierFieldsDto,
  ) {
    return this.identifiers.update(scope(req, productId), variantId, fields);
  }

  @Post('generation/preview')
  preview(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Body() fields: ProductSkuPatternDto,
  ) {
    return this.identifiers.preview(scope(req, productId), fields);
  }

  @Post('generation')
  apply(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Body() fields: ApplyProductSkuDto,
  ) {
    return this.identifiers.apply(scope(req, productId), fields);
  }
}
