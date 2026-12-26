import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  CancelExpenseDto,
  CreateExpenseDto,
  ExpenseListQueryDto,
  ResolveExpenseRateQueryDto,
  UpdateExpenseDto,
} from './expense-payment.dto';
import { ExpensesService } from './expenses.service';

interface AuthenticatedRequest {
  user: {
    id: string;
    tenantId?: string;
  };
}

@Controller('tenants/active/expenses')
@UseGuards(AuthGuard('jwt'))
export class ExpensesController {
  constructor(private readonly service: ExpensesService) {}

  @Get('form-options')
  getFormOptions(@Request() req: AuthenticatedRequest) {
    return this.service.getFormOptions(req.user.id, req.user.tenantId);
  }

  @Get('resolve-rate')
  resolveRate(
    @Request() req: AuthenticatedRequest,
    @Query() query: ResolveExpenseRateQueryDto,
  ) {
    return this.service.resolveRate(req.user.id, req.user.tenantId, query);
  }

  @Get()
  list(
    @Request() req: AuthenticatedRequest,
    @Query() query: ExpenseListQueryDto,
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
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateExpenseDto) {
    return this.service.create(req.user.id, req.user.tenantId, dto);
  }

  @Patch(':id')
  update(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseDto,
  ) {
    return this.service.update(req.user.id, req.user.tenantId, id, dto);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelExpenseDto,
  ) {
    return this.service.cancel(req.user.id, req.user.tenantId, id, dto);
  }
}
