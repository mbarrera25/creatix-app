import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { CatalogPageDto } from '../catalogs/catalog-page.dto';

export const historyLabels = {
  general: {
    PRODUCT_CREATED: 'Producto creado',
    PRODUCT_UPDATED: 'Datos generales actualizados',
    PRODUCT_ACTIVATED: 'Producto activado',
    PRODUCT_DEACTIVATED: 'Producto desactivado',
  },
  attributes: {
    PRODUCT_ATTRIBUTE_ASSIGNMENT_CREATED: 'Atributo asociado',
    PRODUCT_ATTRIBUTE_ASSIGNMENT_UPDATED: 'Atributo actualizado',
    PRODUCT_ATTRIBUTE_ASSIGNMENT_ACTIVATED: 'Atributo reactivado',
    PRODUCT_ATTRIBUTE_ASSIGNMENT_DEACTIVATED: 'Atributo desactivado',
  },
  variants: {
    PRODUCT_VARIANTS_CREATED: 'Variantes creadas',
    PRODUCT_VARIANT_ACTIVATED: 'Variante reactivada',
    PRODUCT_VARIANT_DEACTIVATED: 'Variante desactivada',
    PRODUCT_VARIANT_MODE_CHANGED: 'Modo de variantes cambiado',
  },
  identifiers: {
    PRODUCT_IDENTIFIERS_UPDATED: 'SKU o código de barras actualizado',
  },
  customizations: {
    PRODUCT_CUSTOMIZATION_CREATED: 'Asociación de personalización creada',
    PRODUCT_CUSTOMIZATION_UPDATED: 'Asociación de personalización actualizada',
    PRODUCT_CUSTOMIZATION_ACTIVATED: 'Asociación de personalización reactivada',
    PRODUCT_CUSTOMIZATION_DEACTIVATED:
      'Asociación de personalización desactivada',
  },
  dimensions: {
    PRODUCT_CUSTOMIZATION_DIMENSIONS_UPDATED: 'Dimensiones actualizadas',
  },
  images: {
    PRODUCT_IMAGE_CREATED: 'Imagen agregada',
    PRODUCT_IMAGE_UPDATED: 'Imagen actualizada',
    PRODUCT_IMAGE_REMOVED: 'Imagen retirada',
  },
  units: {
    PRODUCT_UNIT_EQUIVALENCE_CREATED: 'Equivalencia agregada',
    PRODUCT_UNIT_EQUIVALENCE_UPDATED: 'Equivalencia actualizada',
    PRODUCT_UNIT_EQUIVALENCE_ACTIVATED: 'Equivalencia reactivada',
    PRODUCT_UNIT_EQUIVALENCE_DEACTIVATED: 'Equivalencia desactivada',
  },
  components: {
    PRODUCT_COMPONENT_CREATED: 'Componente agregado',
    PRODUCT_COMPONENT_UPDATED: 'Componente actualizado',
    PRODUCT_COMPONENT_ACTIVATED: 'Componente reactivado',
    PRODUCT_COMPONENT_DEACTIVATED: 'Componente desactivado',
  },
};

const sections = Object.keys(historyLabels);

export class ProductHistoryQueryDto extends CatalogPageDto {
  @ApiPropertyOptional({ enum: [5, 10, 20, 50], default: 10 })
  @Type(() => Number)
  @IsIn([5, 10, 20, 50])
  override pageSize = 10;

  @ApiPropertyOptional({ enum: sections })
  @IsOptional()
  @IsIn(sections)
  section?: keyof typeof historyLabels;
}
