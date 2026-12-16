import type { EntityManager } from 'typeorm';

// Callers scope choice to the active tenant and its product or variant.
export const choicesFrom = `
  JOIN product_attribute_assignments a ON a."tenantId" = choice."tenantId" AND a."productId" = choice."productId"
    AND a.id = choice."assignmentId"
  JOIN product_attributes master ON master."tenantId" = a."tenantId" AND master.id = a."attributeId"
  JOIN product_attribute_assignment_values permitted ON permitted."tenantId" = a."tenantId"
    AND permitted."assignmentId" = a.id AND permitted.id = choice."selectionId"
  LEFT JOIN product_attribute_values option ON option."tenantId" = a."tenantId"
    AND option."attributeId" = a."attributeId" AND option.id = permitted."attributeValueId"
  LEFT JOIN product_colors color ON color."tenantId" = a."tenantId" AND color.id = permitted."colorId"`;

export const variantLabel = `coalesce(
  string_agg(coalesce(option.name, color.name), ' / ' ORDER BY lower(master.name), a.id),
  'Variante predeterminada'
)`;

export async function loadProductVariantLabels(
  manager: EntityManager,
  tenantId: string,
  ids: string[],
  productId?: string,
): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await manager.query<{ id: string; label: string }[]>(
    `SELECT variant.id, coalesce(details.label, 'Variante predeterminada') AS label
       FROM product_variants variant
       LEFT JOIN LATERAL (
         SELECT ${variantLabel} AS label
           FROM product_variant_choices choice ${choicesFrom}
          WHERE choice."tenantId" = variant."tenantId" AND choice."productId" = variant."productId"
            AND choice."variantId" = variant.id
       ) details ON variant."combinationKey" <> ''
      WHERE variant."tenantId" = $1 AND variant.id = ANY($2::uuid[])
        AND ($3::uuid IS NULL OR variant."productId" = $3)`,
    [tenantId, ids, productId ?? null],
  );
  return new Map(rows.map(({ id, label }) => [id, label]));
}
