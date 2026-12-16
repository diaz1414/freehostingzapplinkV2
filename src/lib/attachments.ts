import {
  ALLOWED_IMAGE_TYPES,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
} from '@shared/constants';
import { formatBytes } from './format';

export type AttachmentRejectCode = 'TOO_MANY' | 'TOO_LARGE' | 'BAD_TYPE';

export interface AttachmentValidation {
  accepted: File[];
  rejected: { name: string; code: AttachmentRejectCode }[];
}

/**
 * Validate candidate files client-side BEFORE uploading. Mirrors the server
 * rules exactly: max 3 images, max 2 MB each, JPG/PNG/WEBP only.
 */
export function validateAttachmentFiles(existingCount: number, files: File[]): AttachmentValidation {
  const accepted: File[] = [];
  const rejected: { name: string; code: AttachmentRejectCode }[] = [];
  let total = existingCount;

  for (const file of files) {
    const typeOk = (ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type);
    const ext = file.name.toLowerCase().slice(file.name.lastIndexOf('.'));
    const extOk = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext);
    if (!typeOk || !extOk) {
      rejected.push({ name: file.name, code: 'BAD_TYPE' });
      continue;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      rejected.push({ name: file.name, code: 'TOO_LARGE' });
      continue;
    }
    if (total >= MAX_ATTACHMENTS) {
      rejected.push({ name: file.name, code: 'TOO_MANY' });
      continue;
    }
    accepted.push(file);
    total += 1;
  }
  return { accepted, rejected };
}

export function summarizeRejects(rejected: { name: string; code: AttachmentRejectCode }[], lang: 'id' | 'en'): string {
  if (rejected.length === 0) return '';
  const codes = new Set(rejected.map((r) => r.code));
  const parts: string[] = [];
  if (codes.has('BAD_TYPE')) {
    parts.push(lang === 'en' ? 'Only JPG, PNG, or WEBP images are allowed.' : 'Format gambar hanya JPG, PNG, atau WEBP.');
  }
  if (codes.has('TOO_LARGE')) {
    parts.push(lang === 'en' ? 'Each image must be at most 2 MB.' : 'Ukuran tiap gambar maksimal 2 MB.');
  }
  if (codes.has('TOO_MANY')) {
    parts.push(lang === 'en' ? `Maximum ${MAX_ATTACHMENTS} images per ticket/message.` : `Maksimal ${MAX_ATTACHMENTS} gambar per tiket/pesan.`);
  }
  return parts.join(' ');
}

export { MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, formatBytes };
