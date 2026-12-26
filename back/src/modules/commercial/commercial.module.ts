import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogsModule } from '../catalogs/catalogs.module';
import { TenantsModule } from '../tenants/tenants.module';
import { Campaign } from './campaign.entity';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { Client, ClientAddress, ClientContact } from './client.entity';
import { CourierAgency } from './courier-agency.entity';
import { ClientsController } from './clients.controller';
import { ClientsService } from './clients.service';
import { CommercialAuthorizationService } from './commercial-authorization.service';
import {
  OrderCustomizationAttachment,
  OrderLineCustomization,
} from './order-customization.entity';
import { OrderCustomizationsService } from './order-customizations.service';
import {
  OrderDelivery,
  OrderDeliveryLine,
  OrderPayment,
} from './order-operations.entity';
import { OrderOperationsService } from './order-operations.service';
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
      CourierAgency,
      Campaign,
      OrderDocumentSequence,
      Order,
      OrderLine,
      OrderEvent,
      OrderLineCustomization,
      OrderCustomizationAttachment,
      OrderPayment,
      OrderDelivery,
      OrderDeliveryLine,
    ]),
  ],
  controllers: [ClientsController, CampaignsController, OrdersController],
  providers: [
    CommercialAuthorizationService,
    ClientsService,
    CampaignsService,
    OrderCustomizationsService,
    OrderOperationsService,
    OrdersService,
  ],
  exports: [
    CommercialAuthorizationService,
    ClientsService,
    CampaignsService,
    OrderCustomizationsService,
    OrderOperationsService,
    OrdersService,
  ],
})
export class CommercialModule {}
