import {
  Body,
  Controller,
  Get,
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
  CheckClientDuplicatesDto,
  ClientAddressResponseDto,
  ClientContactResponseDto,
  ClientDeliveryOptionsResponseDto,
  ClientDetailResponseDto,
  ClientDuplicateMatchDto,
  ClientListQueryDto,
  ClientPageDto,
  ClientResponseDto,
  ClientStatusDto,
  CreateClientAddressDto,
  CreateClientContactDto,
  CreateClientDto,
  UpdateClientAddressDto,
  UpdateClientContactDto,
  UpdateClientDto,
} from './client.dto';
import { ClientsService } from './clients.service';

type CommercialRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Clientes')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los parámetros o datos del cliente no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso comercial no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/clients')
export class ClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista paginada de clientes de la empresa activa',
  })
  @ApiOkResponse({ type: ClientPageDto })
  list(@Req() { user }: CommercialRequest, @Query() query: ClientListQueryDto) {
    return this.clients.list(user.id, user.tenantId, query);
  }

  @Post('check-duplicates')
  @ApiOperation({
    summary:
      'Detecta posibles clientes duplicados en la empresa sin impedir homónimos',
  })
  @ApiOkResponse({ type: [ClientDuplicateMatchDto] })
  checkDuplicates(
    @Req() { user }: CommercialRequest,
    @Body() dto: CheckClientDuplicatesDto,
  ) {
    return this.clients.checkDuplicates(user.id, user.tenantId, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta la ficha completa de un cliente por UUID',
  })
  @ApiOkResponse({ type: ClientDetailResponseDto })
  @ApiNotFoundResponse({
    description: 'Cliente no encontrado en la empresa activa.',
  })
  find(@Req() { user }: CommercialRequest, @Param('id', uuid) id: string) {
    return this.clients.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({
    summary:
      'Crea un cliente en la empresa activa (también usado para alta rápida)',
  })
  @ApiCreatedResponse({ type: ClientResponseDto })
  create(@Req() { user }: CommercialRequest, @Body() dto: CreateClientDto) {
    return this.clients.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita un cliente de la empresa activa' })
  @ApiOkResponse({ type: ClientResponseDto })
  @ApiNotFoundResponse({
    description: 'Cliente no encontrado en la empresa activa.',
  })
  update(
    @Req() { user }: CommercialRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateClientDto,
  ) {
    return this.clients.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Activa o desactiva un cliente' })
  @ApiOkResponse({ type: ClientResponseDto })
  @ApiNotFoundResponse({
    description: 'Cliente no encontrado en la empresa activa.',
  })
  setStatus(
    @Req() { user }: CommercialRequest,
    @Param('id', uuid) id: string,
    @Body() { isActive }: ClientStatusDto,
  ) {
    return this.clients.setStatus(user.id, user.tenantId, id, isActive);
  }

  // ===== Direcciones (CREAT-41) =====

  @Get(':clientId/addresses')
  @ApiOperation({ summary: 'Lista las direcciones de un cliente' })
  @ApiOkResponse({ type: [ClientAddressResponseDto] })
  listAddresses(
    @Req() { user }: CommercialRequest,
    @Param('clientId', uuid) clientId: string,
  ) {
    return this.clients.listAddresses(user.id, user.tenantId, clientId);
  }

  @Post(':clientId/addresses')
  @ApiOperation({ summary: 'Agrega una dirección a un cliente' })
  @ApiCreatedResponse({ type: ClientAddressResponseDto })
  createAddress(
    @Req() { user }: CommercialRequest,
    @Param('clientId', uuid) clientId: string,
    @Body() dto: CreateClientAddressDto,
  ) {
    return this.clients.createAddress(user.id, user.tenantId, clientId, dto);
  }

  @Patch(':clientId/addresses/:addressId')
  @ApiOperation({ summary: 'Edita una dirección del cliente' })
  @ApiOkResponse({ type: ClientAddressResponseDto })
  updateAddress(
    @Req() { user }: CommercialRequest,
    @Param('clientId', uuid) clientId: string,
    @Param('addressId', uuid) addressId: string,
    @Body() dto: UpdateClientAddressDto,
  ) {
    return this.clients.updateAddress(
      user.id,
      user.tenantId,
      clientId,
      addressId,
      dto,
    );
  }

  @Patch(':clientId/addresses/:addressId/status')
  @ApiOperation({ summary: 'Activa o desactiva una dirección del cliente' })
  @ApiOkResponse({ type: ClientAddressResponseDto })
  setAddressStatus(
    @Req() { user }: CommercialRequest,
    @Param('clientId', uuid) clientId: string,
    @Param('addressId', uuid) addressId: string,
    @Body() { isActive }: ClientStatusDto,
  ) {
    return this.clients.setAddressStatus(
      user.id,
      user.tenantId,
      clientId,
      addressId,
      isActive,
    );
  }

  // ===== Contactos (CREAT-41) =====

  @Get(':clientId/contacts')
  @ApiOperation({ summary: 'Lista los contactos adicionales de un cliente' })
  @ApiOkResponse({ type: [ClientContactResponseDto] })
  listContacts(
    @Req() { user }: CommercialRequest,
    @Param('clientId', uuid) clientId: string,
  ) {
    return this.clients.listContacts(user.id, user.tenantId, clientId);
  }

  @Post(':clientId/contacts')
  @ApiOperation({ summary: 'Agrega un contacto a un cliente' })
  @ApiCreatedResponse({ type: ClientContactResponseDto })
  createContact(
    @Req() { user }: CommercialRequest,
    @Param('clientId', uuid) clientId: string,
    @Body() dto: CreateClientContactDto,
  ) {
    return this.clients.createContact(user.id, user.tenantId, clientId, dto);
  }

  @Patch(':clientId/contacts/:contactId')
  @ApiOperation({ summary: 'Edita un contacto del cliente' })
  @ApiOkResponse({ type: ClientContactResponseDto })
  updateContact(
    @Req() { user }: CommercialRequest,
    @Param('clientId', uuid) clientId: string,
    @Param('contactId', uuid) contactId: string,
    @Body() dto: UpdateClientContactDto,
  ) {
    return this.clients.updateContact(
      user.id,
      user.tenantId,
      clientId,
      contactId,
      dto,
    );
  }

  @Patch(':clientId/contacts/:contactId/status')
  @ApiOperation({ summary: 'Activa o desactiva un contacto del cliente' })
  @ApiOkResponse({ type: ClientContactResponseDto })
  setContactStatus(
    @Req() { user }: CommercialRequest,
    @Param('clientId', uuid) clientId: string,
    @Param('contactId', uuid) contactId: string,
    @Body() { isActive }: ClientStatusDto,
  ) {
    return this.clients.setContactStatus(
      user.id,
      user.tenantId,
      clientId,
      contactId,
      isActive,
    );
  }

  @Get(':clientId/delivery-options')
  @ApiOperation({
    summary:
      'Obtiene direcciones y contactos activos del cliente junto al snapshot predeterminado de entrega',
  })
  @ApiOkResponse({ type: ClientDeliveryOptionsResponseDto })
  getDeliveryOptions(
    @Req() { user }: CommercialRequest,
    @Param('clientId', uuid) clientId: string,
  ) {
    return this.clients.getDeliveryOptions(user.id, user.tenantId, clientId);
  }
}
