import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  CheckSupplierDuplicatesDto,
  CreateSupplierContactDto,
  CreateSupplierDto,
  SetSupplierStatusDto,
  SupplierContactResponseDto,
  SupplierDetailResponseDto,
  SupplierDuplicateMatchDto,
  SupplierListQueryDto,
  SupplierPageDto,
  SupplierResponseDto,
  UpdateSupplierContactDto,
  UpdateSupplierDto,
} from './supplier.dto';
import { SuppliersService } from './suppliers.service';

type PurchasingRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Proveedores')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los datos o parámetros enviados no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso requerido no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  @ApiOperation({
    summary:
      'Lista paginada de proveedores de la empresa activa con búsqueda, filtros y ordenamiento',
  })
  @ApiOkResponse({ type: SupplierPageDto })
  list(
    @Req() { user }: PurchasingRequest,
    @Query() query: SupplierListQueryDto,
  ) {
    return this.suppliers.list(user.id, user.tenantId, query);
  }

  @Post('check-duplicates')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Detecta posibles proveedores duplicados por documento, teléfono/WhatsApp o nombre (advertencia no bloqueante)',
  })
  @ApiOkResponse({ type: [SupplierDuplicateMatchDto] })
  checkDuplicates(
    @Req() { user }: PurchasingRequest,
    @Body() dto: CheckSupplierDuplicatesDto,
  ) {
    return this.suppliers.checkDuplicates(user.id, user.tenantId, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta la ficha detallada de un proveedor con sus contactos',
  })
  @ApiOkResponse({ type: SupplierDetailResponseDto })
  @ApiNotFoundResponse({
    description: 'Proveedor no encontrado en la empresa activa.',
  })
  find(@Req() { user }: PurchasingRequest, @Param('id', uuid) id: string) {
    return this.suppliers.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea un nuevo proveedor en la empresa activa' })
  @ApiCreatedResponse({ type: SupplierResponseDto })
  create(@Req() { user }: PurchasingRequest, @Body() dto: CreateSupplierDto) {
    return this.suppliers.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualiza los datos de un proveedor existente' })
  @ApiOkResponse({ type: SupplierResponseDto })
  @ApiNotFoundResponse({
    description: 'Proveedor no encontrado en la empresa activa.',
  })
  update(
    @Req() { user }: PurchasingRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.suppliers.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Activa o desactiva un proveedor preservando su historial',
  })
  @ApiOkResponse({ type: SupplierResponseDto })
  @ApiNotFoundResponse({
    description: 'Proveedor no encontrado en la empresa activa.',
  })
  setStatus(
    @Req() { user }: PurchasingRequest,
    @Param('id', uuid) id: string,
    @Body() dto: SetSupplierStatusDto,
  ) {
    return this.suppliers.setStatus(user.id, user.tenantId, id, dto.isActive);
  }

  // ===== Contactos de proveedor =====

  @Get(':supplierId/contacts')
  @ApiOperation({ summary: 'Lista los contactos asociados a un proveedor' })
  @ApiOkResponse({ type: [SupplierContactResponseDto] })
  listContacts(
    @Req() { user }: PurchasingRequest,
    @Param('supplierId', uuid) supplierId: string,
  ) {
    return this.suppliers.listContacts(user.id, user.tenantId, supplierId);
  }

  @Post(':supplierId/contacts')
  @ApiOperation({ summary: 'Agrega un contacto a un proveedor' })
  @ApiCreatedResponse({ type: SupplierContactResponseDto })
  createContact(
    @Req() { user }: PurchasingRequest,
    @Param('supplierId', uuid) supplierId: string,
    @Body() dto: CreateSupplierContactDto,
  ) {
    return this.suppliers.createContact(
      user.id,
      user.tenantId,
      supplierId,
      dto,
    );
  }

  @Patch(':supplierId/contacts/:contactId')
  @ApiOperation({ summary: 'Edita un contacto de proveedor' })
  @ApiOkResponse({ type: SupplierContactResponseDto })
  updateContact(
    @Req() { user }: PurchasingRequest,
    @Param('supplierId', uuid) supplierId: string,
    @Param('contactId', uuid) contactId: string,
    @Body() dto: UpdateSupplierContactDto,
  ) {
    return this.suppliers.updateContact(
      user.id,
      user.tenantId,
      supplierId,
      contactId,
      dto,
    );
  }

  @Patch(':supplierId/contacts/:contactId/status')
  @ApiOperation({ summary: 'Activa o desactiva un contacto de proveedor' })
  @ApiOkResponse({ type: SupplierContactResponseDto })
  setContactStatus(
    @Req() { user }: PurchasingRequest,
    @Param('supplierId', uuid) supplierId: string,
    @Param('contactId', uuid) contactId: string,
    @Body() dto: SetSupplierStatusDto,
  ) {
    return this.suppliers.setContactStatus(
      user.id,
      user.tenantId,
      supplierId,
      contactId,
      dto.isActive,
    );
  }
}
