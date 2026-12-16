import { cancellationReturnReasonsRoute } from '../../core/services/cancellation-return-reasons.service';
import { catalogTemplatesRoute } from '../../core/services/catalog-templates.service';
import { currenciesRoute } from '../../core/services/currencies.service';
import { customizationLocationsRoute } from '../../core/services/customization-locations.service';
import { deliveryMethodsRoute } from '../../core/services/delivery-methods.service';
import { exchangeRatesRoute } from '../../core/services/exchange-rates.service';
import { personalizationTechniquesRoute } from '../../core/services/personalization-techniques.service';
import { productColorsRoute } from '../../core/services/product-colors.service';
import { salesChannelsRoute } from '../../core/services/sales-channels.service';
import { TenantPermissions } from '../../core/services/tenant-users.service';
import { unitsOfMeasureRoute } from '../../core/services/units-of-measure.service';
import { warehousesRoute } from '../../core/services/warehouses.service';
import { warehouseLocationsRoute } from '../../core/services/warehouse-locations.service';
import { SettingsIcon } from './settings-icons';
import type { CxBreadcrumbItem } from '@creatix/components';
import { homeBreadcrumb } from '../../shared/home-breadcrumb';

interface SettingsOption {
  id: string;
  title: string;
  description: string;
  icon: SettingsIcon;
  route: string;
  permission?: 'TENANT_VIEW' | 'CATALOGS_VIEW';
  roles?: readonly TenantPermissions['role'][];
  keywords: string;
}

export interface SettingsGroup {
  id: string;
  label: string;
  title: string;
  description: string;
  icon: SettingsIcon;
  options: readonly SettingsOption[];
}

// Usuarios y Auditoría comprueban directamente el rol en sus servicios.
const managers = ['OWNER', 'ADMIN'] as const;

export const settingsGroups: readonly SettingsGroup[] = [
  {
    id: 'empresa', label: 'Empresa', title: 'Administración empresarial', icon: 'building',
    description: 'Gestiona los datos de tu empresa y sus ubicaciones.',
    options: [
      { id: 'company', title: 'Mi empresa', description: 'Identidad y datos comerciales de tu empresa.', icon: 'building', route: '/mi-empresa', permission: 'TENANT_VIEW', keywords: 'razón social RIF contacto' },
      { id: 'branches', title: 'Sucursales', description: 'Ubicaciones y puntos de venta de tu empresa.', icon: 'pin', route: '/sucursales', permission: 'TENANT_VIEW', keywords: 'sedes locales puntos de venta' },
    ],
  },
  {
    id: 'seguridad', label: 'Seguridad', title: 'Seguridad y acceso', icon: 'shield',
    description: 'Consulta y administra los accesos de tu equipo.',
    options: [
      { id: 'users', title: 'Usuarios', description: 'Administra los miembros de tu equipo.', icon: 'users', route: '/usuarios', roles: managers, keywords: 'miembros colaboradores cuentas' },
      { id: 'roles', title: 'Roles y permisos', description: 'Consulta qué puede hacer cada rol empresarial.', icon: 'shield', route: '/roles-permisos', permission: 'TENANT_VIEW', keywords: 'seguridad matriz autorización' },
      { id: 'audit', title: 'Auditoría', description: 'Consulta el historial de actividad de tu empresa.', icon: 'clock', route: '/auditoria', roles: managers, keywords: 'registro eventos cambios trazabilidad' },
    ],
  },
  {
    id: 'productos', label: 'Catálogos', title: 'Catálogos de productos', icon: 'layers',
    description: 'Organiza la clasificación y las características de tus productos.',
    options: [
      { id: 'products', title: 'Productos', description: 'Administra artículos, servicios y sus modalidades de operación.', icon: 'box', route: '/productos', permission: 'CATALOGS_VIEW', keywords: 'inventario abastecimiento códigos artículos' },
      { id: 'categories', title: 'Categorías y subcategorías', description: 'Organiza la clasificación de tus productos y servicios.', icon: 'layers', route: '/configuracion/catalogos/productos/categorias', permission: 'CATALOGS_VIEW', keywords: 'familias jerarquía' },
      { id: 'attributes', title: 'Atributos y valores', description: 'Define características como talla, tamaño o capacidad.', icon: 'sliders', route: '/configuracion/catalogos/productos/atributos', permission: 'CATALOGS_VIEW', keywords: 'variantes propiedades' },
      { id: 'colors', title: 'Colores', description: 'Gestiona colores sólidos, multicolores y estampados.', icon: 'palette', route: productColorsRoute, permission: 'CATALOGS_VIEW', keywords: 'tonos paleta HEX' },
      { id: 'attribute-values', title: 'Valores de atributos', description: 'Gestiona las opciones de los atributos de selección.', icon: 'list', route: '/configuracion/catalogos/productos/atributos/valores', permission: 'CATALOGS_VIEW', keywords: 'tallas tamaños opciones variantes' },
      { id: 'units', title: 'Unidades de medida', description: 'Consulta y organiza unidades estándar y empresariales.', icon: 'ruler', route: unitsOfMeasureRoute, permission: 'CATALOGS_VIEW', keywords: 'equivalencias magnitudes conversión' },
    ],
  },
  {
    id: 'inventario', label: 'Inventario', title: 'Configuración de inventario', icon: 'box',
    description: 'Administra los almacenes y ubicaciones internas de tus sucursales.',
    options: [
      { id: 'warehouses', title: 'Almacenes', description: 'Configura almacenes físicos, virtuales y predeterminados por sucursal.', icon: 'box', route: warehousesRoute, permission: 'CATALOGS_VIEW', keywords: 'almacenes sucursales bodega depósito físico virtual tránsito' },
      { id: 'warehouse-locations', title: 'Ubicaciones internas', description: 'Organiza estantes, pasillos y jerarquías opcionales por almacén.', icon: 'pin', route: warehouseLocationsRoute, permission: 'CATALOGS_VIEW', keywords: 'ubicaciones estantes racks pasillos general almacén jerarquía' },
    ],
  },
  {
    id: 'personalizacion', label: 'Personalización', title: 'Personalización', icon: 'brush',
    description: 'Configura las técnicas y zonas de aplicación de tus diseños.',
    options: [
      { id: 'techniques', title: 'Técnicas de personalización', description: 'Gestiona DTF, sublimación, bordado y otras técnicas.', icon: 'brush', route: personalizationTechniquesRoute, permission: 'CATALOGS_VIEW', keywords: 'procesos estampado vinil producción' },
      { id: 'locations', title: 'Ubicaciones de personalización', description: 'Define dónde se aplican los diseños en tus productos.', icon: 'pin', route: customizationLocationsRoute, permission: 'CATALOGS_VIEW', keywords: 'zonas áreas posición impresión' },
    ],
  },
  {
    id: 'finanzas', label: 'Finanzas', title: 'Configuración financiera', icon: 'coins',
    description: 'Administra las monedas y tasas de cambio de tu empresa.',
    options: [
      { id: 'currencies', title: 'Monedas', description: 'Configura las monedas habilitadas, base y predeterminada.', icon: 'coins', route: currenciesRoute, permission: 'CATALOGS_VIEW', keywords: 'divisas moneda ISO cripto USD VES' },
      { id: 'exchange', title: 'Tasas de cambio', description: 'Consulta el historial y registra tasas de cambio.', icon: 'exchange', route: exchangeRatesRoute, permission: 'CATALOGS_VIEW', keywords: 'tipo cotización BCV sincronización Binance' },
    ],
  },
  {
    id: 'comercial', label: 'Comercial', title: 'Configuración comercial', icon: 'cart',
    description: 'Organiza cómo vendes, entregas y gestionas incidencias.',
    options: [
      { id: 'delivery', title: 'Modalidades de entrega', description: 'Configura retiros, envíos y requisitos de entrega.', icon: 'truck', route: deliveryMethodsRoute, permission: 'CATALOGS_VIEW', keywords: 'delivery encomienda retiro despacho' },
      { id: 'sales', title: 'Canales de venta', description: 'Identifica el origen comercial de tus ventas.', icon: 'megaphone', route: salesChannelsRoute, permission: 'CATALOGS_VIEW', keywords: 'WhatsApp redes tienda canal' },
      { id: 'reasons', title: 'Motivos de cancelación y devolución', description: 'Configura los motivos y las observaciones requeridas.', icon: 'undo', route: cancellationReturnReasonsRoute, permission: 'CATALOGS_VIEW', keywords: 'anulación retorno observaciones' },
    ],
  },
  {
    id: 'plantillas', label: 'Plantillas empresariales', title: 'Plantillas empresariales', icon: 'box',
    description: 'Inicializa catálogos según tu actividad comercial.',
    options: [
      { id: 'templates', title: 'Inicialización de catálogos empresariales', description: 'Consulta y aplica plantillas que preservan tus registros.', icon: 'box', route: catalogTemplatesRoute, permission: 'CATALOGS_VIEW', keywords: 'importar aprovisionar plantillas configuración inicial' },
    ],
  },
  {
    id: 'cuenta', label: 'Mi cuenta', title: 'Mi cuenta', icon: 'user',
    description: 'Gestiona tus datos personales y tu contraseña.',
    options: [
      { id: 'profile', title: 'Perfil', description: 'Actualiza tus datos personales y de acceso.', icon: 'user', route: '/perfil', keywords: 'cuenta contraseña nombre correo' },
    ],
  },
];

export function settingsBreadcrumbs(groupId: string, ...items: CxBreadcrumbItem[]): CxBreadcrumbItem[] {
  const group = settingsGroups.find(({ id }) => id === groupId);
  return [
    homeBreadcrumb,
    { label: 'Configuración', route: '/configuracion' },
    ...(group ? [{ label: group.label, route: '/configuracion', queryParams: { grupo: group.id } }] : []),
    ...items,
  ];
}

export function authorizedSettings(access: TenantPermissions | null): SettingsGroup[] {
  return settingsGroups.map(group => ({
    ...group,
    options: group.options.filter(option =>
      (!option.permission || access?.permissions.includes(option.permission)) &&
      (!option.roles || (access && option.roles.includes(access.role))),
    ),
  })).filter(group => group.options.length > 0);
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function searchSettings(groups: readonly SettingsGroup[], query: string): SettingsGroup[] {
  const words = normalize(query).trim().split(/\s+/);
  return groups.map(group => ({
    ...group,
    options: group.options.filter(option => {
      const text = normalize([group.label, group.title, option.title, option.description, option.keywords].join(' '));
      return words.every(word => text.includes(word));
    }),
  })).filter(group => group.options.length > 0);
}
