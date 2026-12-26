import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateOrderCostDto,
  OrderCostListQueryDto,
  OrderProfitabilityQueryDto,
  ReplaceOrderCostDto,
  ResolveOrderCostRateQueryDto,
  UpdateOrderCostDto,
  VoidOrderCostDto,
} from './order-cost.dto';
import { OrderCostsService } from './order-costs.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    tenantId?: string;
  };
}

@ApiTags('order-costs')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/orders/:orderId/costs')
export class OrderCostsController {
  constructor(private readonly service: OrderCostsService) {}

  @Get()
  @ApiOperation({
    summary:
      'Consultar costos unificados (compras asignadas, gastos directos, manuales y estimados) y resumen por pedido',
  })
  getWorkspace(
    @Request() req: AuthenticatedRequest,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Query() query: OrderCostListQueryDto,
  ) {
    return this.service.getWorkspace(
      req.user.id,
      req.user.tenantId,
      orderId,
      query,
    );
  }

  @Get('profitability')
  @ApiOperation({
    summary:
      'Calcular rentabilidad individual del pedido (venta neta, cobros separados, costos reales/estimados, utilidad y margen)',
  })
  getProfitability(
    @Request() req: AuthenticatedRequest,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Query() query: OrderProfitabilityQueryDto,
  ) {
    return this.service.getProfitability(
      req.user.id,
      req.user.tenantId,
      orderId,
      query,
    );
  }

  @Get('resolve-rate')
  @ApiOperation({
    summary:
      'Resolver tasa de cambio vigente hacia moneda base y equivalencia hacia moneda del pedido',
  })
  resolveRate(
    @Request() req: AuthenticatedRequest,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Query() query: ResolveOrderCostRateQueryDto,
  ) {
    return this.service.resolveRate(
      req.user.id,
      req.user.tenantId,
      orderId,
      query,
    );
  }

  @Post()
  @ApiOperation({
    summary:
      'Registrar un costo manual directo, indirecto, estimado o consumo documentado de stock para el pedido',
  })
  create(
    @Request() req: AuthenticatedRequest,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: CreateOrderCostDto,
  ) {
    return this.service.create(req.user.id, req.user.tenantId, orderId, dto);
  }

  @Patch(':costId')
  @ApiOperation({ summary: 'Editar un costo manual activo del pedido' })
  update(
    @Request() req: AuthenticatedRequest,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('costId', ParseUUIDPipe) costId: string,
    @Body() dto: UpdateOrderCostDto,
  ) {
    return this.service.update(
      req.user.id,
      req.user.tenantId,
      orderId,
      costId,
      dto,
    );
  }

  @Post(':costId/replace')
  @ApiOperation({
    summary:
      'Sustituir un costo estimado activo por un costo real (compra asignada, gasto directo o manual) sin doble cómputo',
  })
  replaceEstimate(
    @Request() req: AuthenticatedRequest,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('costId', ParseUUIDPipe) costId: string,
    @Body() dto: ReplaceOrderCostDto,
  ) {
    return this.service.replaceEstimate(
      req.user.id,
      req.user.tenantId,
      orderId,
      costId,
      dto,
    );
  }

  @Post(':costId/void')
  @ApiOperation({
    summary:
      'Anular trazablemente un costo manual activo con motivo obligatorio',
  })
  voidCost(
    @Request() req: AuthenticatedRequest,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('costId', ParseUUIDPipe) costId: string,
    @Body() dto: VoidOrderCostDto,
  ) {
    return this.service.voidCost(
      req.user.id,
      req.user.tenantId,
      orderId,
      costId,
      dto,
    );
  }
}
