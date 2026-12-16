import { getDb, withTransaction } from '../db';
import { Errors } from '../http';
import { mapTicket, mapTicketMessage, type UserRow } from '../auth';
import type { Ticket, TicketAttachment, TicketDetail, TicketMessage } from '@shared/types';
import { sanitizeText } from '../http';

const MAX_REALTIME_BODY = 4000;

export function listTicketsForUser(userId: number): Ticket[] {
  const rows = getDb()
    .query<Record<string, unknown>, [number]>(
      `SELECT t.*, u.username,
              (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id) AS message_count,
              (SELECT body FROM ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_message_preview
       FROM tickets t JOIN users u ON u.id = t.user_id
       WHERE t.user_id = ?
       ORDER BY t.updated_at DESC, t.id DESC`,
    )
    .all(userId);
  return rows.map(mapTicket);
}

export function listAllTickets(filter: { status?: 'open' | 'closed' } = {}): Ticket[] {
  const where = filter.status ? 'WHERE t.status = ?' : '';
  const sql = `SELECT t.*, u.username,
                      (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id) AS message_count,
                      (SELECT body FROM ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_message_preview
               FROM tickets t JOIN users u ON u.id = t.user_id
               ${where}
               ORDER BY t.updated_at DESC, t.id DESC`;
  const rows = filter.status
    ? getDb().query<Record<string, unknown>, [string]>(sql).all(filter.status)
    : getDb().query<Record<string, unknown>, []>(sql).all();
  return rows.map(mapTicket);
}

export function getTicketDetail(ticketId: number, viewer: UserRow): TicketDetail {
  const db = getDb();
  const t = db
    .query<Record<string, unknown>, [number]>(
      `SELECT t.*, u.username FROM tickets t JOIN users u ON u.id = t.user_id WHERE t.id = ?`,
    )
    .get(ticketId);
  if (!t) throw Errors.notFound('Tiket tidak ditemukan.', 'Ticket not found.');
  if (viewer.role !== 'admin' && (t.user_id as number) !== viewer.id) {
    throw Errors.forbidden('Kamu tidak punya akses ke tiket ini.', 'You do not have access to this ticket.');
  }
  const msgs = db
    .query<Record<string, unknown>, [number]>(
      `SELECT m.*, COALESCE(u.username, CASE m.sender_role WHEN 'admin' THEN 'Admin' WHEN 'system' THEN 'System' ELSE 'User' END) AS sender_username
       FROM ticket_messages m LEFT JOIN users u ON u.id = m.sender_user_id
       WHERE m.ticket_id = ? ORDER BY m.id ASC`,
    )
    .all(ticketId)
    .map(mapTicketMessage);
  return { ...mapTicket(t), messages: msgs };
}

export interface CreateTicketInput {
  subject: string;
  category: Ticket['category'];
  body: string;
  attachments: TicketAttachment[];
}

export function createTicket(user: UserRow, input: CreateTicketInput): TicketDetail {
  const db = getDb();
  const id = withTransaction(() => {
    const res = db
      .query('INSERT INTO tickets (user_id, subject, category, status) VALUES (?, ?, ?, ?)')
      .run(user.id, input.subject, input.category || 'technical', 'open');
    const ticketId = Number(res.lastInsertRowid);
    db.query(
      `INSERT INTO ticket_messages (ticket_id, sender_user_id, sender_role, body, attachments_json) VALUES (?, ?, 'user', ?, ?)`,
    ).run(ticketId, user.id, input.body, JSON.stringify(input.attachments));
    return ticketId;
  });
  return getTicketDetail(id, user);
}

export function appendMessage(
  ticket: TicketDetail,
  sender: UserRow,
  body: string,
  attachments: TicketAttachment[],
): TicketMessage {
  const db = getDb();
  const cleanBody = sanitizeText(body, MAX_REALTIME_BODY);
  if (cleanBody.length < 1) throw Errors.badRequest('Pesan tidak boleh kosong.', 'Message cannot be empty.');
  if (cleanBody.length > MAX_REALTIME_BODY) throw Errors.badRequest('Pesan terlalu panjang.', 'Message too long.');
  if (ticket.status === 'closed' && sender.role !== 'admin') {
    throw Errors.conflict('Tiket sudah ditutup. Buat tiket baru atau minta admin membukanya.', 'Ticket is closed. Create a new ticket or ask an admin to reopen it.');
  }
  const nowSql = "datetime('now')";
  const msgId = withTransaction(() => {
    const res = db
      .query(
        `INSERT INTO ticket_messages (ticket_id, sender_user_id, sender_role, body, attachments_json) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(ticket.id, sender.id, sender.role === 'admin' ? 'admin' : 'user', cleanBody, JSON.stringify(attachments));
    db.query(`UPDATE tickets SET updated_at = ${nowSql}, status = CASE WHEN status = 'closed' AND ? = 'admin' THEN 'open' ELSE status END WHERE id = ?`).run(
      sender.role,
      ticket.id,
    );
    return Number(res.lastInsertRowid);
  });
  const row = db
    .query<Record<string, unknown>, [number]>(
      `SELECT m.*, u.username AS sender_username FROM ticket_messages m LEFT JOIN users u ON u.id = m.sender_user_id WHERE m.id = ?`,
    )
    .get(msgId);
  if (!row) throw Errors.server('Gagal menyimpan pesan.', 'Failed to save message.');
  return mapTicketMessage(row);
}

export function setTicketStatus(ticketId: number, status: 'open' | 'closed', actor: UserRow): Ticket {
  const db = getDb();
  const t = db.query<Record<string, unknown>, [number]>('SELECT t.*, u.username FROM tickets t JOIN users u ON u.id = t.user_id WHERE t.id = ?').get(ticketId);
  if (!t) throw Errors.notFound('Tiket tidak ditemukan.', 'Ticket not found.');
  if (actor.role !== 'admin' && (t.user_id as number) !== actor.id) throw Errors.forbidden();
  db.query("UPDATE tickets SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, ticketId);
  const updated = db.query<Record<string, unknown>, [number]>('SELECT t.*, u.username FROM tickets t JOIN users u ON u.id = t.user_id WHERE t.id = ?').get(ticketId)!;
  return mapTicket(updated);
}

export function getTicketMeta(ticketId: number): { id: number; user_id: number; status: 'open' | 'closed'; subject: string; username: string } | null {
  return (
    getDb()
      .query<{ id: number; user_id: number; status: 'open' | 'closed'; subject: string; username: string }, [number]>(
        'SELECT t.id, t.user_id, t.status, t.subject, u.username FROM tickets t JOIN users u ON u.id = t.user_id WHERE t.id = ?',
      )
      .get(ticketId) ?? null
  );
}
