import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  TemplateHistoryDto,
  TemplateSelectionDto,
} from './catalog-templates.dto';
import { CatalogTemplatesService } from './catalog-templates.service';

type Request = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Plantillas empresariales')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/catalog-templates')
export class CatalogTemplatesController {
  constructor(private readonly templates: CatalogTemplatesService) {}

  @Get()
  @ApiOperation({
    summary:
      'Lista las plantillas activas y el estado de aprovisionamiento empresarial',
  })
  list(@Req() { user }: Request) {
    return this.templates.list(user.id, user.tenantId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta el contenido y estado de una plantilla' })
  detail(@Req() { user }: Request, @Param('id', uuid) id: string) {
    return this.templates.detail(user.id, user.tenantId, id);
  }

  @Post(':id/preview')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Calcula coincidencias, conflictos y dependencias sin persistir cambios',
  })
  preview(
    @Req() { user }: Request,
    @Param('id', uuid) id: string,
    @Body() dto: TemplateSelectionDto,
  ) {
    return this.templates.preview(user.id, user.tenantId, id, dto);
  }

  @Post(':id/apply')
  @ApiOperation({
    summary:
      'Registra una ejecución y su resultado, incluidos los fallos de aprovisionamiento',
  })
  apply(
    @Req() { user }: Request,
    @Param('id', uuid) id: string,
    @Body() dto: TemplateSelectionDto,
  ) {
    return this.templates.apply(user.id, user.tenantId, id, dto);
  }
}

@ApiTags('Plantillas empresariales')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/catalog-template-applications')
export class TemplateApplicationsController {
  constructor(private readonly templates: CatalogTemplatesService) {}

  @Get()
  @ApiOperation({
    summary: 'Consulta el historial paginado de la empresa activa',
  })
  list(@Req() { user }: Request, @Query() query: TemplateHistoryDto) {
    return this.templates.history(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta los resultados de una ejecución de la empresa activa',
  })
  detail(@Req() { user }: Request, @Param('id', uuid) id: string) {
    return this.templates.application(user.id, user.tenantId, id);
  }
}
