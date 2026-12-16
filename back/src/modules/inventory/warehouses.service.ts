import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { Branch } from '../tenants/branch.entity';
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { WarehouseDeactivationRestrictions } from './warehouse-deactivation-restrictions';
import { WarehouseLocation } from './warehouse-location.entity';
import { WarehouseLocationsService } from './warehouse-locations.service';
import {
  CreateWarehouseDto,
  UpdateWarehouseDto,
  WarehouseListQueryDto,
  WarehousePageDto,
  WarehouseResponseDto,
  WarehouseStatsDto,
} from './warehouse.dto';
import {
  DEFAULT_WAREHOUSE_LOCATION_CODE,
  Warehouse,
  WarehouseType,
} from './warehouse.entity';

type WarehouseRow = Warehouse & {
  branchName: string;
  defaultLocationId?: string | null;
};

@Injectable()
export class WarehousesService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
    private readonly restrictions: WarehouseDeactivationRestrictions,
    private readonly locations: WarehouseLocationsService,
  ) {}

  async list(
    userId: string,
    tenantId: string | undefined,
    query: WarehouseListQueryDto,
  ): Promise<WarehousePageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;
      const sort = query.sort ?? 'name';

      const qb = manager
        .createQueryBuilder(Warehouse, 'w')
        .innerJoin(
          Branch,
          'b',
          'b.id = w."branchId" AND b."tenantId" = w."tenantId"',
        )
        .leftJoin(
          WarehouseLocation,
          'dl',
          'dl."warehouseId" = w.id AND dl."tenantId" = w."tenantId" AND dl."isDefault" = true',
        )
        .where('w."tenantId" = :tenantId', { tenantId: tenant.id });

      if (query.status === 'active') {
        qb.andWhere('w."isActive" = true');
      } else if (query.status === 'inactive') {
        qb.andWhere('w."isActive" = false');
      }

      if (query.type) {
        qb.andWhere('w.type = :type', { type: query.type });
      }

      if (query.branchId) {
        qb.andWhere('w."branchId" = :branchId', { branchId: query.branchId });
      }

      if (query.search) {
        qb.andWhere(
          '(w.code ILIKE :search OR w.name ILIKE :search OR b.name ILIKE :search)',
          { search: `%${query.search}%` },
        );
      }

      const sortColumn = sort.endsWith('code') ? 'w.code' : 'w.name';
      const sortDir = sort.startsWith('-') ? 'DESC' : 'ASC';

      const total = await qb.getCount();

      const raw = await qb
        .select([
          'w.id AS "id"',
          'w."tenantId" AS "tenantId"',
          'w."branchId" AS "branchId"',
          'b.name AS "branchName"',
          'w.code AS "code"',
          'w.name AS "name"',
          'w.description AS "description"',
          'w.type AS "type"',
          'w."isTransit" AS "isTransit"',
          'w."isDefault" AS "isDefault"',
          'w."isActive" AS "isActive"',
          'dl.id AS "defaultLocationId"',
          'w."createdAt" AS "createdAt"',
          'w."updatedAt" AS "updatedAt"',
        ])
        .orderBy(sortColumn, sortDir)
        .addOrderBy('w.id', 'ASC')
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .getRawMany<WarehouseRow>();

      const statsRow = await manager
        .createQueryBuilder(Warehouse, 'w')
        .select('COUNT(*)::int', 'total')
        .addSelect('COUNT(*) FILTER (WHERE w."isActive" = true)::int', 'active')
        .addSelect(
          'COUNT(*) FILTER (WHERE w."isActive" = false)::int',
          'inactive',
        )
        .addSelect(
          'COUNT(*) FILTER (WHERE w.type = :physical)::int',
          'physical',
        )
        .addSelect('COUNT(*) FILTER (WHERE w.type = :virtual)::int', 'virtual')
        .where('w."tenantId" = :tenantId', {
          tenantId: tenant.id,
          physical: WarehouseType.PHYSICAL,
          virtual: WarehouseType.VIRTUAL,
        })
        .getRawOne<WarehouseStatsDto>();

      return {
        items: raw.map((row) => this.toDto(row)),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        stats: statsRow ?? {
          total: 0,
          active: 0,
          inactive: 0,
          physical: 0,
          virtual: 0,
        },
      };
    });
  }

  async find(
    userId: string,
    tenantId: string | undefined,
    id: string,
  ): Promise<WarehouseResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      return this.loadWarehouseDto(manager, tenant.id, id);
    });
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    dto: CreateWarehouseDto,
  ): Promise<WarehouseResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_MANAGE,
        true,
      );

      await this.requireActiveBranch(manager, tenant.id, dto.branchId);

      const type = dto.type ?? WarehouseType.PHYSICAL;
      const isTransit = dto.isTransit ?? false;
      const isDefault = dto.isDefault ?? false;

      this.validateWarehouseFlags(type, isTransit, isDefault, true);

      if (isDefault) {
        await this.clearDefaultWarehouse(manager, tenant.id);
      }

      const warehouse = manager.create(Warehouse, {
        tenantId: tenant.id,
        branchId: dto.branchId,
        code: dto.code,
        name: dto.name,
        description: dto.description ?? null,
        type,
        isTransit,
        isDefault,
        isActive: true,
      });

      const saved = await this.saveHandlingConflict(manager, warehouse);

      await this.locations.ensureDefaultLocation(manager, tenant.id, saved.id);

      await this.audit.log(
        tenant.id,
        userId,
        'WAREHOUSE_CREATED',
        'Warehouse',
        saved.id,
        {
          code: saved.code,
          name: saved.name,
          branchId: saved.branchId,
          type: saved.type,
          isTransit: saved.isTransit,
          isDefault: saved.isDefault,
        },
        manager,
      );

      return this.loadWarehouseDto(manager, tenant.id, saved.id);
    });
  }

  async update(
    userId: string,
    tenantId: string | undefined,
    id: string,
    dto: UpdateWarehouseDto,
  ): Promise<WarehouseResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_MANAGE,
        true,
      );

      const warehouse = await manager.findOne(Warehouse, {
        where: { id, tenantId: tenant.id },
      });
      if (!warehouse) {
        throw new NotFoundException('Almacén no encontrado.');
      }

      if (dto.branchId !== undefined && dto.branchId !== warehouse.branchId) {
        await this.requireActiveBranch(manager, tenant.id, dto.branchId);
        warehouse.branchId = dto.branchId;
      }

      const nextType = dto.type ?? warehouse.type;
      const nextTransit =
        dto.isTransit !== undefined
          ? dto.isTransit
          : nextType === WarehouseType.PHYSICAL
            ? false
            : warehouse.isTransit;
      const nextDefault = dto.isDefault ?? warehouse.isDefault;

      this.validateWarehouseFlags(
        nextType,
        nextTransit,
        nextDefault,
        warehouse.isActive,
      );

      if (nextDefault && !warehouse.isDefault) {
        await this.clearDefaultWarehouse(manager, tenant.id, warehouse.id);
      }

      if (dto.code !== undefined) warehouse.code = dto.code;
      if (dto.name !== undefined) warehouse.name = dto.name;
      if (dto.description !== undefined) {
        warehouse.description = dto.description;
      }
      warehouse.type = nextType;
      warehouse.isTransit = nextTransit;
      warehouse.isDefault = nextDefault;

      await this.saveHandlingConflict(manager, warehouse);

      await this.audit.log(
        tenant.id,
        userId,
        'WAREHOUSE_UPDATED',
        'Warehouse',
        warehouse.id,
        {
          code: warehouse.code,
          name: warehouse.name,
          branchId: warehouse.branchId,
          type: warehouse.type,
          isTransit: warehouse.isTransit,
          isDefault: warehouse.isDefault,
        },
        manager,
      );

      return this.loadWarehouseDto(manager, tenant.id, warehouse.id);
    });
  }

  async setStatus(
    userId: string,
    tenantId: string | undefined,
    id: string,
    isActive: boolean,
  ): Promise<WarehouseResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_MANAGE,
        true,
      );

      const warehouse = await manager.findOne(Warehouse, {
        where: { id, tenantId: tenant.id },
      });
      if (!warehouse) {
        throw new NotFoundException('Almacén no encontrado.');
      }

      if (warehouse.isActive !== isActive) {
        if (!isActive) {
          const blocker = await this.restrictions.findBlocker(
            manager,
            tenant,
            warehouse.id,
          );
          if (blocker) {
            throw new ConflictException(blocker);
          }
          warehouse.isDefault = false;
        }
        warehouse.isActive = isActive;
        await manager.save(Warehouse, warehouse);

        await this.audit.log(
          tenant.id,
          userId,
          isActive ? 'WAREHOUSE_ACTIVATED' : 'WAREHOUSE_DEACTIVATED',
          'Warehouse',
          warehouse.id,
          { code: warehouse.code, isActive },
          manager,
        );
      }

      return this.loadWarehouseDto(manager, tenant.id, warehouse.id);
    });
  }

  private async requireTenant(
    manager: EntityManager,
    userId: string,
    tenantId: string | undefined,
    permission:
      TenantPermission.CATALOGS_VIEW | TenantPermission.CATALOGS_MANAGE,
    lock = false,
  ): Promise<Tenant> {
    if (!tenantId) {
      throw new ForbiddenException('Empresa activa no disponible.');
    }
    await this.authorization.requirePermission(
      userId,
      tenantId,
      permission,
      manager,
    );
    const tenant = await manager.findOne(Tenant, {
      where: { id: tenantId, status: TenantStatus.ACTIVE },
      ...(lock ? ({ lock: { mode: 'for_no_key_update' } } as const) : {}),
    });
    if (!tenant) {
      throw new ForbiddenException('Empresa activa no disponible.');
    }
    return tenant;
  }

  private async requireActiveBranch(
    manager: EntityManager,
    tenantId: string,
    branchId: string,
  ): Promise<Branch> {
    const branch = await manager.findOne(Branch, {
      where: { id: branchId, tenantId, isActive: true },
    });
    if (!branch) {
      throw new BadRequestException(
        'La sucursal seleccionada no pertenece a la empresa activa o está inactiva.',
      );
    }
    return branch;
  }

  private validateWarehouseFlags(
    type: WarehouseType,
    isTransit: boolean,
    isDefault: boolean,
    isActive: boolean,
  ) {
    if (isTransit && type !== WarehouseType.VIRTUAL) {
      throw new BadRequestException(
        'Solo los almacenes virtuales pueden marcarse como tránsito.',
      );
    }
    if (isDefault && !isActive) {
      throw new BadRequestException(
        'Un almacén inactivo no puede marcarse como predeterminado.',
      );
    }
    if (isDefault && isTransit) {
      throw new BadRequestException(
        'Un almacén virtual de tránsito no puede ser predeterminado.',
      );
    }
  }

  private async clearDefaultWarehouse(
    manager: EntityManager,
    tenantId: string,
    excludeId?: string,
  ) {
    const qb = manager
      .createQueryBuilder()
      .update(Warehouse)
      .set({ isDefault: false })
      .where('"tenantId" = :tenantId AND "isDefault" = true', { tenantId });
    if (excludeId) {
      qb.andWhere('id <> :excludeId', { excludeId });
    }
    await qb.execute();
  }

  private async saveHandlingConflict(
    manager: EntityManager,
    warehouse: Warehouse,
  ): Promise<Warehouse> {
    try {
      return await manager.save(Warehouse, warehouse);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string } | undefined)?.code === '23505'
      ) {
        throw new ConflictException(
          'Ya existe un almacén con ese código en la empresa.',
        );
      }
      throw error;
    }
  }

  private async loadWarehouseDto(
    manager: EntityManager,
    tenantId: string,
    id: string,
  ): Promise<WarehouseResponseDto> {
    const row = await manager
      .createQueryBuilder(Warehouse, 'w')
      .innerJoin(
        Branch,
        'b',
        'b.id = w."branchId" AND b."tenantId" = w."tenantId"',
      )
      .leftJoin(
        WarehouseLocation,
        'dl',
        'dl."warehouseId" = w.id AND dl."tenantId" = w."tenantId" AND dl."isDefault" = true',
      )
      .select([
        'w.id AS "id"',
        'w."tenantId" AS "tenantId"',
        'w."branchId" AS "branchId"',
        'b.name AS "branchName"',
        'w.code AS "code"',
        'w.name AS "name"',
        'w.description AS "description"',
        'w.type AS "type"',
        'w."isTransit" AS "isTransit"',
        'w."isDefault" AS "isDefault"',
        'w."isActive" AS "isActive"',
        'dl.id AS "defaultLocationId"',
        'w."createdAt" AS "createdAt"',
        'w."updatedAt" AS "updatedAt"',
      ])
      .where('w."tenantId" = :tenantId AND w.id = :id', { tenantId, id })
      .getRawOne<WarehouseRow>();

    if (!row) {
      throw new NotFoundException('Almacén no encontrado.');
    }
    return this.toDto(row);
  }

  private toDto(row: WarehouseRow): WarehouseResponseDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      branchName: row.branchName,
      code: row.code,
      name: row.name,
      description: row.description,
      type: row.type,
      isTransit: Boolean(row.isTransit),
      countsTowardAvailable:
        row.type === WarehouseType.PHYSICAL && !row.isTransit,
      isDefault: Boolean(row.isDefault),
      isActive: Boolean(row.isActive),
      defaultLocationId: row.defaultLocationId ?? null,
      defaultLocationCode: DEFAULT_WAREHOUSE_LOCATION_CODE,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
