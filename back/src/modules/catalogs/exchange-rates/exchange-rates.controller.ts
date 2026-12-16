import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import {
  CreateExchangeRateDto,
  ExchangeRateListDto,
  ResolveExchangeRateDto,
  UpdateExchangeRateSettingsDto,
} from './exchange-rate.dto';
import { ExchangeRateSyncService } from './exchange-rate-sync.service';
import { ExchangeRateScheduler } from './exchange-rate.scheduler';
import { ExchangeRatesService } from './exchange-rates.service';

type CatalogRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Tasas de cambio')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/catalogs/exchange-rates')
export class ExchangeRatesController {
  constructor(
    private readonly rates: ExchangeRatesService,
    private readonly sync: ExchangeRateSyncService,
    private readonly scheduler: ExchangeRateScheduler,
  ) {}

  @Get()
  list(@Req() { user }: CatalogRequest, @Query() query: ExchangeRateListDto) {
    return this.rates.list(user.id, user.tenantId, query);
  }

  @Get('history')
  history(
    @Req() { user }: CatalogRequest,
    @Query() query: ExchangeRateListDto,
  ) {
    return this.rates.list(user.id, user.tenantId, query);
  }

  @Get('resolve')
  resolve(
    @Req() { user }: CatalogRequest,
    @Query() query: ResolveExchangeRateDto,
  ) {
    return this.rates.resolveRequest(user.id, user.tenantId, query);
  }

  @Get('indicators')
  indicators(@Req() { user }: CatalogRequest) {
    return this.rates.indicators(user.id, user.tenantId);
  }

  @Get('settings')
  async settings(@Req() { user }: CatalogRequest) {
    return {
      ...(await this.sync.configuration(user.id, user.tenantId)),
      schedule: this.scheduler.schedule,
    };
  }

  @Patch('settings')
  @HttpCode(204)
  update(
    @Req() { user }: CatalogRequest,
    @Body() dto: UpdateExchangeRateSettingsDto,
  ) {
    return this.sync.update(user.id, user.tenantId, dto);
  }

  @Get('sync')
  async status(@Req() { user }: CatalogRequest) {
    const { lastRun } = await this.sync.configuration(user.id, user.tenantId);
    return { lastRun };
  }

  @Post('sync')
  @HttpCode(200)
  synchronize(@Req() { user }: CatalogRequest) {
    return this.sync.run({ userId: user.id, tenantId: user.tenantId });
  }

  @Post()
  create(@Req() { user }: CatalogRequest, @Body() dto: CreateExchangeRateDto) {
    return this.rates.create(user.id, user.tenantId, dto);
  }

  @Get(':id')
  detail(@Req() { user }: CatalogRequest, @Param('id', uuid) id: string) {
    return this.rates.detail(user.id, user.tenantId, id);
  }
}
