import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { StorageService } from '../../../src/storage/storage.service';

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const PDF_BYTES = Buffer.from('%PDF-1.4 fake pdf content', 'ascii');
const HTML_BYTES = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');

function makeService(dir: string) {
  const config = {
    get: (key: string) =>
      key === 'app.storage.driver' ? 'local' : key === 'app.storage.localPath' ? dir : undefined,
  } as unknown as ConfigService;
  return new StorageService(config);
}

function file(mimetype: string, buffer: Buffer, originalname = 'upload.bin', size?: number) {
  return {
    mimetype,
    buffer,
    originalname,
    size: size ?? buffer.length,
  } as Express.Multer.File;
}

describe('StorageService', () => {
  let dir: string;
  let service: StorageService;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'cobel-storage-'));
    service = makeService(dir);
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  describe('validateFile', () => {
    it('accepts a real PNG declared as image/png', () => {
      expect(() => service.validateFile(file('image/png', PNG_BYTES))).not.toThrow();
    });

    it('accepts a real PDF', () => {
      expect(() => service.validateFile(file('application/pdf', PDF_BYTES))).not.toThrow();
    });

    it.each([
      'image/svg+xml',
      'text/html',
      'application/javascript',
      'application/x-msdownload',
      'application/x-php',
      'application/zip',
      'image/x-icon',
    ])('rejects disallowed MIME type %s', (mime) => {
      expect(() => service.validateFile(file(mime, Buffer.from('data')))).toThrow(
        BadRequestException,
      );
    });

    it('rejects content that does not match the declared MIME (HTML as PNG)', () => {
      expect(() =>
        service.validateFile(file('image/png', HTML_BYTES, 'evil.png')),
      ).toThrow(BadRequestException);
    });

    it('rejects empty files', () => {
      expect(() => service.validateFile(file('image/png', Buffer.alloc(0)))).toThrow(
        BadRequestException,
      );
    });

    it('rejects files over 10 MB', () => {
      const big = Buffer.alloc(10 * 1024 * 1024 + 1);
      // craft valid png header then pad — magic check needs real bytes at offset 0
      PNG_BYTES.copy(big, 0);
      expect(() => service.validateFile(file('image/png', big))).toThrow(
        BadRequestException,
      );
    });
  });

  describe('store', () => {
    it('derives the extension from the MIME allowlist, not the filename', async () => {
      const stored = await service.store(
        file('image/png', PNG_BYTES, '../../evil.html'),
        'blog',
      );
      expect(stored.filename).toMatch(/^[0-9a-f-]{36}\.png$/);
      expect(stored.path).toBe(`blog/${stored.filename}`);
      expect(stored.url).toBe(`/media/blog/${stored.filename}`);
    });

    it('sanitizes the folder segment (no traversal, no special chars)', async () => {
      const stored = await service.store(file('application/pdf', PDF_BYTES), 'a/../b;rm');
      expect(stored.path).not.toContain('..');
      expect(stored.path).toMatch(/^[a-zA-Z0-9/_-]+\/[0-9a-f-]{36}\.pdf$/);
    });
  });

  describe('remove', () => {
    it('rejects path traversal attempts', async () => {
      await expect(service.remove('../../etc/passwd')).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.remove('/absolute/path')).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
