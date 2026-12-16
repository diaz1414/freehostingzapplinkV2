import { mkdirSync, writeFileSync, existsSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { env } from '../config';
import { Errors } from '../http';
import {
  ALLOWED_IMAGE_TYPES,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
} from '@shared/constants';
import { checkAttachmentCount, checkAttachmentMeta, sniffImageMime } from '@shared/validation';
import type { TicketAttachment } from '@shared/types';
import { randomString } from '../security';

const uploadRoot = path.resolve(process.cwd(), env.uploadDir);
const ticketsDir = path.join(uploadRoot, 'tickets');
mkdirSync(ticketsDir, { recursive: true });

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export interface UploadStore {
  attachments: TicketAttachment[];
  /** Files that were written; cleaned up if the DB insert later fails. */
  writtenPaths: string[];
}

/**
 * Parse a multipart/form-data body containing `files` (multiple). Enforces:
 *   - max 3 files
 *   - max 2 MB each (2,097,152 bytes)
 *   - only image/jpeg, image/png, image/webp (name + mime + magic bytes)
 * Returns saved attachment metadata + absolute paths for cleanup on failure.
 */
export async function parseAndStoreUploads(req: Request, prefix: 'ticket' | 'msg'): Promise<UploadStore> {
  const contentType = req.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    throw Errors.badRequest('Upload harus multipart/form-data.', 'Upload must be multipart/form-data.');
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw Errors.badRequest('Body multipart tidak valid.', 'Invalid multipart body.');
  }
  const rawFiles = form.getAll('files').filter((f): f is File => typeof f !== 'string');
  const single = form.get('file');
  if (single && typeof single !== 'string') rawFiles.push(single);

  const countCheck = checkAttachmentCount(rawFiles.length);
  if (!countCheck.ok) {
    throw Errors.badRequest(countCheck.messageId!, countCheck.messageEn!, { code: countCheck.code });
  }

  const attachments: TicketAttachment[] = [];
  const written: string[] = [];
  try {
    for (const file of rawFiles) {
      const name = file.name || 'image';
      const metaCheck = checkAttachmentMeta(name, file.size, file.type);
      if (!metaCheck.ok) {
        throw Errors.badRequest(metaCheck.messageId!, metaCheck.messageEn!, { code: metaCheck.code });
      }
      const buf = new Uint8Array(await file.arrayBuffer());
      if (buf.byteLength > MAX_ATTACHMENT_BYTES) {
        throw Errors.badRequest('Ukuran tiap gambar maksimal 2 MB.', 'Each image must be at most 2 MB.', { code: 'TOO_LARGE' });
      }
      const sniffed = sniffImageMime(buf);
      if (!sniffed || !(ALLOWED_IMAGE_TYPES as readonly string[]).includes(sniffed)) {
        throw Errors.badRequest('Isi file bukan gambar JPG/PNG/WEBP yang valid.', 'File content is not a valid JPG/PNG/WEBP image.', { code: 'BAD_TYPE' });
      }
      const id = `${prefix}_${Date.now().toString(36)}_${randomString(10)}`;
      const filename = `${id}${EXT_BY_MIME[sniffed]}`;
      const abs = path.join(ticketsDir, filename);
      writeFileSync(abs, buf);
      written.push(abs);
      attachments.push({
        id,
        url: `/uploads/tickets/${filename}`,
        name: sanitizeFileName(name),
        size: buf.byteLength,
        mime: sniffed,
      });
    }
  } catch (err) {
    cleanupFiles(written);
    throw err;
  }

  return { attachments, writtenPaths: written };
}

export function cleanupFiles(paths: string[]): void {
  for (const p of paths) {
    try {
      if (existsSync(p)) unlinkSync(p);
    } catch {
      // ignore
    }
  }
}

function sanitizeFileName(name: string): string {
  return path.basename(name).replace(/[^\w.\- ()]/g, '_').slice(0, 80);
}

/** Validate that attachment URLs provided as JSON belong to our upload store. */
export function validateAttachmentUrls(list: unknown): TicketAttachment[] {
  if (!Array.isArray(list)) return [];
  const countCheck = checkAttachmentCount(list.length);
  if (!countCheck.ok) throw Errors.badRequest(countCheck.messageId!, countCheck.messageEn!, { code: countCheck.code });
  const out: TicketAttachment[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Partial<TicketAttachment>;
    if (typeof a.url !== 'string' || !a.url.startsWith('/uploads/tickets/')) {
      throw Errors.badRequest('Lampiran tidak valid.', 'Invalid attachment.');
    }
    const base = path.basename(a.url);
    const abs = path.join(ticketsDir, base);
    if (!existsSync(abs)) throw Errors.badRequest('Lampiran tidak ditemukan di server.', 'Attachment not found on server.');
    const size = statSync(abs).size;
    if (size > MAX_ATTACHMENT_BYTES) throw Errors.badRequest('Lampiran melebihi 2 MB.', 'Attachment exceeds 2 MB.');
    const ext = path.extname(base).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    out.push({
      id: typeof a.id === 'string' ? a.id : base,
      url: `/uploads/tickets/${base}`,
      name: typeof a.name === 'string' ? sanitizeFileName(a.name) : base,
      size,
      mime,
    });
  }
  return out;
}

export function uploadsRoot(): string {
  return uploadRoot;
}
