import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogsModule } from '../catalogs/catalogs.module';
import { TenantsModule } from '../tenants/tenants.module';
import { Campaign } from './campaign.entity';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { Client, ClientAddress, ClientContact } from './client.entity';
import { ClientsController } from './clients.controller';
import { ClientsService } from './clients.service';
import { CommercialAuthorizationService } from './commercial-authorization.service';
import {
  OrderCustomizationAttachment,
  OrderLineCustomization,
} from './order-customization.entity';
import { OrderCustomizationsService } from './order-customizations.service';
import {
  Order,
  OrderDocumentSequence,
  OrderEvent,
  OrderLine,
} from './order.entity';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [
    TenantsModule,
    CatalogsModule,
    TypeOrmModule.forFeature([
      Client,
      ClientAddress,
      ClientContact,
      Campaign,
      OrderDocumentSequence,
      Order,
      OrderLine,
      OrderEvent,
      OrderLineCustomization,
      OrderCustomizationAttachment,
    ]),
  ],
  controllers: [ClientsController, CampaignsController, OrdersController],
  providers: [
    CommercialAuthorizationService,
    ClientsService,
    CampaignsService,
    OrderCustomizationsService,
    OrdersService,
  ],
  exports: [
    CommercialAuthorizationService,
    ClientsService,
    CampaignsService,
    OrderCustomizationsService,
    OrdersService,
  ],
})
export class CommercialModule {}
