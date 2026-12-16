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
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { StandardCatalogListDto } from './catalog-page.dto';
import { CatalogStatusDto } from './catalog-record.dto';
import {
  CreateDeliveryMethodDto,
  DeliveryMethodPageDto,
  DeliveryMethodResponseDto,
  UpdateDeliveryMethodDto,
} from './delivery-method.dto';
import { DeliveryMethodsService } from './delivery-methods.service';

type CatalogRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Modalidades de entrega')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los parámetros o campos no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de catálogos no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/delivery-methods')
export class DeliveryMethodsController {
  constructor(private readonly methods: DeliveryMethodsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista paginada de modalidades de la empresa activa',
  })
  @ApiOkResponse({
    type: DeliveryMethodPageDto,
    description: 'Lista filtrada con indicadores del catálogo completo.',
  })
  list(
    @Req() { user }: CatalogRequest,
    @Query() query: StandardCatalogListDto,
  ) {
    return this.methods.list(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta una modalidad por UUID, incluso si está inactiva',
  })
  @ApiOkResponse({ type: DeliveryMethodResponseDto })
  @ApiNotFoundResponse({
    description: 'Modalidad no encontrada en la empresa activa.',
  })
  find(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string) {
    return this.methods.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea una modalidad de entrega' })
  @ApiCreatedResponse({ type: DeliveryMethodResponseDto })
  @ApiConflictResponse({
    description:
      'Ya existe una modalidad con ese nombre o código en la empresa.',
  })
  create(
    @Req() { user }: CatalogRequest,
    @Body() dto: CreateDeliveryMethodDto,
  ) {
    return this.methods.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita una modalidad de entrega' })
  @ApiOkResponse({ type: DeliveryMethodResponseDto })
  @ApiNotFoundResponse({
    description: 'Modalidad no encontrada en la empresa activa.',
  })
  @ApiConflictResponse({
    description:
      'Ya existe una modalidad con ese nombre o código en la empresa.',
  })
  update(
    @Req() { user }: CatalogRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateDeliveryMethodDto,
  ) {
    return this.methods.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activa o desactiva una modalidad' })
  @ApiOkResponse({ type: DeliveryMethodResponseDto })
  @ApiNotFoundResponse({
    description: 'Modalidad no encontrada en la empresa activa.',
  })
  setStatus(
    @Req() { user }: CatalogRequest,
    @Param('id', uuid) id: string,
    @Body() dto: CatalogStatusDto,
  ) {
    return this.methods.update(user.id, user.tenantId, id, dto);
  }
}
