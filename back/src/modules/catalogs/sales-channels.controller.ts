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
import { SortableCatalogListDto } from './catalog-page.dto';
import { CatalogStatusDto } from './catalog-record.dto';
import {
  CreateSalesChannelDto,
  SalesChannelPageDto,
  SalesChannelResponseDto,
  UpdateSalesChannelDto,
} from './sales-channel.dto';
import { SalesChannelsService } from './sales-channels.service';

type CatalogRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Canales de venta')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los parámetros o campos no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de catálogos no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/sales-channels')
export class SalesChannelsController {
  constructor(private readonly channels: SalesChannelsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista paginada de canales de la empresa activa',
  })
  @ApiOkResponse({
    type: SalesChannelPageDto,
    description: 'Lista filtrada con indicadores del catálogo completo.',
  })
  list(
    @Req() { user }: CatalogRequest,
    @Query() query: SortableCatalogListDto,
  ) {
    return this.channels.list(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta un canal por UUID, incluso si está inactivo',
  })
  @ApiOkResponse({ type: SalesChannelResponseDto })
  @ApiNotFoundResponse({
    description: 'Canal no encontrado en la empresa activa.',
  })
  find(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string) {
    return this.channels.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea un canal de venta' })
  @ApiCreatedResponse({ type: SalesChannelResponseDto })
  @ApiConflictResponse({
    description: 'Ya existe un canal con ese nombre o código en la empresa.',
  })
  create(@Req() { user }: CatalogRequest, @Body() dto: CreateSalesChannelDto) {
    return this.channels.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita un canal de venta' })
  @ApiOkResponse({ type: SalesChannelResponseDto })
  @ApiNotFoundResponse({
    description: 'Canal no encontrado en la empresa activa.',
  })
  @ApiConflictResponse({
    description: 'Ya existe un canal con ese nombre o código en la empresa.',
  })
  update(
    @Req() { user }: CatalogRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateSalesChannelDto,
  ) {
    return this.channels.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activa o desactiva un canal' })
  @ApiOkResponse({ type: SalesChannelResponseDto })
  @ApiNotFoundResponse({
    description: 'Canal no encontrado en la empresa activa.',
  })
  setStatus(
    @Req() { user }: CatalogRequest,
    @Param('id', uuid) id: string,
    @Body() dto: CatalogStatusDto,
  ) {
    return this.channels.update(user.id, user.tenantId, id, dto);
  }
}
