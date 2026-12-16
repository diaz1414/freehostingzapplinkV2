import { Errors, json, readJson, sanitizeText } from '../http';
import { readPublicSettings } from '../settings';
import { type UserRow } from '../auth';
import {
  appendMessage,
  createTicket,
  getTicketDetail,
  listAllTickets,
  listTicketsForUser,
  setTicketStatus,
  getTicketMeta,
} from '../services/tickets';
import { parseAndStoreUploads, validateAttachmentUrls, cleanupFiles } from '../services/uploads';
import { broadcastTicketMessage, broadcastTicketUpdate } from '../ws';
import { isTicketCategory, validateSubject, validateTicketBody } from '@shared/validation';
import type { TicketAttachment, TicketCategory } from '@shared/types';
import { MAX_ATTACHMENTS } from '@shared/constants';
import { createLogger } from '../logger';

const log = createLogger('ticket-routes');

/** POST /api/uploads — validate & store up to 3 images (JPG/PNG/WEBP, max 2MB each). */
export async function handleUpload(req: Request): Promise<Response> {
  const store = await parseAndStoreUploads(req, 'ticket');
  return json({ attachments: store.attachments }, { status: 201 });
}

function parseCategory(v: unknown): TicketCategory {
  return typeof v === 'string' && isTicketCategory(v) ? v : 'technical';
}

/** GET /api/tickets */
export function handleListTickets(user: UserRow): Response {
  return json({ tickets: listTicketsForUser(user.id) });
}

/** POST /api/tickets (multipart/form-data) */
export async function handleCreateTicket(req: Request, user: UserRow): Promise<Response> {
  const contentType = req.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    throw Errors.badRequest('Gunakan multipart/form-data untuk membuat tiket.', 'Use multipart/form-data to create a ticket.');
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw Errors.badRequest('Body multipart tidak valid.', 'Invalid multipart body.');
  }
  const subject = sanitizeText(String(form.get('subject') || ''), 140);
  const category = parseCategory(form.get('category'));
  const body = sanitizeText(String(form.get('body') || ''), 4000);

  const subjIssue = validateSubject(subject);
  if (subjIssue) throw Errors.badRequest(subjIssue.messageId, subjIssue.messageEn, { field: 'subject' });
  const bodyIssue = validateTicketBody(body);
  if (bodyIssue) throw Errors.badRequest(bodyIssue.messageId, bodyIssue.messageEn, { field: 'body' });

  // Parse uploads separately from the form to keep validation centralized.
  // We re-wrap the files in a fresh FormData so parseAndStoreUploads handles limits.
  const files = form.getAll('files').filter((f): f is File => typeof f !== 'string');
  let attachments: TicketAttachment[] = [];
  let written: string[] = [];
  if (files.length > 0) {
    if (files.length > MAX_ATTACHMENTS) {
      throw Errors.badRequest(`Maksimal ${MAX_ATTACHMENTS} gambar per tiket/pesan.`, `Maximum ${MAX_ATTACHMENTS} images per ticket/message.`, { code: 'TOO_MANY' });
    }
    const fd = new FormData();
    for (const f of files) fd.append('files', f, f.name);
    const fakeReq = new Request('http://local/upload', { method: 'POST', body: fd });
    const store = await parseAndStoreUploads(fakeReq, 'ticket');
    attachments = store.attachments;
    written = store.writtenPaths;
  }

  try {
    const ticket = createTicket(user, { subject, category, body, attachments });
    log.info(`Tiket #${ticket.id} dibuat oleh user #${user.id} (${attachments.length} lampiran)`);
    broadcastTicketUpdate({ ticketId: ticket.id, ownerUserId: user.id, ticket: { ...ticket, messages: undefined } });
    return json({ ticket }, { status: 201 });
  } catch (err) {
    cleanupFiles(written);
    throw err;
  }
}

/** GET /api/tickets/:id */
export function handleGetTicket(user: UserRow, ticketId: number): Response {
  return json({ ticket: getTicketDetail(ticketId, user) });
}

/**
 * POST /api/tickets/:id/messages — accepts JSON `{ body, attachments?: TicketAttachment[] }`.
 * Attachments must have been uploaded via POST /api/uploads first.
 */
export async function handlePostMessage(req: Request, user: UserRow, ticketId: number): Promise<Response> {
  const ticket = getTicketDetail(ticketId, user);
  const payload = await readJson<{ body?: string; attachments?: unknown }>(req, 64 * 1024);
  const body = sanitizeText(payload.body || '', 4000);
  const bodyIssue = validateTicketBody(body);
  if (bodyIssue) throw Errors.badRequest(bodyIssue.messageId, bodyIssue.messageEn, { field: 'body' });
  const attachments = validateAttachmentUrls(payload.attachments);
  const message = appendMessage(ticket, user, body, attachments);
  const updated = getTicketDetail(ticketId, user);
  broadcastTicketMessage(null, {
    ticketId,
    ownerUserId: ticket.userId,
    message,
    ticket: { ...updated, messages: undefined },
  });
  return json({ message, ticket: updated }, { status: 201 });
}

/** POST /api/tickets/:id/close — owner or admin can close. */
export function handleCloseTicket(user: UserRow, ticketId: number): Response {
  const ticket = setTicketStatus(ticketId, 'closed', user);
  const meta = getTicketMeta(ticketId);
  if (meta) broadcastTicketUpdate({ ticketId, ownerUserId: meta.user_id, ticket });
  return json({ ticket });
}

/* ───────────── Admin endpoints ───────────── */

export function handleAdminListTickets(statusParam: string | null): Response {
  const status = statusParam === 'open' || statusParam === 'closed' ? statusParam : undefined;
  return json({ tickets: listAllTickets({ status }) });
}

export function handleAdminGetTicket(admin: UserRow, ticketId: number): Response {
  return json({ ticket: getTicketDetail(ticketId, admin) });
}

export async function handleAdminPostMessage(req: Request, admin: UserRow, ticketId: number): Promise<Response> {
  const ticket = getTicketDetail(ticketId, admin);
  const payload = await readJson<{ body?: string; attachments?: unknown }>(req, 64 * 1024);
  const body = sanitizeText(payload.body || '', 4000);
  const bodyIssue = validateTicketBody(body);
  if (bodyIssue) throw Errors.badRequest(bodyIssue.messageId, bodyIssue.messageEn, { field: 'body' });
  const attachments = validateAttachmentUrls(payload.attachments);
  const message = appendMessage(ticket, admin, body, attachments);
  const updated = getTicketDetail(ticketId, admin);
  broadcastTicketMessage(null, {
    ticketId,
    ownerUserId: ticket.userId,
    message,
    ticket: { ...updated, messages: undefined },
  });
  return json({ message, ticket: updated }, { status: 201 });
}

export async function handleAdminSetTicketStatus(req: Request, admin: UserRow, ticketId: number): Promise<Response> {
  const payload = await readJson<{ status?: string }>(req);
  if (payload.status !== 'open' && payload.status !== 'closed') {
    throw Errors.badRequest('Status tiket tidak valid.', 'Invalid ticket status.');
  }
  const ticket = setTicketStatus(ticketId, payload.status, admin);
  const meta = getTicketMeta(ticketId);
  if (meta) broadcastTicketUpdate({ ticketId, ownerUserId: meta.user_id, ticket });
  return json({ ticket });
}

export { readPublicSettings };
