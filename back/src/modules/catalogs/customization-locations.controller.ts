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
  CreateCustomizationLocationDto,
  CustomizationLocationPageDto,
  CustomizationLocationResponseDto,
  UpdateCustomizationLocationDto,
} from './customization-location.dto';
import { CustomizationLocationsService } from './customization-locations.service';

type CatalogRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Ubicaciones de personalización')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los parámetros o campos no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de catálogos no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/customization-locations')
export class CustomizationLocationsController {
  constructor(private readonly locations: CustomizationLocationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista paginada de ubicaciones de la empresa activa',
  })
  @ApiOkResponse({
    type: CustomizationLocationPageDto,
    description: 'Lista filtrada con indicadores del catálogo completo.',
  })
  list(
    @Req() { user }: CatalogRequest,
    @Query() query: StandardCatalogListDto,
  ) {
    return this.locations.list(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta una ubicación por UUID, incluso si está inactiva',
  })
  @ApiOkResponse({ type: CustomizationLocationResponseDto })
  @ApiNotFoundResponse({
    description: 'Ubicación no encontrada en la empresa activa.',
  })
  find(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string) {
    return this.locations.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea una ubicación de personalización' })
  @ApiCreatedResponse({ type: CustomizationLocationResponseDto })
  @ApiConflictResponse({
    description:
      'Ya existe una ubicación con ese nombre o código en la empresa.',
  })
  create(
    @Req() { user }: CatalogRequest,
    @Body() dto: CreateCustomizationLocationDto,
  ) {
    return this.locations.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita una ubicación de personalización' })
  @ApiOkResponse({ type: CustomizationLocationResponseDto })
  @ApiNotFoundResponse({
    description: 'Ubicación no encontrada en la empresa activa.',
  })
  @ApiConflictResponse({
    description:
      'Ya existe una ubicación con ese nombre o código en la empresa.',
  })
  update(
    @Req() { user }: CatalogRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateCustomizationLocationDto,
  ) {
    return this.locations.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activa o desactiva una ubicación' })
  @ApiOkResponse({ type: CustomizationLocationResponseDto })
  @ApiNotFoundResponse({
    description: 'Ubicación no encontrada en la empresa activa.',
  })
  setStatus(
    @Req() { user }: CatalogRequest,
    @Param('id', uuid) id: string,
    @Body() dto: CatalogStatusDto,
  ) {
    return this.locations.update(user.id, user.tenantId, id, dto);
  }
}
