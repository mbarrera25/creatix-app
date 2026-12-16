import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { TenantsService } from './tenants.service';
import { CreateTenantDto, UpdateTenantDto } from './dto';
import { CreateTenantUserDto, UpdateTenantUserDto } from './dto';
import { TenantUsersService } from './tenant-users.service';
import { TenantAuthorizationService } from './tenant-authorization.service';
import { CreateBranchDto, UpdateBranchDto } from './dto';
import { BranchesService } from './branches.service';
import { AuditService } from './audit.service';

@Controller('tenants')
@UseGuards(AuthGuard('jwt'))
export class TenantsController {
  constructor(
    private readonly tenants: TenantsService,
    private readonly tenantUsers: TenantUsersService,
    private readonly tenantAuthorization: TenantAuthorizationService,
    private readonly branches: BranchesService,
    private readonly audit: AuditService,
  ) {}

  @Post()
  create(
    @Req() request: { user: { platformRole?: string } },
    @Body() dto: CreateTenantDto,
  ) {
    if (!['ADMIN', 'SUPER_ADMIN'].includes(request.user.platformRole ?? '')) {
      throw new ForbiddenException('Se requiere autorización de plataforma');
    }
    return this.tenants.create(dto);
  }

  @Get()
  list(@Req() request: { user: { id: string } }) {
    return this.tenants.list(request.user.id);
  }

  @Get('active')
  findActive(@Req() request: { user: { id: string; tenantId?: string } }) {
    return this.tenants.findActive(request.user.id, request.user.tenantId);
  }

  @Get('active/permissions')
  getPermissions(@Req() request: { user: { id: string; tenantId?: string } }) {
    return this.tenantAuthorization.getPermissions(request.user.id, request.user.tenantId);
  }

  @Patch('active')
  updateActive(
    @Req() request: { user: { id: string; tenantId?: string } },
    @Body() dto: UpdateTenantDto,
  ) {
    return this.tenants.updateActive(request.user.id, request.user.tenantId, dto);
  }

  @Get('active/users')
  listUsers(@Req() request: { user: { id: string; tenantId?: string } }) {
    return this.tenantUsers.list(request.user.id, request.user.tenantId);
  }

  @Post('active/users')
  createUser(
    @Req() request: { user: { id: string; tenantId?: string } },
    @Body() dto: CreateTenantUserDto,
  ) {
    return this.tenantUsers.create(request.user.id, request.user.tenantId, dto);
  }

  @Patch('active/users/:memberUserId')
  updateUserRole(
    @Req() request: { user: { id: string; tenantId?: string } },
    @Param('memberUserId') memberUserId: string,
    @Body() dto: UpdateTenantUserDto,
  ) {
    return this.tenantUsers.updateRole(request.user.id, request.user.tenantId, memberUserId, dto);
  }

  @Patch('active/users/:memberUserId/deactivate')
  deactivateUser(
    @Req() request: { user: { id: string; tenantId?: string } },
    @Param('memberUserId') memberUserId: string,
  ) {
    return this.tenantUsers.deactivate(request.user.id, request.user.tenantId, memberUserId);
  }

  @Get('active/branches')
  listBranches(@Req() request: { user: { id: string; tenantId?: string } }) {
    return this.branches.list(request.user.id, request.user.tenantId);
  }

  @Post('active/branches')
  createBranch(
    @Req() request: { user: { id: string; tenantId?: string } },
    @Body() dto: CreateBranchDto,
  ) {
    return this.branches.create(request.user.id, request.user.tenantId, dto);
  }

  @Patch('active/branches/:branchId')
  updateBranch(
    @Req() request: { user: { id: string; tenantId?: string } },
    @Param('branchId') branchId: string,
    @Body() dto: UpdateBranchDto,
  ) {
    return this.branches.update(request.user.id, request.user.tenantId, branchId, dto);
  }

  @Patch('active/branches/:branchId/deactivate')
  deactivateBranch(
    @Req() request: { user: { id: string; tenantId?: string } },
    @Param('branchId') branchId: string,
  ) {
    return this.branches.deactivate(request.user.id, request.user.tenantId, branchId);
  }

  @Get('active/audit')
  listAudit(@Req() request: { user: { id: string; tenantId?: string } }) {
    return this.audit.list(request.user.id, request.user.tenantId);
  }

  @Get(':id')
  findOne(@Req() request: { user: { id: string } }, @Param('id') id: string) {
    return this.tenants.findOne(request.user.id, id);
  }
}
