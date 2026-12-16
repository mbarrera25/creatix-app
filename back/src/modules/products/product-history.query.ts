import { Brackets, EntityManager } from 'typeorm';
import { catalogPage } from '../catalogs/catalog-page.dto';
import { AuditLog } from '../tenants/audit-log.entity';
import { TenantMembership } from '../tenants/tenant-membership.entity';
import { User } from '../tenants/user.entity';
import { historyLabels, ProductHistoryQueryDto } from './product-history.dto';

const eventLabels = new Map(
  Object.values(historyLabels).flatMap((group) => Object.entries(group)),
);
const fold = (text: string) =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const fallbackLabel = 'Cambio en el producto';
const responsible = `CASE
  WHEN audit."actorUserId" IS NULL THEN 'Sistema'
  ELSE COALESCE(NULLIF(trim(concat_ws(' ', actor."firstName", actor."lastName")), ''),
    'Responsable no disponible')
END`;

export async function queryProductHistory(
  manager: EntityManager,
  tenantId: string,
  productId: string,
  query: ProductHistoryQueryDto,
) {
  const rows = manager
    .createQueryBuilder(AuditLog, 'audit')
    .leftJoin(
      TenantMembership,
      'membership',
      'membership."tenantId" = audit."tenantId" AND membership."userId" = audit."actorUserId"',
    )
    .leftJoin(User, 'actor', 'actor.id = membership."userId"')
    .where('audit."tenantId" = :tenantId AND audit."productId" = :productId', {
      tenantId,
      productId,
    });
  if (query.section) {
    rows.andWhere('audit.action IN (:...sectionActions)', {
      sectionActions: Object.keys(historyLabels[query.section]),
    });
  }
  if (query.search) {
    const search = fold(query.search);
    const matchingActions = [...eventLabels]
      .filter(([, label]) => fold(label).includes(search))
      .map(([action]) => action);
    rows.andWhere(
      new Brackets((where) => {
        where.where(
          `strpos(translate(lower(${responsible}), 'áéíóúüñ', 'aeiouun'), :search) > 0`,
          { search },
        );
        if (matchingActions.length) {
          where.orWhere('audit.action IN (:...matchingActions)', {
            matchingActions,
          });
        }
        if (fold(fallbackLabel).includes(search)) {
          where.orWhere('audit.action NOT IN (:...knownActions)', {
            knownActions: [...eventLabels.keys()],
          });
        }
      }),
    );
  }
  const page = catalogPage(query, await rows.getCount());
  const events = await rows
    .select('audit.id', 'id')
    .addSelect('audit.action', 'action')
    .addSelect('audit.createdAt', 'createdAt')
    .addSelect(responsible, 'actorName')
    .orderBy('audit.createdAt', 'DESC')
    .addOrderBy('audit.id', 'DESC')
    .offset((page.page - 1) * page.pageSize)
    .limit(page.pageSize)
    .getRawMany<{
      id: string;
      action: string;
      createdAt: Date;
      actorName: string;
    }>();
  return {
    ...page,
    items: events.map((event) => ({
      ...event,
      label: eventLabels.get(event.action) ?? fallbackLabel,
    })),
  };
}
