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
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  CampaignListQueryDto,
  CampaignPageDto,
  CampaignResponseDto,
  CampaignStatusDto,
  CreateCampaignDto,
  UpdateCampaignDto,
} from './campaign.dto';
import { CampaignsService } from './campaigns.service';

type CommercialRequest = { user: { id: string; tenantId?: string } };
const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('Campañas comerciales')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Los parámetros o datos de la campaña no son válidos.',
})
@ApiUnauthorizedResponse({ description: 'Sesión no válida.' })
@ApiForbiddenResponse({
  description: 'Empresa activa o permiso comercial no disponible.',
})
@UseGuards(AuthGuard('jwt'))
@Controller('tenants/active/campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista paginada de campañas comerciales de la empresa activa',
  })
  @ApiOkResponse({ type: CampaignPageDto })
  list(
    @Req() { user }: CommercialRequest,
    @Query() query: CampaignListQueryDto,
  ) {
    return this.campaigns.list(user.id, user.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta una campaña comercial por UUID' })
  @ApiOkResponse({ type: CampaignResponseDto })
  @ApiNotFoundResponse({
    description: 'Campaña no encontrada en la empresa activa.',
  })
  find(@Req() { user }: CommercialRequest, @Param('id', uuid) id: string) {
    return this.campaigns.find(user.id, user.tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea una campaña comercial en la empresa activa' })
  @ApiCreatedResponse({ type: CampaignResponseDto })
  @ApiConflictResponse({
    description: 'Ya existe una campaña con ese nombre en la empresa activa.',
  })
  create(@Req() { user }: CommercialRequest, @Body() dto: CreateCampaignDto) {
    return this.campaigns.create(user.id, user.tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita una campaña comercial de la empresa activa' })
  @ApiOkResponse({ type: CampaignResponseDto })
  @ApiNotFoundResponse({
    description: 'Campaña no encontrada en la empresa activa.',
  })
  @ApiConflictResponse({
    description: 'Ya existe una campaña con ese nombre en la empresa activa.',
  })
  update(
    @Req() { user }: CommercialRequest,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateCampaignDto,
  ) {
    return this.campaigns.update(user.id, user.tenantId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Cambia el estado de una campaña comercial' })
  @ApiOkResponse({ type: CampaignResponseDto })
  @ApiNotFoundResponse({
    description: 'Campaña no encontrada en la empresa activa.',
  })
  setStatus(
    @Req() { user }: CommercialRequest,
    @Param('id', uuid) id: string,
    @Body() { status }: CampaignStatusDto,
  ) {
    return this.campaigns.setStatus(user.id, user.tenantId, id, status);
  }
}
