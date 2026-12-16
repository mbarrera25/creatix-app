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
import {
  CreateProductComponentDto,
  ProductComponentFieldsDto,
} from './product-components.dto';
import { ProductComponentsService } from './product-components.service';

type Request = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });
const scope = ({ user }: Request, productId: string) => ({
  userId: user.id,
  tenantId: user.tenantId,
  productId,
});

@ApiTags('Componentes de kit comercial')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/products/:productId/components')
export class ProductComponentsController {
  constructor(private readonly components: ProductComponentsService) {}

  @Get()
  list(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Query() query: ConfigurationQueryDto,
  ) {
    return this.components.list(scope(req, productId), query);
  }

  @Get('options/:componentProductId/units')
  units(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('componentProductId', uuid) componentProductId: string,
  ) {
    return this.components.units(scope(req, productId), componentProductId);
  }

  @Post()
  create(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Body() fields: CreateProductComponentDto,
  ) {
    return this.components.create(scope(req, productId), fields);
  }

  @Patch(':id')
  edit(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
    @Body() fields: ProductComponentFieldsDto,
  ) {
    return this.components.edit(scope(req, productId), id, fields);
  }

  @Patch(':id/status')
  status(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
    @Body() fields: CatalogStatusDto,
  ) {
    return this.components.setStatus(
      scope(req, productId),
      id,
      fields.isActive,
    );
  }
}
