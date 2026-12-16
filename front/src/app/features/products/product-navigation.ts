import type { CxBreadcrumbItem } from '@creatix/components';
import { ProductDetail, productsRoute } from '../../core/services/products.service';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';

export const productsBreadcrumbs: CxBreadcrumbItem[] = [
  homeBreadcrumb,
  { label: 'Configuración', route: '/configuracion' },
  { label: 'Productos', route: productsRoute },
];

interface ProductSection {
  path: string;
  label: string;
  availability?: 'hasComponents' | 'canViewHistory';
}

export const productSections: ProductSection[] = [
  { path: 'general', label: 'General' },
  { path: 'atributos', label: 'Atributos' },
  { path: 'variantes', label: 'Variantes' },
  { path: 'sku-codigos', label: 'SKU y códigos' },
  { path: 'personalizacion', label: 'Personalización' },
  { path: 'dimensiones', label: 'Dimensiones' },
  { path: 'imagenes', label: 'Imágenes' },
  { path: 'unidades', label: 'Unidades' },
  { path: 'componentes', label: 'Componentes', availability: 'hasComponents' },
  { path: 'historial', label: 'Historial', availability: 'canViewHistory' },
];

export function isProductSectionAvailable(section: ProductSection, product: ProductDetail) {
  return !section.availability || product[section.availability];
}
