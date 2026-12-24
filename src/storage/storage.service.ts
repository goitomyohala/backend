import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageDriver } from '../config/env.validation';
import { mkdir, writeFile, unlink } from 'fs/promises';
import { createReadStream, existsSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import type { Readable } from 'stream';
import type { Express } from 'express';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

export interface StoredFile {
  filename: string;
  path: string;   // storage-relative
  url: string;    // public URL path
  size: number;
  mimeType: string;
}

/**
 * Allowlist keyed by MIME type. The stored extension is ALWAYS derived from
 * this map — never from the client-supplied filename — so a file named
 * "evil.html" uploaded as image/png can never be served as text/html.
 * SVG is deliberately excluded: it can carry executable script and would be
 * served same-origin from /media/* (stored XSS).
 */
const ALLOWED_TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  'image/jpeg': {
    ext: 'jpg',
    magic: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/png': {
    ext: 'png',
    magic: (b) =>
      b.length > 8 &&
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  'image/webp': {
    ext: 'webp',
    magic: (b) =>
      b.length > 12 &&
      b.toString('ascii', 0, 4) === 'RIFF' &&
      b.toString('ascii', 8, 12) === 'WEBP',
  },
  'image/gif': {
    ext: 'gif',
    magic: (b) => b.length > 6 && /^GIF8[79]a$/.test(b.toString('ascii', 0, 6)),
  },
  'application/pdf': {
    ext: 'pdf',
    magic: (b) => b.length > 5 && b.toString('ascii', 0, 5) === '%PDF-',
  },
};

const MAX_SIZE = 10 * 1024 * 1024; // 10 MB

@Injectable()
export class StorageService {
  constructor(private readonly config: ConfigService) {}

  get driver(): StorageDriver {
    return this.config.get<StorageDriver>('app.storage.driver') ?? StorageDriver.Local;
  }

  private get localPath(): string {
    return this.config.get<string>('app.storage.localPath') ?? './storage';
  }

  private _s3?: S3Client;

  private s3Client(): S3Client {
    if (this._s3) return this._s3;
    const s3 = this.config.get<{
      bucket?: string;
      region?: string;
      accessKey?: string;
      secretKey?: string;
      endpoint?: string;
    }>('app.storage.s3');
    if (!s3?.bucket || !s3.region || !s3.accessKey || !s3.secretKey) {
      throw new BadRequestException(
        'S3 storage is not configured (STORAGE_S3_BUCKET/REGION/ACCESS_KEY/SECRET_KEY required)',
      );
    }
    this._s3 = new S3Client({
      region: s3.region,
      endpoint: s3.endpoint, // optional — for MinIO/R2/Wasabi
      forcePathStyle: !!s3.endpoint,
      credentials: { accessKeyId: s3.accessKey, secretAccessKey: s3.secretKey },
    });
    return this._s3;
  }

  private s3PublicUrl(key: string): string {
    const s3 = this.config.get<{ bucket?: string; endpoint?: string; publicUrl?: string }>(
      'app.storage.s3',
    );
    if (s3?.publicUrl) return `${s3.publicUrl.replace(/\/$/, '')}/${key}`;
    const host = s3?.endpoint ?? `https://s3.${this.config.get<string>('app.storage.s3.region')}.amazonaws.com`;
    return `${host.replace(/\/$/, '')}/${s3?.bucket}/${key}`;
  }

  validateFile(file: Express.Multer.File): void {
    const allowed = ALLOWED_TYPES[file.mimetype];
    if (!allowed) {
      throw new BadRequestException(`File type ${file.mimetype} is not allowed`);
    }
    if (file.size > MAX_SIZE || file.size === 0) {
      throw new BadRequestException('File exceeds the 10 MB limit or is empty');
    }
    // Magic-byte check: the declared MIME type must match the actual content.
    if (!allowed.magic(file.buffer)) {
      throw new BadRequestException('File content does not match its declared type');
    }
  }

  async store(file: Express.Multer.File, folder = 'uploads'): Promise<StoredFile> {
    this.validateFile(file);

    if (this.driver === StorageDriver.Local) {
      const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, '');
      const ext = ALLOWED_TYPES[file.mimetype].ext;
      const filename = `${randomUUID()}.${ext}`;
      const dir = join(this.localPath, safeFolder);
      await mkdir(dir, { recursive: true });
      const fullPath = join(dir, filename);
      await writeFile(fullPath, file.buffer);
      const urlPath = `/media/${safeFolder}/${filename}`;
      return {
        filename,
        path: `${safeFolder}/${filename}`,
        url: urlPath,
        size: file.size,
        mimeType: file.mimetype,
      };
    }

    if (this.driver === StorageDriver.S3) {
      const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, '');
      const ext = ALLOWED_TYPES[file.mimetype].ext;
      const key = `${safeFolder}/${randomUUID()}.${ext}`;
      const bucket = this.config.get<string>('app.storage.s3.bucket')!;
      await this.s3Client().send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
          // Never let the object be executed/served as active content.
          ContentDisposition: 'inline',
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
      return {
        filename: key.split('/').pop()!,
        path: key,
        url: this.s3PublicUrl(key),
        size: file.size,
        mimeType: file.mimetype,
      };
    }

    throw new Error(`Unknown storage driver: ${this.driver}`);
  }

  async remove(storagePath: string): Promise<void> {
    const normalized = storagePath.replace(/\\/g, '/');
    if (normalized.includes('..') || normalized.startsWith('/')) {
      throw new BadRequestException('Invalid storage path');
    }
    if (this.driver === StorageDriver.S3) {
      const bucket = this.config.get<string>('app.storage.s3.bucket');
      if (!bucket) return;
      await this.s3Client()
        .send(new DeleteObjectCommand({ Bucket: bucket, Key: normalized }))
        .catch(() => undefined);
      return;
    }
    if (this.driver === StorageDriver.Local) {
      await unlink(join(this.localPath, normalized)).catch(() => undefined);
    }
  }

  /**
   * Opens a stored object for streaming (admin downloads, private files).
   * Driver-agnostic: local disk or S3 GetObject.
   */
  async openReadStream(storagePath: string): Promise<Readable> {
    const normalized = storagePath.replace(/\\/g, '/');
    if (normalized.includes('..') || normalized.startsWith('/')) {
      throw new BadRequestException('Invalid storage path');
    }
    if (this.driver === StorageDriver.S3) {
      const bucket = this.config.get<string>('app.storage.s3.bucket');
      if (!bucket) throw new BadRequestException('S3 storage is not configured');
      const res = await this.s3Client().send(
        new GetObjectCommand({ Bucket: bucket, Key: normalized }),
      );
      return res.Body as Readable;
    }
    const fullPath = join(this.localPath, normalized);
    if (!existsSync(fullPath)) {
      throw new BadRequestException('Stored file not found');
    }
    return createReadStream(fullPath);
  }
}
