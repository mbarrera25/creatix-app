import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  MAX_CUSTOMIZATION_ATTACHMENT_BYTES,
  OrderCustomizationAttachmentDto,
  OrderLineCustomizationDto,
  ProductCustomizationRuleDto,
  SaveOrderLineCustomizationsDto,
  UpdateCustomizationApprovalDto,
  UploadCustomizationAttachmentDto,
} from './order-customization.dto';
import { OrderCustomizationsService } from './order-customizations.service';
import {
  CreateOrderDto,
  OrderCatalogQueryDto,
  OrderCatalogVariantOptionDto,
  OrderDetailDto,
  OrderFormOptionsResponseDto,
  OrderListQueryDto,
  OrderOwnerOptionDto,
  OrderPageDto,
  ReassignOrderOwnerDto,
  ResolvedOrderRateDto,
  ResolveOrderRateQueryDto,
  UpdateOrderDto,
} from './order.dto';
import { OrdersService } from './orders.service';

type CommercialRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Pedidos')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los parámetros o datos del pedido no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso comercial no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly customizations: OrderCustomizationsService,
  ) {}

  @Get('form-options')
  @ApiOperation({
    summary:
      'Catálogos activos, miembros de empresa y permisos comerciales para crear/editar pedidos',
  })
  @ApiOkResponse({ type: OrderFormOptionsResponseDto })
  getFormOptions(@Req() { user }: CommercialRequest) {
    return this.orders.getFormOptions(user.id, user.tenantId);
  }

  @Get('resolve-rate')
  @ApiOperation({
    summary:
      'Resuelve la tasa de cambio vigente contra la moneda base para una moneda y fecha de pedido',
  })
  @ApiOkResponse({ type: ResolvedOrderRateDto })
  resolveRate(
    @Req() { user }: CommercialRequest,
    @Query() query: ResolveOrderRateQueryDto,
  ) {
    return this.orders.resolveRate(user.id, user.tenantId, query);
  }

  @Get('products/:productId/customization-rules')
  @ApiOperation({
    summary:
      'Consulta las reglas y límites dimensionales de personalización configurados para un producto',
  })
  @ApiOkResponse({ type: [ProductCustomizationRuleDto] })
  getProductCustomizationRules(
    @Req() { user }: CommercialRequest,
    @Param('productId', uuid) productId: string,
  ) {
    return this.customizations.getProductRules(
      user.id,
      user.tenantId,
      productId,
    );
  }

  @Get('owners')
  @ApiOperation({
    summary: 'Lista miembros activos de la empresa elegibles como responsables',
  })
  @ApiOkResponse({ type: [OrderOwnerOptionDto] })
  listOwners(@Req() { user }: CommercialRequest) {
    return this.orders.listOwners(user.id, user.tenantId);
  }

  @Get('catalog-variants')
  @ApiOperation({
    summary:
      'Busca productos vendibles y sus variantes activas junto a existencias disponibles',
  })
  @ApiOkResponse({ type: [OrderCatalogVariantOptionDto] })
  searchCatalogVariants(
    @Req() { user }: CommercialRequest,
    @Query() query: OrderCatalogQueryDto,
  ) {
    return this.orders.searchCatalogVariants(user.id, user.tenantId, query);
  }

  @Get()
  @ApiOperation({
    summary:
      'Lista paginada de pedidos de la empresa activa (Todos por defecto; Mis pedidos por responsable)',
  })
  @ApiOkResponse({ type: OrderPageDto })
  list(@Req() { user }: CommercialRequest, @Query() query: OrderListQueryDto) {
    return this.orders.list(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta el detalle de un pedido por UUID' })
  @ApiOkResponse({ type: OrderDetailDto })
  @ApiNotFoundResponse({
    description: 'Pedido no encontrado en la empresa activa.',
  })
  find(@Req() { user }: CommercialRequest, @Param('id', uuid) id: string) {
    return this.orders.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({
    summary:
      'Crea un pedido (borrador o confirmado) con líneas, snapshots y responsable inicial',
  })
  @ApiCreatedResponse({ type: OrderDetailDto })
  create(@Req() { user }: CommercialRequest, @Body() dto: CreateOrderDto) {
    return this.orders.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Actualiza cabecera y/o líneas de un pedido sin alterar creador ni responsable',
  })
  @ApiOkResponse({ type: OrderDetailDto })
  @ApiNotFoundResponse({
    description: 'Pedido no encontrado en la empresa activa.',
  })
  update(
    @Req() { user }: CommercialRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateOrderDto,
  ) {
    return this.orders.update(user.id, user.tenantId, id, dto);
  }

  @Post(':id/confirm')
  @ApiOperation({
    summary:
      'Confirma un pedido borrador validando líneas y requisitos de entrega',
  })
  @ApiOkResponse({ type: OrderDetailDto })
  confirm(@Req() { user }: CommercialRequest, @Param('id', uuid) id: string) {
    return this.orders.confirm(user.id, user.tenantId, id);
  }

  @Patch(':id/owner')
  @ApiOperation({
    summary:
      'Reasigna el responsable actual del pedido a otro miembro activo de la empresa',
  })
  @ApiOkResponse({ type: OrderDetailDto })
  reassignOwner(
    @Req() { user }: CommercialRequest,
    @Param('id', uuid) id: string,
    @Body() dto: ReassignOrderOwnerDto,
  ) {
    return this.orders.reassignOwner(user.id, user.tenantId, id, dto);
  }

  // ===== Personalizaciones y archivos adjuntos por línea (CREAT-45) =====

  @Get(':orderId/lines/:lineId/customizations')
  @ApiOperation({
    summary: 'Lista personalizaciones y metadatos de archivos de una línea',
  })
  @ApiOkResponse({ type: [OrderLineCustomizationDto] })
  listLineCustomizations(
    @Req() { user }: CommercialRequest,
    @Param('orderId', uuid) orderId: string,
    @Param('lineId', uuid) lineId: string,
  ) {
    return this.customizations.listForLine(
      user.id,
      user.tenantId,
      orderId,
      lineId,
    );
  }

  @Put(':orderId/lines/:lineId/customizations')
  @ApiOperation({
    summary:
      'Guarda o actualiza las personalizaciones de una línea (preservando archivos de IDs existentes)',
  })
  @ApiOkResponse({ type: [OrderLineCustomizationDto] })
  saveLineCustomizations(
    @Req() { user }: CommercialRequest,
    @Param('orderId', uuid) orderId: string,
    @Param('lineId', uuid) lineId: string,
    @Body() dto: SaveOrderLineCustomizationsDto,
  ) {
    return this.customizations.saveForLine(
      user.id,
      user.tenantId,
      orderId,
      lineId,
      dto,
    );
  }

  @Patch(':orderId/lines/:lineId/customizations/:customizationId/approval')
  @ApiOperation({
    summary: 'Actualiza el estado de aprobación de una personalización',
  })
  @ApiOkResponse({ type: OrderLineCustomizationDto })
  updateCustomizationApproval(
    @Req() { user }: CommercialRequest,
    @Param('orderId', uuid) orderId: string,
    @Param('lineId', uuid) lineId: string,
    @Param('customizationId', uuid) customizationId: string,
    @Body() dto: UpdateCustomizationApprovalDto,
  ) {
    return this.customizations.updateApproval(
      user.id,
      user.tenantId,
      orderId,
      lineId,
      customizationId,
      dto,
    );
  }

  @Post(':orderId/lines/:lineId/customizations/:customizationId/attachments')
  @ApiOperation({
    summary:
      'Sube un archivo privado (ORIGINAL o PRINTABLE) a una personalización',
  })
  @ApiConsumes('multipart/form-data')
  @ApiCreatedResponse({ type: OrderCustomizationAttachmentDto })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_CUSTOMIZATION_ATTACHMENT_BYTES,
        files: 1,
        fields: 4,
        parts: 6,
      },
    }),
  )
  uploadCustomizationAttachment(
    @Req() { user }: CommercialRequest,
    @Param('orderId', uuid) orderId: string,
    @Param('lineId', uuid) lineId: string,
    @Param('customizationId', uuid) customizationId: string,
    @Body() dto: UploadCustomizationAttachmentDto,
    @UploadedFile()
    file?: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    },
  ) {
    return this.customizations.uploadAttachment(
      user.id,
      user.tenantId,
      orderId,
      lineId,
      customizationId,
      dto.kind,
      file,
    );
  }

  @Get(
    ':orderId/lines/:lineId/customizations/:customizationId/attachments/:attachmentId/download',
  )
  @ApiOperation({
    summary: 'Descarga autorizada de un archivo privado de personalización',
  })
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async downloadCustomizationAttachment(
    @Req() { user }: CommercialRequest,
    @Param('orderId', uuid) orderId: string,
    @Param('lineId', uuid) lineId: string,
    @Param('customizationId', uuid) customizationId: string,
    @Param('attachmentId', uuid) attachmentId: string,
    @Query('inline') inline?: string,
  ) {
    const file = await this.customizations.downloadAttachment(
      user.id,
      user.tenantId,
      orderId,
      lineId,
      customizationId,
      attachmentId,
    );
    const canInline = inline === '1' && file.mimeType.startsWith('image/');
    const encodedName = encodeURIComponent(file.fileName);
    return new StreamableFile(file.buffer, {
      type: file.mimeType,
      disposition: `${canInline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodedName}`,
    });
  }

  @Delete(
    ':orderId/lines/:lineId/customizations/:customizationId/attachments/:attachmentId',
  )
  @HttpCode(204)
  @ApiOperation({
    summary: 'Elimina un archivo adjunto de una personalización',
  })
  removeCustomizationAttachment(
    @Req() { user }: CommercialRequest,
    @Param('orderId', uuid) orderId: string,
    @Param('lineId', uuid) lineId: string,
    @Param('customizationId', uuid) customizationId: string,
    @Param('attachmentId', uuid) attachmentId: string,
  ) {
    return this.customizations.removeAttachment(
      user.id,
      user.tenantId,
      orderId,
      lineId,
      customizationId,
      attachmentId,
    );
  }
}
