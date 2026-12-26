import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  CreatePurchasePaymentDto,
  ReversePurchasePaymentDto,
} from './expense-payment.dto';
import {
  CreatePurchaseReceptionDto,
  PurchaseOrderOptionsQueryDto,
  ReversePurchaseReceptionDto,
  SetPurchaseLineAllocationsDto,
} from './purchase-operations.dto';
import { PurchaseOperationsService } from './purchase-operations.service';
import { PurchasePaymentsService } from './purchase-payments.service';
import {
  CancelPurchaseDto,
  CreatePurchaseDto,
  PurchaseCatalogQueryDto,
  PurchaseListQueryDto,
  PurchasingDashboardQueryDto,
  ResolvePurchaseRateQueryDto,
  UpdatePurchaseDto,
} from './purchase.dto';
import { PurchasingDashboardService } from './purchasing-dashboard.service';
import { PurchasesService } from './purchases.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    tenantId?: string;
  };
}

@Controller('tenants/active/purchases')
@UseGuards(AuthGuard('jwt'))
export class PurchasesController {
  constructor(
    private readonly service: PurchasesService,
    private readonly dashboard: PurchasingDashboardService,
    private readonly operations: PurchaseOperationsService,
    private readonly payments: PurchasePaymentsService,
  ) {}

  @Get('dashboard')
  getDashboard(
    @Request() req: AuthenticatedRequest,
    @Query() query: PurchasingDashboardQueryDto,
  ) {
    return this.dashboard.getDashboard(req.user.id, req.user.tenantId, query);
  }

  @Get('form-options')
  getFormOptions(@Request() req: AuthenticatedRequest) {
    return this.service.getFormOptions(req.user.id, req.user.tenantId);
  }

  @Get('catalog-variants')
  searchCatalogVariants(
    @Request() req: AuthenticatedRequest,
    @Query() query: PurchaseCatalogQueryDto,
  ) {
    return this.service.searchCatalogVariants(
      req.user.id,
      req.user.tenantId,
      query,
    );
  }

  @Get('resolve-rate')
  resolveRate(
    @Request() req: AuthenticatedRequest,
    @Query() query: ResolvePurchaseRateQueryDto,
  ) {
    return this.service.resolveRate(req.user.id, req.user.tenantId, query);
  }

  @Get('order-options')
  getOrderOptions(
    @Request() req: AuthenticatedRequest,
    @Query() query: PurchaseOrderOptionsQueryDto,
  ) {
    return this.operations.getOrderOptions(
      req.user.id,
      req.user.tenantId,
      query,
    );
  }

  @Get('reception-options')
  getReceptionOptions(@Request() req: AuthenticatedRequest) {
    return this.operations.getReceptionOptions(req.user.id, req.user.tenantId);
  }

  @Get()
  list(
    @Request() req: AuthenticatedRequest,
    @Query() query: PurchaseListQueryDto,
  ) {
    return this.service.list(req.user.id, req.user.tenantId, query);
  }

  @Get(':id')
  find(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.find(req.user.id, req.user.tenantId, id);
  }

  @Post()
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreatePurchaseDto) {
    return this.service.create(req.user.id, req.user.tenantId, dto);
  }

  @Patch(':id')
  update(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePurchaseDto,
  ) {
    return this.service.update(req.user.id, req.user.tenantId, id, dto);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  confirm(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.confirm(req.user.id, req.user.tenantId, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelPurchaseDto,
  ) {
    return this.service.cancel(req.user.id, req.user.tenantId, id, dto);
  }

  @Put(':id/lines/:lineId/allocations')
  async setLineAllocations(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body() dto: SetPurchaseLineAllocationsDto,
  ) {
    await this.operations.setLineAllocations(
      req.user.id,
      req.user.tenantId,
      id,
      lineId,
      dto,
    );
    return this.service.find(req.user.id, req.user.tenantId, id);
  }

  @Post(':id/receptions')
  async createReception(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePurchaseReceptionDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    await this.operations.createReception(
      req.user.id,
      req.user.tenantId,
      id,
      dto,
      idempotencyKey,
    );
    return this.service.find(req.user.id, req.user.tenantId, id);
  }

  @Post(':id/receptions/:receptionId/reverse')
  @HttpCode(HttpStatus.OK)
  async reverseReception(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('receptionId', ParseUUIDPipe) receptionId: string,
    @Body() dto: ReversePurchaseReceptionDto,
  ) {
    await this.operations.reverseReception(
      req.user.id,
      req.user.tenantId,
      id,
      receptionId,
      dto,
    );
    return this.service.find(req.user.id, req.user.tenantId, id);
  }

  @Post(':id/payments')
  async recordPayment(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePurchasePaymentDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    await this.payments.recordPayment(
      req.user.id,
      req.user.tenantId,
      id,
      dto,
      idempotencyKey,
    );
    return this.service.find(req.user.id, req.user.tenantId, id);
  }

  @Post(':id/payments/:paymentId/reverse')
  @HttpCode(HttpStatus.OK)
  async reversePayment(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() dto: ReversePurchasePaymentDto,
  ) {
    await this.payments.reversePayment(
      req.user.id,
      req.user.tenantId,
      id,
      paymentId,
      dto,
    );
    return this.service.find(req.user.id, req.user.tenantId, id);
  }
}
