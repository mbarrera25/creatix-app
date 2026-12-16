// Version 1 snapshot. Add later revisions in a separate migration and keep these keys.
type Entry = [code: string, name: string];
type Item = {
  stableItemKey: string;
  catalogType: string;
  itemData: { name: string; code: string } & Record<string, unknown>;
  processingOrder: number;
  dependencyKey: string | null;
};
const records = (
  catalogType: string,
  entries: Entry[],
  data: Record<string, unknown> = {},
  dependencyKey: string | null = null,
  processingOrder = 10,
  keyPrefix = catalogType,
): Item[] =>
  entries.map(([code, name]) => ({
    stableItemKey: keyPrefix + ':' + code,
    catalogType,
    itemData: { code, name, ...data },
    processingOrder,
    dependencyKey,
  }));

const categories = (entries: Entry[]) =>
  records('CATEGORIES', entries, { parentId: null });
const techniques = (entries: Entry[]) => records('TECHNIQUES', entries);
const locations = (entries: Entry[]) => records('LOCATIONS', entries);
const attributes = (entries: Entry[], type: string) =>
  records('ATTRIBUTES', entries, { type });
const unit: Entry = ['UD', 'Unidad'];
const metre: Entry = ['M', 'Metro'];
const cm: Entry = ['CM', 'Centímetro'];
const ml: Entry = ['ML', 'Mililitro'];
const gram: Entry = ['G', 'Gramo'];
const units = (...entries: Entry[]) =>
  records('UNITS', entries, { standard: true }, null, 0);
const size = attributes([['TAMANO', 'Tamaño']], 'TEXT');
const color = attributes([['COLOR', 'Color']], 'COLOR');
const sublimation: Entry = ['SUBLIMACION', 'Sublimación'];
const cutting: Entry = ['CORTE', 'Corte'];
const front: Entry = ['FRONTAL', 'Frontal'];
const deliveryDefaults = {
  requiresAddress: false,
  requiresDate: false,
  allowsAdditionalCost: false,
  requiresTracking: false,
};
const keychain: Entry = ['LLAVEROS', 'Llaveros'];

export const catalogTemplatesV1 = [
  {
    id: 'd26bf11f-d030-457a-9e77-4bc25af10101',
    code: 'TEXTIL',
    name: 'Personalización textil',
    description: 'Catálogos para prendas, accesorios textiles y estampados.',
    references: {
      Materiales: ['Algodón', 'Poliéster', 'Mezcla algodón-poliéster'],
    },
    items: [
      ...categories([
        ['FRANELAS', 'Franelas'],
        ['GORRAS', 'Gorras'],
        ['UNIFORMES', 'Uniformes'],
        ['BOLSOS-TEXTILES', 'Bolsos textiles'],
        ['SUDADERAS', 'Sudaderas'],
      ]),
      ...records('ATTRIBUTES', [['TALLA', 'Talla']], {
        type: 'SELECT',
        generatesVariants: true,
      }),
      ...color,
      ...attributes([['TIPO-TELA', 'Tipo de tela']], 'TEXT'),
      ...['XS', 'S', 'M', 'L', 'XL', 'XXL'].flatMap((name, index) =>
        records(
          'ATTRIBUTE_VALUES',
          [[name, name]],
          {},
          'ATTRIBUTES:TALLA',
          20 + index,
          'ATTRIBUTE_VALUES:TALLA',
        ),
      ),
      ...techniques([
        ['DTF', 'DTF'],
        ['VINIL-TEXTIL', 'Vinil textil'],
        ['BORDADO', 'Bordado'],
        ['SERIGRAFIA', 'Serigrafía'],
        sublimation,
      ]),
      ...locations([
        ['PECHO-IZQ', 'Pecho izquierdo'],
        ['PECHO-DER', 'Pecho derecho'],
        ['FRENTE-COMPLETO', 'Frente completo'],
        ['ESPALDA-COMPLETA', 'Espalda completa'],
        ['MANGA-IZQ', 'Manga izquierda'],
        ['MANGA-DER', 'Manga derecha'],
      ]),
      ...units(unit, metre, cm),
    ],
  },
  {
    id: 'd26bf11f-d030-457a-9e77-4bc25af10102',
    code: 'SUBLIMACION',
    name: 'Sublimación',
    description:
      'Catálogos para artículos sublimables, recipientes y textiles.',
    references: {
      Materiales: ['Cerámica', 'Poliéster', 'Acero inoxidable', 'Aluminio'],
    },
    items: [
      ...categories([
        ['TAZAS', 'Tazas'],
        ['TERMOS', 'Termos'],
        ['VASOS', 'Vasos'],
        ['COJINES', 'Cojines'],
        keychain,
      ]),
      ...records(
        'ATTRIBUTES',
        [['CAPACIDAD', 'Capacidad']],
        { type: 'MEASURE' },
        'UNITS:ML',
      ),
      ...color,
      ...size,
      ...techniques([sublimation]),
      ...locations([
        front,
        ['POSTERIOR', 'Posterior'],
        ['ENVOLVENTE', 'Envolvente'],
      ]),
      ...units(unit, ml, cm),
    ],
  },
  {
    id: 'd26bf11f-d030-457a-9e77-4bc25af10103',
    code: 'PAPELERIA',
    name: 'Papelería',
    description: 'Catálogos para productos de papel, impresión y acabados.',
    references: {
      Materiales: ['Papel', 'Cartulina', 'Papel adhesivo', 'Vinil adhesivo'],
    },
    items: [
      ...categories([
        ['STICKERS', 'Stickers'],
        ['AGENDAS', 'Agendas'],
        ['INVITACIONES', 'Invitaciones'],
        ['TARJETAS', 'Tarjetas'],
        ['ETIQUETAS', 'Etiquetas'],
      ]),
      ...size,
      ...attributes(
        [
          ['ACABADO', 'Acabado'],
          ['TIPO-PAPEL', 'Tipo de papel'],
        ],
        'TEXT',
      ),
      ...techniques([
        ['IMPRESION', 'Impresión'],
        cutting,
        ['LAMINADO', 'Laminado'],
        ['TROQUELADO', 'Troquelado'],
      ]),
      ...units(unit, cm),
      ...records(
        'UNITS',
        [['HOJA', 'Hoja']],
        { symbol: 'hoja', dimension: 'QUANTITY', conversionFactor: '1' },
        null,
        0,
      ),
      ...locations([front, ['REVERSO', 'Reverso']]),
    ],
  },
  {
    id: 'd26bf11f-d030-457a-9e77-4bc25af10104',
    code: 'ARTESANAL',
    name: 'Producción artesanal',
    description: 'Catálogos para accesorios hechos a mano y manualidades.',
    references: {
      Materiales: ['Cinta', 'Hilo', 'Resina', 'Cuero', 'Madera', 'Acrílico'],
    },
    items: [
      ...categories([
        ['PULSERAS', 'Pulseras'],
        ['LAZOS', 'Lazos'],
        ['ACCESORIOS', 'Accesorios'],
        ['COLLARES', 'Collares'],
        keychain,
        ['MANUALIDADES', 'Manualidades'],
      ]),
      ...size,
      ...color,
      ...attributes([['MATERIAL', 'Material']], 'TEXT'),
      ...techniques([
        ['ENSAMBLADO', 'Ensamblado'],
        ['TEJIDO', 'Tejido'],
        ['GRABADO', 'Grabado'],
        cutting,
      ]),
      ...units(unit, metre, cm, gram),
    ],
  },
  {
    id: 'd26bf11f-d030-457a-9e77-4bc25af10105',
    code: 'GENERAL',
    name: 'Configuración general',
    description: 'Catálogos comunes para entregas, ventas y atención posventa.',
    references: {},
    items: [
      ...units(unit, metre, cm, ['KG', 'Kilogramo'], gram, ['L', 'Litro'], ml),
      ...records(
        'DELIVERY_METHODS',
        [
          ['RETIRO', 'Retiro personal'],
          ['EVENTO', 'Entrega en evento'],
          ['ENCUENTRO', 'Punto de encuentro'],
          ['ENCOMIENDA', 'Encomienda'],
        ],
        deliveryDefaults,
      ),
      ...records('DELIVERY_METHODS', [['DELIVERY', 'Delivery']], {
        ...deliveryDefaults,
        requiresAddress: true,
      }),
      ...records('SALES_CHANNELS', [
        ['WHATSAPP', 'WhatsApp'],
        ['INSTAGRAM', 'Instagram'],
        ['TIKTOK', 'TikTok'],
        ['TIENDA-FISICA', 'Tienda física'],
        ['EVENTO', 'Evento'],
        ['WEB', 'Catálogo web'],
        ['REFERIDO', 'Referido'],
      ]),
      ...records(
        'REASONS',
        [
          ['DESISTIMIENTO', 'Desistimiento'],
          ['FALTA-MATERIAL', 'Falta de material'],
          ['IMPAGO', 'Impago'],
        ],
        { type: 'CANCELLATION', requiresObservations: false },
        null,
        10,
        'REASONS:CANCELLATION',
      ),
      ...records(
        'REASONS',
        [
          ['DEFECTO', 'Defecto'],
          ['TALLA-INCORRECTA', 'Talla incorrecta'],
          ['DISENO-INCORRECTO', 'Diseño incorrecto'],
        ],
        { type: 'RETURN', requiresObservations: false },
        null,
        10,
        'REASONS:RETURN',
      ),
      ...(
        [
          ['BLANCO', 'Blanco', '#FFFFFF'],
          ['NEGRO', 'Negro', '#000000'],
          ['GRIS', 'Gris', '#808080'],
          ['ROJO', 'Rojo', '#FF0000'],
          ['AZUL', 'Azul', '#0000FF'],
          ['VERDE', 'Verde', '#008000'],
          ['AMARILLO', 'Amarillo', '#FFFF00'],
          ['ROSADO', 'Rosado', '#FFC0CB'],
          ['NARANJA', 'Naranja', '#FFA500'],
          ['MORADO', 'Morado', '#800080'],
          ['MARRON', 'Marrón', '#A52A2A'],
          ['VINOTINTO', 'Vinotinto', '#800020'],
        ] as const
      ).flatMap(([code, name, tone]) =>
        records('COLORS', [[code, name]], { type: 'SOLID', tones: [tone] }),
      ),
    ],
  },
];
