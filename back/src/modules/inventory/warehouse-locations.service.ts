import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import {
  TenantAuthorizationService,
  TenantPermission,
} from '../tenants/tenant-authorization.service';
import { Tenant, TenantStatus } from '../tenants/tenant.entity';
import { WarehouseLocationDeactivationRestrictions } from './warehouse-location-deactivation-restrictions';
import {
  CreateWarehouseLocationDto,
  UpdateWarehouseLocationDto,
  WarehouseLocationListQueryDto,
  WarehouseLocationPageDto,
  WarehouseLocationResponseDto,
  WarehouseLocationStatsDto,
} from './warehouse-location.dto';
import { WarehouseLocation } from './warehouse-location.entity';
import {
  DEFAULT_WAREHOUSE_LOCATION_CODE,
  DEFAULT_WAREHOUSE_LOCATION_NAME,
  Warehouse,
} from './warehouse.entity';

type LocationRow = WarehouseLocation & {
  warehouseCode: string;
  warehouseName: string;
  parentCode: string | null;
  parentName: string | null;
};

@Injectable()
export class WarehouseLocationsService {
  constructor(
    private readonly database: DataSource,
    private readonly authorization: TenantAuthorizationService,
    private readonly audit: AuditService,
    private readonly restrictions: WarehouseLocationDeactivationRestrictions,
  ) {}

  /**
   * Garantiza de forma idempotente la ubicación lógica predeterminada GENERAL
   * para un almacén dentro de la transacción activa.
   */
  async ensureDefaultLocation(
    manager: EntityManager,
    tenantId: string,
    warehouseId: string,
  ): Promise<WarehouseLocation> {
    await manager.query(
      `INSERT INTO "warehouse_locations"
        ("tenantId", "warehouseId", "parentId", "code", "name", "description", "isDefault", "isActive")
       VALUES ($1, $2, NULL, $3, $4, $5, true, true)
       ON CONFLICT DO NOTHING`,
      [
        tenantId,
        warehouseId,
        DEFAULT_WAREHOUSE_LOCATION_CODE,
        DEFAULT_WAREHOUSE_LOCATION_NAME,
        'Ubicación lógica predeterminada del almacén.',
      ],
    );
    return manager.findOneByOrFail(WarehouseLocation, {
      tenantId,
      warehouseId,
      isDefault: true,
    });
  }

  async resolveLocationOrDefault(
    manager: EntityManager,
    tenantId: string,
    warehouseId: string,
    locationId?: string | null,
  ): Promise<WarehouseLocation> {
    if (!locationId) {
      return this.ensureDefaultLocation(manager, tenantId, warehouseId);
    }
    const location = await manager.findOne(WarehouseLocation, {
      where: { id: locationId, tenantId, warehouseId },
    });
    if (!location) {
      throw new BadRequestException(
        'La ubicación seleccionada no pertenece al almacén o empresa activa.',
      );
    }
    return location;
  }

  async list(
    userId: string,
    tenantId: string | undefined,
    query: WarehouseLocationListQueryDto,
  ): Promise<WarehouseLocationPageDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );

      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 10;
      const sort = query.sort ?? 'code';

      const qb = manager
        .createQueryBuilder(WarehouseLocation, 'l')
        .innerJoin(
          Warehouse,
          'w',
          'w.id = l."warehouseId" AND w."tenantId" = l."tenantId"',
        )
        .leftJoin(
          WarehouseLocation,
          'p',
          'p.id = l."parentId" AND p."tenantId" = l."tenantId" AND p."warehouseId" = l."warehouseId"',
        )
        .where('l."tenantId" = :tenantId', { tenantId: tenant.id });

      if (query.warehouseId) {
        qb.andWhere('l."warehouseId" = :warehouseId', {
          warehouseId: query.warehouseId,
        });
      }

      if (query.status === 'active') {
        qb.andWhere('l."isActive" = true');
      } else if (query.status === 'inactive') {
        qb.andWhere('l."isActive" = false');
      }

      if (query.search) {
        qb.andWhere(
          '(l.code ILIKE :search OR l.name ILIKE :search OR w.code ILIKE :search OR w.name ILIKE :search)',
          { search: `%${query.search}%` },
        );
      }

      const sortColumn = sort.endsWith('name') ? 'l.name' : 'l.code';
      const sortDir = sort.startsWith('-') ? 'DESC' : 'ASC';

      const total = await qb.getCount();

      const rows = await qb
        .select([
          'l.id AS "id"',
          'l."tenantId" AS "tenantId"',
          'l."warehouseId" AS "warehouseId"',
          'w.code AS "warehouseCode"',
          'w.name AS "warehouseName"',
          'l."parentId" AS "parentId"',
          'p.code AS "parentCode"',
          'p.name AS "parentName"',
          'l.code AS "code"',
          'l.name AS "name"',
          'l.description AS "description"',
          'l."isDefault" AS "isDefault"',
          'l."isActive" AS "isActive"',
          'l."createdAt" AS "createdAt"',
          'l."updatedAt" AS "updatedAt"',
        ])
        .orderBy('w.code', 'ASC')
        .addOrderBy('l."isDefault"', 'DESC')
        .addOrderBy(sortColumn, sortDir)
        .addOrderBy('l.id', 'ASC')
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .getRawMany<LocationRow>();

      const statsQb = manager
        .createQueryBuilder(WarehouseLocation, 'l')
        .select('COUNT(*)::int', 'total')
        .addSelect('COUNT(*) FILTER (WHERE l."isActive" = true)::int', 'active')
        .addSelect(
          'COUNT(*) FILTER (WHERE l."isActive" = false)::int',
          'inactive',
        )
        .addSelect(
          'COUNT(*) FILTER (WHERE l."isDefault" = true)::int',
          'defaults',
        )
        .where('l."tenantId" = :tenantId', { tenantId: tenant.id });

      if (query.warehouseId) {
        statsQb.andWhere('l."warehouseId" = :warehouseId', {
          warehouseId: query.warehouseId,
        });
      }

      const statsRow = await statsQb.getRawOne<WarehouseLocationStatsDto>();

      return {
        items: rows.map((row) => this.toDto(row)),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        stats: statsRow ?? {
          total: 0,
          active: 0,
          inactive: 0,
          defaults: 0,
        },
      };
    });
  }

  async find(
    userId: string,
    tenantId: string | undefined,
    id: string,
  ): Promise<WarehouseLocationResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_VIEW,
      );
      return this.loadLocationDto(manager, tenant.id, id);
    });
  }

  async create(
    userId: string,
    tenantId: string | undefined,
    dto: CreateWarehouseLocationDto,
  ): Promise<WarehouseLocationResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_MANAGE,
        true,
      );

      const warehouse = await manager.findOne(Warehouse, {
        where: { id: dto.warehouseId, tenantId: tenant.id, isActive: true },
      });
      if (!warehouse) {
        throw new BadRequestException(
          'El almacén seleccionado no pertenece a la empresa activa o está inactivo.',
        );
      }

      await this.ensureDefaultLocation(manager, tenant.id, warehouse.id);

      let parentId: string | null = null;
      if (dto.parentId) {
        await this.requireValidParent(
          manager,
          tenant.id,
          warehouse.id,
          dto.parentId,
        );
        parentId = dto.parentId;
      }

      const location = manager.create(WarehouseLocation, {
        tenantId: tenant.id,
        warehouseId: warehouse.id,
        parentId,
        code: dto.code,
        name: dto.name,
        description: dto.description ?? null,
        isDefault: false,
        isActive: true,
      });

      const saved = await this.saveHandlingConflict(manager, location);

      await this.audit.log(
        tenant.id,
        userId,
        'WAREHOUSE_LOCATION_CREATED',
        'WarehouseLocation',
        saved.id,
        {
          warehouseId: saved.warehouseId,
          parentId: saved.parentId,
          code: saved.code,
          name: saved.name,
        },
        manager,
      );

      return this.loadLocationDto(manager, tenant.id, saved.id);
    });
  }

  async update(
    userId: string,
    tenantId: string | undefined,
    id: string,
    dto: UpdateWarehouseLocationDto,
  ): Promise<WarehouseLocationResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_MANAGE,
        true,
      );

      const location = await manager.findOne(WarehouseLocation, {
        where: { id, tenantId: tenant.id },
      });
      if (!location) {
        throw new NotFoundException('Ubicación no encontrada.');
      }

      if (dto.parentId !== undefined) {
        if (location.isDefault && dto.parentId !== null) {
          throw new BadRequestException(
            'La ubicación predeterminada no puede depender de otra ubicación.',
          );
        }
        if (dto.parentId !== null) {
          await this.requireValidParent(
            manager,
            tenant.id,
            location.warehouseId,
            dto.parentId,
            location.id,
          );
        }
        location.parentId = dto.parentId;
      }

      if (dto.code !== undefined) {
        if (
          location.isDefault &&
          dto.code !== DEFAULT_WAREHOUSE_LOCATION_CODE
        ) {
          throw new BadRequestException(
            'El código de la ubicación predeterminada GENERAL no puede modificarse.',
          );
        }
        location.code = dto.code;
      }
      if (dto.name !== undefined) location.name = dto.name;
      if (dto.description !== undefined) {
        location.description = dto.description;
      }

      await this.saveHandlingConflict(manager, location);

      await this.audit.log(
        tenant.id,
        userId,
        'WAREHOUSE_LOCATION_UPDATED',
        'WarehouseLocation',
        location.id,
        {
          warehouseId: location.warehouseId,
          parentId: location.parentId,
          code: location.code,
          name: location.name,
        },
        manager,
      );

      return this.loadLocationDto(manager, tenant.id, location.id);
    });
  }

  async setStatus(
    userId: string,
    tenantId: string | undefined,
    id: string,
    isActive: boolean,
  ): Promise<WarehouseLocationResponseDto> {
    return this.database.transaction(async (manager) => {
      const tenant = await this.requireTenant(
        manager,
        userId,
        tenantId,
        TenantPermission.CATALOGS_MANAGE,
        true,
      );

      const location = await manager.findOne(WarehouseLocation, {
        where: { id, tenantId: tenant.id },
      });
      if (!location) {
        throw new NotFoundException('Ubicación no encontrada.');
      }

      if (location.isActive !== isActive) {
        if (!isActive) {
          if (location.isDefault) {
            throw new ConflictException(
              'No se puede desactivar la ubicación predeterminada del almacén.',
            );
          }
          const activeChildren = await manager.count(WarehouseLocation, {
            where: {
              tenantId: tenant.id,
              warehouseId: location.warehouseId,
              parentId: location.id,
              isActive: true,
            },
          });
          if (activeChildren > 0) {
            throw new ConflictException(
              'No se puede desactivar la ubicación porque tiene sub-ubicaciones activas.',
            );
          }
          const blocker = await this.restrictions.findBlocker(
            manager,
            tenant,
            location.id,
          );
          if (blocker) {
            throw new ConflictException(blocker);
          }
        } else if (location.parentId) {
          const parent = await manager.findOne(WarehouseLocation, {
            where: {
              id: location.parentId,
              tenantId: tenant.id,
              warehouseId: location.warehouseId,
            },
          });
          if (!parent || !parent.isActive) {
            throw new ConflictException(
              'No se puede activar esta ubicación mientras su ubicación padre esté inactiva.',
            );
          }
        }

        location.isActive = isActive;
        await manager.save(WarehouseLocation, location);

        await this.audit.log(
          tenant.id,
          userId,
          isActive
            ? 'WAREHOUSE_LOCATION_ACTIVATED'
            : 'WAREHOUSE_LOCATION_DEACTIVATED',
          'WarehouseLocation',
          location.id,
          {
            warehouseId: location.warehouseId,
            code: location.code,
            isActive,
          },
          manager,
        );
      }

      return this.loadLocationDto(manager, tenant.id, location.id);
    });
  }

  private async requireValidParent(
    manager: EntityManager,
    tenantId: string,
    warehouseId: string,
    parentId: string,
    selfId?: string,
  ): Promise<void> {
    if (selfId && parentId === selfId) {
      throw new BadRequestException(
        'Una ubicación no puede ser padre de sí misma.',
      );
    }

    const parent = await manager.findOne(WarehouseLocation, {
      where: { id: parentId, tenantId },
    });
    if (!parent) {
      throw new BadRequestException(
        'La ubicación padre no pertenece a la empresa activa.',
      );
    }
    if (parent.warehouseId !== warehouseId) {
      throw new BadRequestException(
        'La ubicación padre debe pertenecer al mismo almacén.',
      );
    }
    if (!parent.isActive) {
      throw new BadRequestException(
        'La ubicación padre seleccionada está inactiva.',
      );
    }

    if (selfId) {
      const visited = new Set<string>([selfId]);
      let cursor: string | null = parent.id;
      while (cursor) {
        if (visited.has(cursor)) {
          throw new BadRequestException(
            'La jerarquía seleccionada genera un ciclo entre ubicaciones.',
          );
        }
        visited.add(cursor);
        const node = await manager.getRepository(WarehouseLocation).findOne({
          where: { id: cursor, tenantId, warehouseId },
          select: { id: true, parentId: true },
        });
        cursor = node?.parentId ?? null;
      }
    }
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

  private async saveHandlingConflict(
    manager: EntityManager,
    location: WarehouseLocation,
  ): Promise<WarehouseLocation> {
    try {
      return await manager.save(WarehouseLocation, location);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string } | undefined)?.code === '23505'
      ) {
        throw new ConflictException(
          'Ya existe una ubicación con ese código en el almacén seleccionado.',
        );
      }
      throw error;
    }
  }

  private async loadLocationDto(
    manager: EntityManager,
    tenantId: string,
    id: string,
  ): Promise<WarehouseLocationResponseDto> {
    const row = await manager
      .createQueryBuilder(WarehouseLocation, 'l')
      .innerJoin(
        Warehouse,
        'w',
        'w.id = l."warehouseId" AND w."tenantId" = l."tenantId"',
      )
      .leftJoin(
        WarehouseLocation,
        'p',
        'p.id = l."parentId" AND p."tenantId" = l."tenantId" AND p."warehouseId" = l."warehouseId"',
      )
      .select([
        'l.id AS "id"',
        'l."tenantId" AS "tenantId"',
        'l."warehouseId" AS "warehouseId"',
        'w.code AS "warehouseCode"',
        'w.name AS "warehouseName"',
        'l."parentId" AS "parentId"',
        'p.code AS "parentCode"',
        'p.name AS "parentName"',
        'l.code AS "code"',
        'l.name AS "name"',
        'l.description AS "description"',
        'l."isDefault" AS "isDefault"',
        'l."isActive" AS "isActive"',
        'l."createdAt" AS "createdAt"',
        'l."updatedAt" AS "updatedAt"',
      ])
      .where('l."tenantId" = :tenantId AND l.id = :id', { tenantId, id })
      .getRawOne<LocationRow>();

    if (!row) {
      throw new NotFoundException('Ubicación no encontrada.');
    }
    return this.toDto(row);
  }

  private toDto(row: LocationRow): WarehouseLocationResponseDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      warehouseId: row.warehouseId,
      warehouseCode: row.warehouseCode,
      warehouseName: row.warehouseName,
      parentId: row.parentId ?? null,
      parentCode: row.parentCode ?? null,
      parentName: row.parentName ?? null,
      code: row.code,
      name: row.name,
      description: row.description,
      isDefault: Boolean(row.isDefault),
      isActive: Boolean(row.isActive),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
