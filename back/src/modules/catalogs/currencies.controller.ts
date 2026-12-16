import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrenciesService } from './currencies.service';
import {
  CurrencyStatusDto,
  GlobalCurrencyListDto,
  GlobalCurrencyPageDto,
  TenantCurrencyListDto,
  TenantCurrencyPageDto,
  UpdateCurrencySettingsDto,
} from './currency.dto';

type CatalogRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Monedas')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso de catálogos no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/currencies')
export class CurrenciesController {
  constructor(private readonly currencies: CurrenciesService) {}

  @Get('global')
  @ApiOperation({
    summary: 'Consulta el catálogo global de monedas disponibles',
  })
  @ApiOkResponse({ type: GlobalCurrencyPageDto })
  global(
    @Req() { user }: CatalogRequest,
    @Query() query: GlobalCurrencyListDto,
  ) {
    return this.currencies.listGlobal(user.id, user.tenantId, query);
  }

  @Get()
  @ApiOperation({
    summary:
      'Pagina las monedas y consulta preferencias y restricciones de la empresa activa',
  })
  @ApiOkResponse({ type: TenantCurrencyPageDto })
  list(@Req() { user }: CatalogRequest, @Query() query: TenantCurrencyListDto) {
    return this.currencies.list(user.id, user.tenantId, query);
  }

  @Patch(':currencyId/status')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Habilita o deshabilita una moneda para la empresa activa',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description:
      'La disponibilidad global, una asignación o una restricción financiera impide el cambio.',
  })
  setStatus(
    @Req() { user }: CatalogRequest,
    @Param('currencyId', uuid) id: string,
    @Body() dto: CurrencyStatusDto,
  ) {
    return this.currencies.setStatus(
      user.id,
      user.tenantId,
      id.toLowerCase(),
      dto.enabled,
    );
  }

  @Patch('settings')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Actualiza en una transacción las preferencias monetarias enviadas',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description:
      'Configuración incompleta, moneda no elegible o moneda base protegida.',
  })
  updateSettings(
    @Req() { user }: CatalogRequest,
    @Body() dto: UpdateCurrencySettingsDto,
  ) {
    return this.currencies.updateSettings(user.id, user.tenantId, dto);
  }
}
