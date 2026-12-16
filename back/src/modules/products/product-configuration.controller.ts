import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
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
import {
  AttributeAssignmentFieldsDto,
  ConfigurationQueryDto,
  ConfigurationSection,
  CreateAttributeAssignmentDto,
  CreateUnitEquivalenceDto,
  CustomizationDimensionsDto,
  CustomizationFieldsDto,
  PreviewUnitQuantityDto,
  UnitEquivalenceFieldsDto,
} from './product-configuration.dto';
import { ProductConfigurationService } from './product-configuration.service';

type Request = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });
const sectionPipe = new ParseEnumPipe(ConfigurationSection);
const scope = ({ user }: Request, productId: string) => ({
  userId: user.id,
  tenantId: user.tenantId,
  productId,
});

@ApiTags('Configuración de producto')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/products/:productId/configuration')
export class ProductConfigurationController {
  constructor(private readonly configuration: ProductConfigurationService) {}

  @Get(':section')
  list(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('section', sectionPipe) section: ConfigurationSection,
    @Query() query: ConfigurationQueryDto,
  ) {
    return this.configuration.list(scope(req, productId), section, query);
  }

  @Get(':section/options')
  options(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('section', sectionPipe) section: ConfigurationSection,
  ) {
    return this.configuration.options(scope(req, productId), section);
  }

  @Get('attributes/options/:attributeId/values')
  values(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('attributeId', uuid) attributeId: string,
  ) {
    return this.configuration.attributeValues(
      scope(req, productId),
      attributeId,
    );
  }

  @Post('attributes')
  createAttribute(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Body() fields: CreateAttributeAssignmentDto,
  ) {
    return this.configuration.saveAttribute(scope(req, productId), fields);
  }

  @Patch('attributes/:id')
  editAttribute(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
    @Body() fields: AttributeAssignmentFieldsDto,
  ) {
    return this.configuration.saveAttribute(scope(req, productId), fields, id);
  }

  @Post('customizations')
  createCustomization(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Body() fields: CustomizationFieldsDto,
  ) {
    return this.configuration.saveCustomization(scope(req, productId), fields);
  }

  @Patch('customizations/:id')
  editCustomization(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
    @Body() fields: CustomizationFieldsDto,
  ) {
    return this.configuration.saveCustomization(
      scope(req, productId),
      fields,
      id,
    );
  }

  @Post('units')
  createUnit(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Body() fields: CreateUnitEquivalenceDto,
  ) {
    return this.configuration.saveUnit(scope(req, productId), fields);
  }

  @Patch('dimensions/:id')
  editDimensions(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
    @Body() fields: CustomizationDimensionsDto,
  ) {
    return this.configuration.saveDimensions(scope(req, productId), id, fields);
  }

  @Patch('units/:id')
  editUnit(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
    @Body() fields: UnitEquivalenceFieldsDto,
  ) {
    return this.configuration.saveUnit(scope(req, productId), fields, id);
  }

  @Post('units/:id/preview')
  preview(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('id', uuid) id: string,
    @Body() fields: PreviewUnitQuantityDto,
  ) {
    return this.configuration.preview(
      scope(req, productId),
      id,
      fields.quantity,
    );
  }

  @Patch(':section/:id/status')
  setStatus(
    @Req() req: Request,
    @Param('productId', uuid) productId: string,
    @Param('section', sectionPipe) section: ConfigurationSection,
    @Param('id', uuid) id: string,
    @Body() fields: CatalogStatusDto,
  ) {
    return this.configuration.setStatus(
      scope(req, productId),
      section,
      id,
      fields.isActive,
    );
  }
}
