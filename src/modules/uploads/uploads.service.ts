import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BadRequestError } from '../../utils/errors.js';
import type { AuthUser } from '../../utils/security.js';
import type { AuditService } from '../audit/audit.service.js';

const MIME_TO_EXT: Record<string, { ext: string; mediaType: 'image' | 'video' }> = {
  'image/jpeg': { ext: 'jpg', mediaType: 'image' },
  'image/jpg': { ext: 'jpg', mediaType: 'image' },
  'image/png': { ext: 'png', mediaType: 'image' },
  'image/webp': { ext: 'webp', mediaType: 'image' },
  'video/mp4': { ext: 'mp4', mediaType: 'video' },
  'video/quicktime': { ext: 'mov', mediaType: 'video' },
};

export class UploadsService {
  constructor(
    private readonly uploadsDir: string,
    private readonly audit: AuditService
  ) {
    fs.mkdirSync(this.uploadsDir, { recursive: true });
  }

  async uploadMedia(
    actor: AuthUser,
    input: { fileName: string; mimeType: string; base64: string }
  ) {
    const spec = MIME_TO_EXT[input.mimeType];
    if (!spec) {
      throw new BadRequestError('Unsupported media type');
    }

    const rawBase64 = input.base64.includes(',')
      ? input.base64.split(',').pop() ?? ''
      : input.base64;
    const buffer = Buffer.from(rawBase64, 'base64');

    if (buffer.length === 0 || buffer.length > 12 * 1024 * 1024) {
      throw new BadRequestError('Media file must be between 1 byte and 12 MB.');
    }

    const fileName = `hc_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${spec.ext}`;
    fs.writeFileSync(path.join(this.uploadsDir, fileName), buffer);

    await this.audit.log(
      actor.phone,
      actor.role,
      'MEDIA_UPLOADED',
      fileName,
      `mime=${input.mimeType};bytes=${buffer.length}`
    );

    return {
      url: `/uploads/${fileName}`,
      mediaType: spec.mediaType,
      sizeBytes: buffer.length,
    };
  }
}
