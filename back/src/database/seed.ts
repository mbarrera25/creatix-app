import 'reflect-metadata';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { Tenant, TenantStatus } from '../modules/tenants/tenant.entity';
import { RefreshToken } from '../modules/auth/refresh-token.entity';
import { PlatformRole, User } from '../modules/tenants/user.entity';
import { TenantMembership, TenantRole } from '../modules/tenants/tenant-membership.entity';

const dataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USERNAME ?? 'creatix',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE ?? 'creatix',
  entities: [Tenant, User, RefreshToken, TenantMembership],
  synchronize: false,
});

async function seed() {
  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@cielo.test';
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!password?.trim()) {
    throw new Error('Define SEED_ADMIN_PASSWORD antes de ejecutar el seed');
  }

  await dataSource.initialize();
  const tenantRepo = dataSource.getRepository(Tenant);
  let tenant = await tenantRepo.findOne({ where: { slug: 'cielo-print' } });
  tenant ??= await tenantRepo.save({
    name: 'Cielo Print',
    slug: 'cielo-print',
    isActive: true,
    status: TenantStatus.ACTIVE,
  });
  if (tenant.status !== TenantStatus.ACTIVE) {
    tenant.status = TenantStatus.ACTIVE;
    tenant.isActive = true;
    tenant = await tenantRepo.save(tenant);
  }

  const userRepo = dataSource.getRepository(User);
  let user = await userRepo.findOne({ where: { email } });
  if (!user) {
    user = await userRepo.save({
      email,
      firstName: 'Mariana',
      lastName: 'Gomez',
      isActive: true,
      platformRole: PlatformRole.ADMIN,
      passwordHash: await bcrypt.hash(password, 12),
    });
  }
  if (user.platformRole !== PlatformRole.ADMIN) {
    user.platformRole = PlatformRole.ADMIN;
    user = await userRepo.save(user);
  }
  const membershipRepo = dataSource.getRepository(TenantMembership);
  const membership = await membershipRepo.findOne({ where: { userId: user.id, tenantId: tenant.id } });
  if (!membership) {
    await membershipRepo.save({
      userId: user.id,
      tenantId: tenant.id,
      role: TenantRole.OWNER,
      isActive: true,
    });
  }
  console.log(`Seed creado: ${user.email} en ${tenant.name}`);
  await dataSource.destroy();
}

void seed();
