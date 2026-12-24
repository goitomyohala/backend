import { ConfigService } from '@nestjs/config';
import { InquiryStatus } from '@prisma/client';
import { ContactService } from '../../../src/contact/contact.service';
import { PrismaService } from '../../../src/database/prisma.service';
import { MailService } from '../../../src/mail/mail.service';

function makeService() {
  const prisma = {
    contactInquiry: {
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    companyProfile: { findFirst: jest.fn() },
  } as unknown as PrismaService;

  const mail = {
    sendInquiryConfirmation: jest.fn().mockResolvedValue({ sent: true }),
    sendAdminAlert: jest.fn().mockResolvedValue({ sent: true }),
  } as unknown as MailService;

  const config = {
    get: jest.fn().mockReturnValue(undefined),
  } as unknown as ConfigService;

  return {
    service: new ContactService(prisma, mail, config),
    prisma,
    mail,
  };
}

const validDto = {
  name: 'Jane Doe',
  email: 'Jane@Example.com',
  phone: '+15551234567',
  company: 'Acme',
  subject: 'Hello',
  message: 'This is a valid inquiry message.',
};

describe('ContactService.createInquiry', () => {
  it('stores the inquiry and returns only the reference number', async () => {
    const { service, prisma, mail } = makeService();
    (prisma.companyProfile.findFirst as jest.Mock).mockResolvedValue({ email: 'admin@x.com' });
    (prisma.contactInquiry.create as jest.Mock).mockImplementation(({ data }) =>
      Promise.resolve({ id: '1', ...data }),
    );

    const result = await service.createInquiry(validDto as never, '127.0.0.1');

    expect(result.received).toBe(true);
    expect(result.referenceNumber).toMatch(/^INQ-[0-9A-F]{8}$/);

    const createArg = (prisma.contactInquiry.create as jest.Mock).mock.calls[0][0];
    expect(createArg.data.email).toBe('jane@example.com');
    expect(createArg.data.statusHistory[0].status).toBe(InquiryStatus.NEW);

    // Admin alert + client confirmation are fired asynchronously.
    await new Promise((r) => setImmediate(r));
    expect(mail.sendAdminAlert).toHaveBeenCalled();
    expect(mail.sendInquiryConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'jane@example.com' }),
    );
  });

  it('silently discards honeypot submissions without touching the database', async () => {
    const { service, prisma, mail } = makeService();

    const result = await service.createInquiry(
      { ...validDto, website: 'http://spam.example' } as never,
      '127.0.0.1',
    );

    expect(result.received).toBe(true);
    expect(result.referenceNumber).toMatch(/^INQ-/);
    expect(prisma.contactInquiry.create).not.toHaveBeenCalled();
    expect(mail.sendInquiryConfirmation).not.toHaveBeenCalled();
  });
});
