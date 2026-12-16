import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { AuditService } from '../tenants/audit.service';
import { TenantPermission } from '../tenants/tenant-authorization.service';
import { CatalogAccessService, CatalogProvisioningContext } from './catalog-access.service';
import { catalogPage } from './catalog-page.dto';
import { CreateProductColorDto, ProductColorListDto, UpdateProductColorDto } from './product-color.dto';
import { ProductColor, ProductColorType } from './product-color.entity';

const editableFields = ['name', 'code', 'description', 'patternName'] as const;

@Injectable()
export class ProductColorsService {
  constructor(
    private readonly database: DataSource,
    private readonly access: CatalogAccessService,
    private readonly audit: AuditService,
  ) {}

  list(userId: string, tenantId: string | undefined, query: ProductColorListDto) {
    return this.database.transaction('REPEATABLE READ', async (manager) => {
      const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_VIEW);
      const colors = manager.createQueryBuilder(ProductColor, 'color').where('color."tenantId" = :tenantId', { tenantId: tenant.id });
      const stats = (await colors.clone()
        .select('count(*)::int', 'total')
        .addSelect('count(*) FILTER (WHERE color."isActive")::int', 'active')
        .addSelect('count(*) FILTER (WHERE color.type IN (:...specialTypes))::int', 'multicolorAndPattern')
        .setParameter('specialTypes', [ProductColorType.MULTICOLOR, ProductColorType.PATTERN])
        .getRawOne<{ total: number; active: number; multicolorAndPattern: number }>())!;

      if (query.search) {
        colors.andWhere(`(
          strpos(lower(color.name), lower(:search)) > 0 OR strpos(lower(color.code), lower(:search)) > 0 OR EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(color.tones) AS entry(tone)
            WHERE strpos(entry.tone, upper(:search)) > 0
          )
        )`, { search: query.search });
      }
      if (query.type) colors.andWhere('color.type = :type', { type: query.type });
      if (query.status) colors.andWhere('color."isActive" = :isActive', { isActive: query.status === 'active' });
      const pagination = catalogPage(query, query.search || query.type || query.status ? await colors.getCount() : stats.total);
      const items = await colors.orderBy('lower(color.name)', 'ASC').addOrderBy('color.id', 'ASC')
        .offset((pagination.page - 1) * pagination.pageSize).limit(pagination.pageSize).getMany();
      return { items, ...pagination, stats };
    });
  }

  async find(userId: string, tenantId: string | undefined, id: string) {
    const manager = this.database.manager;
    const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_VIEW);
    const color = await manager.findOneBy(ProductColor, { tenantId: tenant.id, id });
    if (!color) throw new NotFoundException('Color no encontrado.');
    return color;
  }

  create(userId: string, tenantId: string | undefined, dto: CreateProductColorDto, provisioning?: CatalogProvisioningContext) {
    return this.save(userId, tenantId, dto, undefined, provisioning);
  }

  update(userId: string, tenantId: string | undefined, id: string, dto: UpdateProductColorDto) {
    return this.save(userId, tenantId, dto, id);
  }

  private async save(userId: string, tenantId: string | undefined, dto: UpdateProductColorDto, id?: string, provisioning?: CatalogProvisioningContext) {
    try {
      const persist = async (manager: EntityManager) => {
        const tenant = await this.access.requireTenant(manager, userId, tenantId, TenantPermission.CATALOGS_MANAGE, true);
        const colors = manager.getRepository(ProductColor);
        const previous = id ? await colors.findOneBy({ tenantId: tenant.id, id }) : null;
        if (id && !previous) throw new NotFoundException('Color no encontrado.');

        const typeChanged = !!previous && dto.type !== undefined && dto.type !== previous.type;
        const color = colors.merge(colors.create({
          description: null, isActive: true, ...previous, tenantId: tenant.id,
          tones: typeChanged ? [] : previous?.tones ?? [], patternName: typeChanged ? null : previous?.patternName ?? null,
        }), dto);
        this.validateAppearance(color);
        const changes = editableFields.filter((field) => previous && previous[field] !== color[field]);
        const tonesChanged = !!previous && (previous.tones.length !== color.tones.length || previous.tones.some((tone, i) => tone !== color.tones[i]));
        const stateChanged = !!previous && previous.isActive !== color.isActive;
        if (previous && !changes.length && !typeChanged && !tonesChanged && !stateChanged) return previous;

        const saved = await colors.save(color);
        const log = (action: string, metadata: object) => this.audit.log(tenant.id, userId, action, 'ProductColor', saved.id,
          provisioning ? { ...metadata, templateApplicationId: provisioning.applicationId } : metadata, manager);
        if (!previous) {
          const { name, code, type, tones, patternName, description, isActive } = saved;
          await log('PRODUCT_COLOR_CREATED', { name, code, type, tones, patternName, description, isActive });
        } else {
          if (changes.length) {
            const before = Object.fromEntries(changes.map((field) => [field, previous[field]]));
            const after = Object.fromEntries(changes.map((field) => [field, saved[field]]));
            await log('PRODUCT_COLOR_UPDATED', { before, after });
          }
          if (typeChanged) await log('PRODUCT_COLOR_TYPE_CHANGED', { before: previous.type, after: saved.type });
          if (tonesChanged) await log('PRODUCT_COLOR_TONES_CHANGED', { before: previous.tones, after: saved.tones });
          if (stateChanged) await log(saved.isActive ? 'PRODUCT_COLOR_ACTIVATED' : 'PRODUCT_COLOR_DEACTIVATED',
            { before: previous.isActive, after: saved.isActive });
        }
        return saved;
      };
      return await (provisioning ? persist(provisioning.manager) : this.database.transaction(persist));
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { constraint } = error.driverError as { constraint?: string };
        if (constraint === 'CHK_assigned_color_type') throw new ConflictException('El color está asociado a un producto. Conserva su tipo.');
        if (constraint === 'UQ_product_colors_tenant_name') throw new ConflictException('Ya existe un color con ese nombre en esta empresa.');
        if (constraint === 'UQ_product_colors_tenant_code') throw new ConflictException('Ya existe un color con ese código en esta empresa.');
      }
      throw error;
    }
  }

  private validateAppearance({ type, tones, patternName }: ProductColor) {
    if (type === ProductColorType.PATTERN) {
      if (!patternName || tones.length) throw new BadRequestException('Indica el nombre del estampado y deja los tonos vacíos.');
      return;
    }
    if (patternName !== null) throw new BadRequestException('El nombre del estampado corresponde al tipo Estampado.');
    if (type === ProductColorType.SOLID && tones.length !== 1) throw new BadRequestException('Un color sólido requiere un código HEX.');
    if (type === ProductColorType.MULTICOLOR && (tones.length < 2 || tones.length > 6 || new Set(tones).size !== tones.length)) {
      throw new BadRequestException('Un multicolor requiere entre dos y seis tonos distintos.');
    }
  }
}
