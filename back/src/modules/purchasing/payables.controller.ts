import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  PayablesListQueryDto,
  ResolvePaymentRateQueryDto,
  SupplierPaymentsQueryDto,
} from './expense-payment.dto';
import { PurchasePaymentsService } from './purchase-payments.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    tenantId?: string;
  };
}

@Controller('tenants/active/payables')
@UseGuards(AuthGuard('jwt'))
export class PayablesController {
  constructor(private readonly service: PurchasePaymentsService) {}

  @Get('resolve-rate')
  resolvePaymentRate(
    @Request() req: AuthenticatedRequest,
    @Query() query: ResolvePaymentRateQueryDto,
  ) {
    return this.service.resolvePaymentRate(
      req.user.id,
      req.user.tenantId,
      query,
    );
  }

  @Get('suppliers/:supplierId/payments')
  listSupplierPayments(
    @Request() req: AuthenticatedRequest,
    @Param('supplierId', ParseUUIDPipe) supplierId: string,
    @Query() query: SupplierPaymentsQueryDto,
  ) {
    return this.service.listSupplierPayments(
      req.user.id,
      req.user.tenantId,
      supplierId,
      query,
    );
  }

  @Get()
  list(
    @Request() req: AuthenticatedRequest,
    @Query() query: PayablesListQueryDto,
  ) {
    return this.service.listPayables(req.user.id, req.user.tenantId, query);
  }
}
