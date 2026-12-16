import {
  ALLOWED_IMAGE_TYPES,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  TICKET_CATEGORIES,
  type Lang,
  type TicketCategory,
} from './constants';

export interface ValidationIssue {
  field: string;
  messageId: string;
  messageEn: string;
}

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
const SERVER_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9 _-]{1,46}[a-zA-Z0-9]$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateUsername(v: string): ValidationIssue | null {
  if (!USERNAME_RE.test(v)) {
    return {
      field: 'username',
      messageId: 'Username harus 3–20 karakter: huruf, angka, atau garis bawah.',
      messageEn: 'Username must be 3–20 characters: letters, numbers, or underscores.',
    };
  }
  return null;
}

export function validateEmail(v: string): ValidationIssue | null {
  const s = v.trim();
  if (s.length > 190 || !EMAIL_RE.test(s)) {
    return {
      field: 'email',
      messageId: 'Format email tidak valid.',
      messageEn: 'Invalid email format.',
    };
  }
  return null;
}

export function validatePassword(v: string): ValidationIssue | null {
  if (v.length < 8 || v.length > 128) {
    return {
      field: 'password',
      messageId: 'Password harus 8–128 karakter.',
      messageEn: 'Password must be 8–128 characters.',
    };
  }
  if (!/[A-Za-z]/.test(v) || !/[0-9]/.test(v)) {
    return {
      field: 'password',
      messageId: 'Password harus mengandung huruf dan angka.',
      messageEn: 'Password must contain letters and numbers.',
    };
  }
  return null;
}

export function validateServerName(v: string): ValidationIssue | null {
  const s = v.trim();
  if (s.length < 3 || s.length > 48 || !SERVER_NAME_RE.test(s)) {
    return {
      field: 'serverName',
      messageId: 'Nama server 3–48 karakter: huruf, angka, spasi, dash, atau underscore.',
      messageEn: 'Server name must be 3–48 characters: letters, numbers, spaces, dash, or underscore.',
    };
  }
  return null;
}

export function validateSubject(v: string): ValidationIssue | null {
  const s = v.trim();
  if (s.length < 4 || s.length > 120) {
    return {
      field: 'subject',
      messageId: 'Subjek tiket harus 4–120 karakter.',
      messageEn: 'Ticket subject must be 4–120 characters.',
    };
  }
  return null;
}

export function validateTicketBody(v: string): ValidationIssue | null {
  const s = v.trim();
  if (s.length < 2 || s.length > 4000) {
    return {
      field: 'body',
      messageId: 'Pesan harus 2–4000 karakter.',
      messageEn: 'Message must be 2–4000 characters.',
    };
  }
  return null;
}

export function isTicketCategory(v: string): v is TicketCategory {
  return (TICKET_CATEGORIES as readonly string[]).includes(v);
}

export interface FileCheckResult {
  ok: boolean;
  code?: 'TOO_MANY' | 'TOO_LARGE' | 'BAD_TYPE';
  messageId?: string;
  messageEn?: string;
}

export function checkAttachmentCount(count: number): FileCheckResult {
  if (count > MAX_ATTACHMENTS) {
    return {
      ok: false,
      code: 'TOO_MANY',
      messageId: `Maksimal ${MAX_ATTACHMENTS} gambar per tiket/pesan.`,
      messageEn: `Maximum ${MAX_ATTACHMENTS} images per ticket/message.`,
    };
  }
  return { ok: true };
}

export function checkAttachmentMeta(name: string, size: number, mime: string): FileCheckResult {
  const ext = name.toLowerCase().slice(name.lastIndexOf('.'));
  const typeOk = (ALLOWED_IMAGE_TYPES as readonly string[]).includes(mime);
  const extOk = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext);
  if (!typeOk || !extOk) {
    return {
      ok: false,
      code: 'BAD_TYPE',
      messageId: 'Format gambar hanya JPG, PNG, atau WEBP.',
      messageEn: 'Only JPG, PNG, or WEBP images are allowed.',
    };
  }
  if (size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      code: 'TOO_LARGE',
      messageId: 'Ukuran tiap gambar maksimal 2 MB.',
      messageEn: 'Each image must be at most 2 MB.',
    };
  }
  return { ok: true };
}

/** Magic-byte sniff to verify uploaded bytes truly are JPEG/PNG/WEBP. */
export function sniffImageMime(buf: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length < 12) return null;
  const b = buf;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

export function isValidReferralCode(v: string): boolean {
  return /^[A-Z0-9]{4,16}$/.test(v);
}

export function localizedIssue(issue: ValidationIssue, lang: Lang): string {
  return lang === 'en' ? issue.messageEn : issue.messageId;
}
