import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBadRequestResponse, ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CatalogRecordDto, CatalogStatusDto } from './catalog-record.dto';
import {
  ActivePersonalizationTechniqueListDto, PersonalizationTechniqueListDto, PersonalizationTechniquePageDto,
  PersonalizationTechniqueResponseDto, UpdatePersonalizationTechniqueDto,
} from './personalization-technique.dto';
import { PersonalizationTechniquesService } from './personalization-techniques.service';

type CatalogRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Técnicas de personalización')
@ApiBearerAuth()
@ApiBadRequestResponse({ description: 'Los parámetros o campos no son válidos.' })
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({ description: 'Empresa activa o permiso de catálogos no disponible.' })
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/personalization-techniques')
export class PersonalizationTechniquesController {
  constructor(private readonly techniques: PersonalizationTechniquesService) {}

  @Get()
  @ApiOperation({ summary: 'Lista paginada de técnicas de la empresa activa' })
  @ApiOkResponse({ type: PersonalizationTechniquePageDto, description: 'Lista filtrada con indicadores del catálogo completo.' })
  list(@Req() { user }: CatalogRequest, @Query() query: PersonalizationTechniqueListDto) {
    return this.techniques.list(user.id, user.tenantId, query);
  }

  @Get('active')
  @ApiOperation({ summary: 'Lista paginada de técnicas activas para nuevas asociaciones' })
  @ApiOkResponse({ type: PersonalizationTechniquePageDto, description: 'Técnicas activas e indicadores del catálogo completo.' })
  listActive(@Req() { user }: CatalogRequest, @Query() query: ActivePersonalizationTechniqueListDto) {
    return this.techniques.list(user.id, user.tenantId, { ...query, status: 'active' });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta una técnica por UUID, incluso si está inactiva' })
  @ApiOkResponse({ type: PersonalizationTechniqueResponseDto })
  @ApiNotFoundResponse({ description: 'Técnica no encontrada en la empresa activa.' })
  find(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string) {
    return this.techniques.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea una técnica de personalización' })
  @ApiCreatedResponse({ type: PersonalizationTechniqueResponseDto })
  @ApiConflictResponse({ description: 'Ya existe una técnica con ese nombre o código en la empresa.' })
  create(@Req() { user }: CatalogRequest, @Body() dto: CatalogRecordDto) {
    return this.techniques.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita una técnica de personalización' })
  @ApiOkResponse({ type: PersonalizationTechniqueResponseDto })
  @ApiNotFoundResponse({ description: 'Técnica no encontrada en la empresa activa.' })
  @ApiConflictResponse({ description: 'Ya existe una técnica con ese nombre o código en la empresa.' })
  update(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string, @Body() dto: UpdatePersonalizationTechniqueDto) {
    return this.techniques.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activa o desactiva una técnica' })
  @ApiOkResponse({ type: PersonalizationTechniqueResponseDto })
  @ApiNotFoundResponse({ description: 'Técnica no encontrada en la empresa activa.' })
  setStatus(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string, @Body() dto: CatalogStatusDto) {
    return this.techniques.update(user.id, user.tenantId, id, dto);
  }
}
