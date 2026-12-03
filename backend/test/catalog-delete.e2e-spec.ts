import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { PlanTier } from '../generated/prisma/enums';
import { PrismaService } from '../src/database/prisma.service';
import { authedRequest, registerTestUser, TestSession } from './utils/auth';
import { createTestApp } from './utils/test-app';

// Soft delete of customers/products/services/discounts (see the comment on
// Customer.deletedAt in schema.prisma): the entry disappears from every list
// and its own CRUD endpoints, while invoices that reference it — and
// everything derived from those invoices — keep resolving it.
describe('Customer & catalog deletion (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let session: TestSession;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    session = await registerTestUser(app);
    // Same free-tier opt-out as invoice-share-link.e2e-spec.ts — this suite
    // creates two documents and is about deletion, not the plan gate.
    await prisma.company.update({
      where: { id: session.companyId },
      data: {
        premiumGrantedUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        grantedPlanTier: PlanTier.PREMIUM,
      },
    });
  });

  afterAll(async () => {
    await prisma.company.delete({ where: { id: session.companyId } });
    await app.close();
  });

  it('hides deleted entries everywhere but keeps issued invoices intact', async () => {
    const customer = (
      await authedRequest(app, session)
        .post('/api/customers')
        .send({ name: 'E2E Delete Pro', isProfessional: true })
        .expect(201)
    ).body as { id: string };
    const product = (
      await authedRequest(app, session)
        .post('/api/products')
        .send({ name: 'E2E Delete Parquet', unit: 'UNIT', priceCents: 1000, code: 'E2E-DEL-1' })
        .expect(201)
    ).body as { id: string };
    const service = (
      await authedRequest(app, session)
        .post('/api/services')
        .send({ name: 'E2E Delete Pose', priceCents: 5000, defaultVisibility: 'VISIBLE' })
        .expect(201)
    ).body as { id: string };
    const discount = (
      await authedRequest(app, session)
        .post('/api/discounts')
        .send({ name: 'E2E Delete Remise', discountType: 'FIXED', fixedAmountCents: 500 })
        .expect(201)
    ).body as { id: string };

    const invoicePayload = {
      customerName: 'E2E Delete Pro',
      customerId: customer.id,
      documentType: 'DEVIS',
      lines: [
        {
          description: 'Parquet',
          unit: 'UNIT',
          quantity: 2,
          unitPriceCents: 1000,
          productId: product.id,
        },
      ],
      serviceLines: [
        { name: 'Pose', amountCents: 5000, visibility: 'VISIBLE', serviceId: service.id },
      ],
      discountLines: [{ name: 'Remise', amountCents: 500, discountId: discount.id }],
    };
    const invoice = (
      await authedRequest(app, session).post('/api/invoices').send(invoicePayload).expect(201)
    ).body as { id: string };

    for (const [path, id] of [
      ['customers', customer.id],
      ['products', product.id],
      ['services', service.id],
      ['discounts', discount.id],
    ]) {
      await authedRequest(app, session).delete(`/api/${path}/${id}`).expect(204);
      await authedRequest(app, session).get(`/api/${path}/${id}`).expect(404);
      await authedRequest(app, session).delete(`/api/${path}/${id}`).expect(404);
      const list = (await authedRequest(app, session).get(`/api/${path}`).expect(200)).body as {
        id: string;
      }[];
      expect(list.some((row) => row.id === id)).toBe(false);
    }

    // The issued document still resolves every reference — including the
    // live Customer.isProfessional join the PDF's L441-9 mentions depend on.
    const stored = await prisma.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: {
        customer: true,
        lines: true,
        serviceLines: true,
        discountLines: true,
      },
    });
    expect(stored.customerId).toBe(customer.id);
    expect(stored.customer?.isProfessional).toBe(true);
    expect(stored.lines[0].productId).toBe(product.id);
    expect(stored.serviceLines[0].serviceId).toBe(service.id);
    expect(stored.discountLines[0].discountId).toBe(discount.id);

    // Duplicating/converting an older document that references deleted
    // entries keeps working (soft-reference check accepts them).
    await authedRequest(app, session).post('/api/invoices').send(invoicePayload).expect(201);

    // The deleted product's code is free again.
    await authedRequest(app, session)
      .post('/api/products')
      .send({ name: 'E2E Delete Parquet v2', unit: 'UNIT', priceCents: 1200, code: 'E2E-DEL-1' })
      .expect(201);
  });

  it('never lets one company delete another company’s customer', async () => {
    const other = await registerTestUser(app);
    try {
      const foreign = (
        await authedRequest(app, other)
          .post('/api/customers')
          .send({ name: 'E2E Foreign' })
          .expect(201)
      ).body as { id: string };
      await authedRequest(app, session).delete(`/api/customers/${foreign.id}`).expect(404);
      const row = await prisma.customer.findUniqueOrThrow({ where: { id: foreign.id } });
      expect(row.deletedAt).toBeNull();
    } finally {
      await prisma.company.delete({ where: { id: other.companyId } });
    }
  });
});
