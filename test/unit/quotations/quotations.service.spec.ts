import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QuoteStatus } from '@prisma/client';
import { QuotationsService } from '../../../src/quotations/quotations.service';
import { PrismaService } from '../../../src/database/prisma.service';
import { MailService } from '../../../src/mail/mail.service';
import { StorageService } from '../../../src/storage/storage.service';

const SERVICE_ID = '11111111-1111-1111-1111-111111111111';

function makeService() {
  const prisma = {
    quoteRequest: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    service: { findUnique: jest.fn() },
    companyProfile: { findFirst: jest.fn() },
  } as unknown as PrismaService;

  const mail = {
    sendQuoteConfirmation: jest.fn().mockResolvedValue({ sent: true }),
    sendAdminAlert: jest.fn().mockResolvedValue({ sent: true }),
  } as unknown as MailService;

  const storage = {
    store: jest.fn().mockResolvedValue({ path: 'private/inquiries/file.pdf' }),
    remove: jest.fn().mockResolvedValue(undefined),
  } as unknown as StorageService;

  const config = { get: jest.fn().mockReturnValue(undefined) } as unknown as ConfigService;

  return {
    service: new QuotationsService(prisma, mail, storage, config),
    prisma,
    mail,
    storage,
  };
}

const validDto = {
  name: 'Jane Doe',
  email: 'jane@example.com',
  phone: '+15551234567',
  company: 'Acme',
  serviceId: SERVICE_ID,
  projectTitle: 'E-commerce rebuild',
  budgetRange: '1.8M – 6M ETB',
  timeline: '3–6 months',
  message: 'We need a full rebuild of our online store.',
};

describe('QuotationsService.createQuoteRequest', () => {
  it('rejects an unknown serviceId', async () => {
    const { service, prisma } = makeService();
    (prisma.service.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.createQuoteRequest(validDto as never)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.quoteRequest.create).not.toHaveBeenCalled();
  });

  it('stores the request and returns only the reference number', async () => {
    const { service, prisma, mail } = makeService();
    (prisma.service.findUnique as jest.Mock).mockResolvedValue({ id: SERVICE_ID });
    (prisma.companyProfile.findFirst as jest.Mock).mockResolvedValue({ email: 'admin@x.com' });
    (prisma.quoteRequest.create as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({ id: '1', ...data }),
    );

    const result = await service.createQuoteRequest(validDto as never);

    expect(result.received).toBe(true);
    expect(result.referenceNumber).toMatch(/^QTE-[0-9A-F]{8}$/);

    const createArg = (prisma.quoteRequest.create as jest.Mock).mock.calls[0][0];
    expect(createArg.data.serviceId).toBe(SERVICE_ID);
    expect(createArg.data.statusHistory[0].status).toBe(QuoteStatus.NEW);

    await new Promise((r) => setImmediate(r));
    expect(mail.sendAdminAlert).toHaveBeenCalled();
    expect(mail.sendQuoteConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'jane@example.com' }),
    );
  });

  it('stores an uploaded attachment via private storage', async () => {
    const { service, prisma, storage } = makeService();
    (prisma.service.findUnique as jest.Mock).mockResolvedValue({ id: SERVICE_ID });
    (prisma.quoteRequest.create as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({ id: '1', ...data }),
    );

    const file = {
      originalname: 'brief.pdf',
      mimetype: 'application/pdf',
      size: 1024,
    } as Express.Multer.File;

    await service.createQuoteRequest(validDto as never, file);

    expect(storage.store).toHaveBeenCalledWith(file, 'private/inquiries');
    const createArg = (prisma.quoteRequest.create as jest.Mock).mock.calls[0][0];
    expect(createArg.data.attachmentPath).toBe('private/inquiries/file.pdf');
    expect(createArg.data.attachmentName).toBe('brief.pdf');
  });

  it('rejects attachments over 10 MB', async () => {
    const { service, prisma, storage } = makeService();
    (prisma.service.findUnique as jest.Mock).mockResolvedValue({ id: SERVICE_ID });
    const file = {
      originalname: 'big.zip',
      mimetype: 'application/zip',
      size: 11 * 1024 * 1024,
    } as Express.Multer.File;

    await expect(service.createQuoteRequest(validDto as never, file)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(storage.store).not.toHaveBeenCalled();
  });

  it('silently discards honeypot submissions without touching the database', async () => {
    const { service, prisma, mail } = makeService();

    const result = await service.createQuoteRequest({
      ...validDto,
      website: 'http://spam.example',
    } as never);

    expect(result.received).toBe(true);
    expect(result.referenceNumber).toMatch(/^QTE-/);
    expect(prisma.quoteRequest.create).not.toHaveBeenCalled();
    expect(mail.sendQuoteConfirmation).not.toHaveBeenCalled();
  });
});
