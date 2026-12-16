import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from './tenant.entity';
import { User } from './user.entity';
import { TenantMembership } from './tenant-membership.entity';
import { TenantUsersService } from './tenant-users.service';
import { TenantAuthorizationService } from './tenant-authorization.service';
import { Branch } from './branch.entity';
import { AuditLog } from './audit-log.entity';
import { BranchesService } from './branches.service';
import { AuditService } from './audit.service';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

@Module({
  imports: [TypeOrmModule.forFeature([Tenant, User, TenantMembership, Branch, AuditLog])],
  controllers: [TenantsController],
  providers: [TenantsService, TenantUsersService, TenantAuthorizationService, BranchesService, AuditService],
  exports: [TenantsService, TenantUsersService, TenantAuthorizationService, BranchesService, AuditService],
})
export class TenantsModule {}
