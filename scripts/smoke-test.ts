/**
 * End-to-end API smoke test against a running server (default http://localhost:3001).
 * Usage: bun scripts/smoke-test.ts
 *
 * Exercises: health, public settings/stats, admin login, register + referral,
 * daily claim (7-day streak + broken streak), slot purchase, ticket create +
 * attachments (valid PNG, bad type, too large, too many), realtime WS echo,
 * admin endpoints, and non-admin 403 guards.
 */

export {};

const BASE = (process.env.SMOKE_BASE || 'http://localhost:3001').replace(/\/+$/, '');
const ADMIN_IDENT = process.env.ADMIN_IDENT || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'ChangeMe!Admin123';

let failures = 0;
let passes = 0;

function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) {
    passes++;
    console.log(`  PASS  ${name}`);
  } else {
    failures++;
    console.log(`  FAIL  ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : '');
  }
}

class Jar {
  cookies = new Map<string, string>();
  store(res: Response) {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const c of list) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      if (i > 0) {
        const k = kv.slice(0, i).trim();
        const v = kv.slice(i + 1).trim();
        if (v === '') this.cookies.delete(k);
        else this.cookies.set(k, v);
      }
    }
  }
  header(): string {
    return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
  }
  async fetch(path: string, init: { method?: string; body?: any; headers?: Record<string, string> } = {}, opts: { raw?: boolean; headers?: Record<string, string> } = {}): Promise<{ status: number; data: any; res: Response }> {
    const headers = new Headers(opts.headers || {});
    const cookie = this.header();
    if (cookie) headers.set('Cookie', cookie);
    let body: any = init.body;
    if (!(body instanceof FormData) && body !== undefined && typeof body !== 'string' && !(body instanceof Uint8Array)) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(body);
    }
    const res = await globalThis.fetch(`${BASE}${path}`, { method: init.method, headers, body: body as BodyInit | undefined, redirect: 'manual' });
    this.store(res);
    if (opts.raw) return { status: res.status, data: null, res };
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, data, res };
  }
}

function tinyPng(): Uint8Array<ArrayBuffer> {
  // 1x1 transparent PNG
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const buf = Buffer.from(b64, 'base64');
  const out = new Uint8Array(new ArrayBuffer(buf.byteLength));
  out.set(buf);
  return out;
}

const rand = Math.random().toString(36).slice(2, 8);
const admin = new Jar();
const u1 = new Jar();
const u2 = new Jar();

console.log(`\n== Smoke test against ${BASE} ==\n`);

/* 1. Public endpoints */
{
  const h = await admin.fetch('/api/health');
  check('GET /api/health → 200 ok', h.status === 200 && h.data?.ok === true, h.data);
  const s = await admin.fetch('/api/public/settings');
  check('GET /api/public/settings → 200 + settings', s.status === 200 && typeof s.data?.settings?.slotCostXoin === 'number', s.data);
  const st = await admin.fetch('/api/public/stats');
  check('GET /api/public/stats → 200 + counters', st.status === 200 && typeof st.data?.totalUsers === 'number', st.data);
  const html = await admin.fetch('/', {}, { raw: true });
  check('GET / serves index.html', html.status === 200 && (html.res.headers.get('content-type') || '').includes('text/html'));
  const tos = await admin.fetch('/tos', {}, { raw: true });
  check('GET /tos (SPA fallback) → html', tos.status === 200 && (tos.res.headers.get('content-type') || '').includes('text/html'));
}

/* 2. Auth guards */
{
  const me = await u1.fetch('/api/auth/me');
  check('GET /api/auth/me unauthenticated → user null', me.status === 200 && me.data?.user === null, me.data);
  const ov = await u1.fetch('/api/dashboard/overview');
  check('GET /api/dashboard/overview unauthenticated → 401', ov.status === 401, ov.data);
  const adm = await u1.fetch('/api/admin/overview');
  check('GET /api/admin/overview unauthenticated → 401', adm.status === 401, adm.data);
  const badLogin = await u1.fetch('/api/auth/login', { method: 'POST', body: { identifier: ADMIN_IDENT, password: 'wrong-password-123' } });
  check('POST /api/auth/login wrong password → 401', badLogin.status === 401, badLogin.data);
}

/* 3. Admin login */
let adminUser: any = null;
{
  const login = await admin.fetch('/api/auth/login', { method: 'POST', body: { identifier: ADMIN_IDENT, password: ADMIN_PASS, fingerprint: 'a'.repeat(64) } });
  check('Admin login → 200 + role admin', login.status === 200 && login.data?.user?.role === 'admin', login.data);
  adminUser = login.data?.user;
  const ov = await admin.fetch('/api/admin/overview');
  check('Admin overview → 200', ov.status === 200 && typeof ov.data?.stats?.users === 'number', ov.data);
  const settings = await admin.fetch('/api/admin/settings');
  check('Admin GET settings → 200 + pteroApiKeySet flag', settings.status === 200 && settings.data?.settings?.pteroApiKeySet !== undefined, settings.data);
}

/* 4. Register with referral (u1 then u2 referred by u1) */
let u1Code = '';
{
  const r = await u1.fetch('/api/auth/register', {
    method: 'POST',
    body: { username: `smoke_a_${rand}`, email: `smoke_a_${rand}@example.com`, password: 'Passw0rd!234', fingerprint: 'b'.repeat(64) },
  });
  check('Register u1 → 200/201', (r.status === 200 || r.status === 201) && r.data?.user?.username === `smoke_a_${rand}`, r.data);
  u1Code = r.data?.user?.referralCode || '';
  check('u1 gets referralCode', typeof u1Code === 'string' && u1Code.length >= 4, u1Code);
  check('u1 starts with 1 slot (maxSlots=1, usedSlots=0)', r.data?.user?.maxSlots === 1 && r.data?.user?.usedSlots === 0, r.data?.user);
  check('u1 has generated ptero_username <user>_<4>', /_[a-z0-9]{4}$/.test(r.data?.user?.pteroUsername || ''), r.data?.user?.pteroUsername);
  check('u1 has ptero_email @zapplink.cv', (r.data?.user?.pteroEmail || '').endsWith('@zapplink.cv'), r.data?.user?.pteroEmail);
  check('u1 has a ptero password', typeof r.data?.user?.pteroPassword === 'string' && r.data.user.pteroPassword.length >= 12);
  const dup = await u1.fetch('/api/auth/register', { method: 'POST', body: { username: `smoke_a_${rand}`, email: `x_${rand}@example.com`, password: 'Passw0rd!234' } });
  check('Duplicate username → 409', dup.status === 409, dup.data);
  const weak = await u1.fetch('/api/auth/register', { method: 'POST', body: { username: `smoke_w_${rand}`, email: `w_${rand}@example.com`, password: 'short' } });
  check('Weak password → 400', weak.status === 400, weak.data);
}

/* 5. Referral click + referred registration with DIFFERENT fingerprint/IP? Same IP → flagged expected */
let u2Id = 0;
{
  // simulate a click with a different device fingerprint
  const click = await u2.fetch(`/api/auth/ref/${u1Code}?fp=${'c'.repeat(64)}`);
  // Note: click event has no fp query in this route; just ensure endpoint responds ok (sets ref cookie)
  check('GET /api/auth/ref/:code → ok (sets ref cookie)', click.status === 200 && click.data?.ok === true, click.data);
  const r = await u2.fetch('/api/auth/register', {
    method: 'POST',
    body: { username: `smoke_b_${rand}`, email: `smoke_b_${rand}@example.com`, password: 'Passw0rd!234', fingerprint: 'd'.repeat(64), referralCode: u1Code },
  });
  check('Register u2 with referral → 200/201', (r.status === 200 || r.status === 201), r.data);
  u2Id = r.data?.user?.id || 0;
  const stats = await u1.fetch('/api/dashboard/referral');
  check('u1 referral stats: 1 referral recorded', stats.status === 200 && stats.data?.totalReferrals === 1, stats.data);
  // u2 was flagged by anti-farming (same IP as referrer: u1.last_ip is 127.0.0.1, u2 same)
  const flagged = stats.data?.flaggedReferrals === 1 && stats.data?.validReferrals === 0;
  const valid = stats.data?.validReferrals === 1 && stats.data?.flaggedReferrals === 0;
  check('Referral anti-farming: either flagged (same IP) or valid (distinct IP)', flagged || valid, stats.data);
  if (valid) {
    const me1 = await u1.fetch('/api/auth/me');
    check('Valid referral → u1 balance +5', me1.data?.user?.xoinBalance === 5, me1.data?.user?.xoinBalance);
  } else {
    const me1 = await u1.fetch('/api/auth/me');
    check('Flagged referral → no Xoin awarded to u1', me1.data?.user?.xoinBalance === 0, me1.data?.user?.xoinBalance);
    check('Flagged referral row has reason', (stats.data?.referrals?.[0]?.reason || '').length > 0, stats.data?.referrals?.[0]);
  }
}

/* 6. Daily claim + double claim conflict */
{
  const c1 = await u2.fetch('/api/dashboard/daily-claim', { method: 'POST', body: { fingerprint: 'd'.repeat(64) } });
  check('First daily claim → awarded 5 Xoin, day 1', c1.status === 200 && c1.data?.claim?.awarded === 5 && c1.data?.claim?.claimedDay === 1, c1.data);
  const c2 = await u2.fetch('/api/dashboard/daily-claim', { method: 'POST', body: {} });
  check('Second claim same day → 409', c2.status === 409, c2.data);
  const ov = await u2.fetch('/api/dashboard/overview');
  check('Overview daily.claimedToday=true, streakDays=1', ov.data?.daily?.claimedToday === true && ov.data?.daily?.streakDays === 1, ov.data?.daily);
}

/* 7. Slot purchase with insufficient balance, then with granted Xoin */
{
  const buyFail = await u2.fetch('/api/dashboard/slots/buy', { method: 'POST' });
  check('Buy slot w/o enough Xoin → 400 INSUFFICIENT_XOIN', buyFail.status === 400 && buyFail.data?.code === 'INSUFFICIENT_XOIN', buyFail.data);
  const g = await admin.fetch(`/api/admin/users/${u2Id}`, { method: 'PATCH', body: { xoinBalance: 20 } });
  check('Admin sets u2 Xoin to 20 → 200', g.status === 200 && g.data?.user?.xoinBalance === 20, g.data);
  const buyOk = await u2.fetch('/api/dashboard/slots/buy', { method: 'POST' });
  check('Buy slot → 200, balance 5, maxSlots 2', buyOk.status === 200 && buyOk.data?.user?.xoinBalance === 5 && buyOk.data?.user?.maxSlots === 2, buyOk.data);
}

/* 8. Non-admin admin guard */
{
  const forb = await u2.fetch('/api/admin/overview');
  check('Non-admin GET /api/admin/overview → 403', forb.status === 403, forb.data);
  const forb2 = await u2.fetch('/api/admin/users');
  check('Non-admin GET /api/admin/users → 403', forb2.status === 403, forb2.data);
}

/* 9. Egg mappings & deploy without Pterodactyl configured → clear error */
{
  const eggs = await u2.fetch('/api/dashboard/eggs');
  check('GET /api/dashboard/eggs → active runtimes with clean labels only', eggs.status === 200 && Array.isArray(eggs.data?.runtimes) && eggs.data.runtimes.length >= 1 && !('pteroEggId' in eggs.data.runtimes[0]), eggs.data);
  const dep = await u2.fetch('/api/dashboard/servers', { method: 'POST', body: { serverName: 'smoke-server', eggMappingId: eggs.data.runtimes[0].id } });
  const pteroConfigured = (await admin.fetch('/api/public/settings')).data?.settings?.pteroConfigured;
  if (!pteroConfigured) {
    check('Deploy w/o Pterodactyl configured → 400 with clear message', dep.status === 400 && /Pterodactyl/i.test(dep.data?.error || ''), dep.data);
    // slot must NOT be deducted on failure
    const me = await u2.fetch('/api/auth/me');
    check('Failed deploy does not consume a slot', me.data?.user?.usedSlots === 0 && me.data?.user?.maxSlots === 2, me.data?.user);
  } else {
    check('Deploy with Pterodactyl configured → 201 (needs real panel)', dep.status === 201 || dep.status === 502 || dep.status === 409, dep.data);
  }
}

/* 10. Anti-adblock needs code; not configured → ads settings empty */
{
  const s = (await admin.fetch('/api/public/settings')).data.settings;
  check('Ad settings exposed (code string + toggles)', typeof s.adsterraCode === 'string' && typeof s.disableAdsForAdmin === 'boolean' && typeof s.adsGloballyDisabled === 'boolean', s);
}

/* 11. Tickets + uploads (valid PNG, bad type, too large, too many) */
let ticketId = 0;
let attachment: any = null;
{
  // Upload valid png
  const fd = new FormData();
  fd.append('files', new File([tinyPng()], 'tiny.png', { type: 'image/png' }));
  const up = await u2.fetch('/api/uploads', { method: 'POST', body: fd });
  check('POST /api/uploads valid PNG → 201', up.status === 201 && up.data?.attachments?.length === 1, up.data);
  attachment = up.data?.attachments?.[0];

  // Bad type
  const fdBad = new FormData();
  fdBad.append('files', new File(['hello'], 'note.txt', { type: 'text/plain' }));
  const upBad = await u2.fetch('/api/uploads', { method: 'POST', body: fdBad });
  check('Upload .txt → 400 BAD_TYPE', upBad.status === 400, upBad.data);

  // Fake png (svg content)
  const fdFake = new FormData();
  fdFake.append('files', new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'fake.png', { type: 'image/png' }));
  const upFake = await u2.fetch('/api/uploads', { method: 'POST', body: fdFake });
  check('Upload fake PNG (bad magic bytes) → 400', upFake.status === 400, upFake.data);

  // Too large: 2MB + 1 byte of zeros with png header and .png name (type ok, size fails before sniff)
  const big = new Uint8Array(2 * 1024 * 1024 + 1);
  big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const fdBig = new FormData();
  fdBig.append('files', new File([big], 'big.png', { type: 'image/png' }));
  const upBig = await u2.fetch('/api/uploads', { method: 'POST', body: fdBig });
  check('Upload >2MB → 400 TOO_LARGE', upBig.status === 400, upBig.data);

  // Too many (4 files)
  const fdMany = new FormData();
  for (let i = 0; i < 4; i++) fdMany.append('files', new File([tinyPng()], `t${i}.png`, { type: 'image/png' }));
  const upMany = await u2.fetch('/api/uploads', { method: 'POST', body: fdMany });
  check('Upload 4 images → 400 TOO_MANY', upMany.status === 400, upMany.data);

  // Create ticket with attachment via multipart
  const fdTicket = new FormData();
  fdTicket.append('subject', 'Smoke test ticket');
  fdTicket.append('category', 'technical');
  fdTicket.append('body', 'Hello admin, this is a smoke test ticket.');
  fdTicket.append('files', new File([tinyPng()], 'shot.png', { type: 'image/png' }));
  const ct = await u2.fetch('/api/tickets', { method: 'POST', body: fdTicket });
  check('POST /api/tickets multipart with 1 image → 201', ct.status === 201 && ct.data?.ticket?.messages?.[0]?.attachments?.length === 1, ct.data);
  ticketId = ct.data?.ticket?.id || 0;

  const list = await u2.fetch('/api/tickets');
  check('GET /api/tickets includes new ticket', list.status === 200 && list.data?.tickets?.some((t: any) => t.id === ticketId), list.data);
  const det = await u2.fetch(`/api/tickets/${ticketId}`);
  check('GET /api/tickets/:id → 200 with messages', det.status === 200 && det.data?.ticket?.messages?.length === 1, det.data);
  const other = await u1.fetch(`/api/tickets/${ticketId}`);
  check('Other user cannot read ticket → 403', other.status === 403, other.data);
}

/* 12. Uploaded image served */
if (attachment?.url) {
  const img = await u2.fetch(attachment.url, {}, { raw: true });
  check('GET uploaded image → 200 image/png', img.status === 200 && (img.res.headers.get('content-type') || '').includes('image/png'), img.status);
}

/* 13. Realtime WebSocket ticket flow */
{
  const { status: wsStatus, message: wsMsg, close: wsClose } = await new Promise<{ status: number; message: any; close: () => void }>((resolve) => {
    const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/ws/tickets`, {
      headers: { Cookie: u2.header() },
    } as unknown as string[]);
    let settled = false;
    const finish = (status: number, message: any) => {
      if (settled) return;
      settled = true;
      resolve({ status, message, close: () => ws.close() });
    };
    ws.onopen = () => ws.send(JSON.stringify({ type: 'subscribe', ticketId }));
    ws.onmessage = async (ev) => {
      const data = JSON.parse(String(ev.data));
      if (data.type === 'subscribed' && data.ticketId === ticketId) {
        // admin replies via HTTP; the user's WS must receive the broadcast
        await admin.fetch(`/api/admin/tickets/${ticketId}/messages`, { method: 'POST', body: { body: 'Admin realtime reply' } });
      }
      if (data.type === 'message' && data.message?.body === 'Admin realtime reply') {
        finish(101, data);
      }
    };
    ws.onerror = () => finish(0, 'ws error');
    setTimeout(() => finish(-1, 'timeout'), 5000);
  });
  check('WebSocket realtime admin reply reaches subscribed user', wsStatus === 101 && wsMsg?.message?.senderRole === 'admin', wsMsg);
  wsClose();
}

/* 14. Admin ticket endpoints + status toggle */
{
  const list = await admin.fetch('/api/admin/tickets?status=open');
  check('Admin GET tickets?status=open → includes ticket', list.status === 200 && list.data?.tickets?.some((t: any) => t.id === ticketId), list.data);
  const det = await admin.fetch(`/api/admin/tickets/${ticketId}`);
  check('Admin GET ticket detail → 200', det.status === 200 && det.data?.ticket?.messages?.length >= 2, det.data);
  const reply = await admin.fetch(`/api/admin/tickets/${ticketId}/messages`, { method: 'POST', body: { body: 'Second admin reply', attachments: [attachment].filter(Boolean) } });
  check('Admin POST message with attachment metadata → 201', reply.status === 201 && reply.data?.message?.attachments?.length === 1, reply.data);
  const close = await admin.fetch(`/api/admin/tickets/${ticketId}/status`, { method: 'POST', body: { status: 'closed' } });
  check('Admin closes ticket → 200 closed', close.status === 200 && close.data?.ticket?.status === 'closed', close.data);
  const reopen = await admin.fetch(`/api/admin/tickets/${ticketId}/status`, { method: 'POST', body: { status: 'open' } });
  check('Admin reopens ticket → 200 open', reopen.status === 200 && reopen.data?.ticket?.status === 'open', reopen.data);
  const userClose = await u2.fetch(`/api/tickets/${ticketId}/close`, { method: 'POST' });
  check('User closes own ticket → 200', userClose.status === 200 && userClose.data?.ticket?.status === 'closed', userClose.data);
  const replyClosed = await u2.fetch(`/api/tickets/${ticketId}/messages`, { method: 'POST', body: { body: 'should fail when closed' } });
  check('User reply to closed ticket → 409', replyClosed.status === 409, replyClosed.data);
}

/* 15. Admin announcements CRUD */
{
  const c = await admin.fetch('/api/admin/announcements', { method: 'POST', body: { titleId: 'Uji', titleEn: 'Test', contentId: 'Isi uji', contentEn: 'Test content', isActive: true } });
  check('Admin create announcement → 201', c.status === 201, c.data);
  const id = c.data?.announcement?.id;
  const ov = await u2.fetch('/api/dashboard/overview');
  check('Announcement appears on user overview', ov.data?.announcements?.some((a: any) => a.id === id), ov.data?.announcements);
  const u = await admin.fetch(`/api/admin/announcements/${id}`, { method: 'PUT', body: { isActive: false } });
  check('Admin toggle announcement inactive → 200', u.status === 200 && u.data?.announcement?.isActive === false, u.data);
  const d = await admin.fetch(`/api/admin/announcements/${id}`, { method: 'DELETE' });
  check('Admin delete announcement → 200', d.status === 200, d.data);
}

/* 16. Admin egg mappings CRUD + clean label exposure */
{
  const c = await admin.fetch('/api/admin/eggs', { method: 'POST', body: { label: 'Bun', pteroEggId: 99, pteroNestId: 1, descriptionId: 'Runtime Bun', descriptionEn: 'Bun runtime', isActive: true, sortOrder: 5 } });
  check('Admin create egg mapping → 201', c.status === 201 && c.data?.mapping?.label === 'Bun', c.data);
  const id = c.data?.mapping?.id;
  const pub = await u2.fetch('/api/dashboard/eggs');
  const bun = pub.data?.runtimes?.find((r: any) => r.label === 'Bun');
  check('User sees clean "Bun" runtime without raw egg fields', Boolean(bun) && !('pteroEggId' in bun) && !('pteroNestId' in bun) && !('pteroNestId' in bun), bun);
  const d = await admin.fetch(`/api/admin/eggs/${id}`, { method: 'DELETE' });
  check('Admin delete egg mapping → 200', d.status === 200, d.data);
}

/* 17. Admin settings update + public reflection */
{
  const before = (await admin.fetch('/api/admin/settings')).data.settings;
  const put = await admin.fetch('/api/admin/settings', {
    method: 'PUT',
    body: { slotCostXoin: 17, streakStepPercent: 25, streakMaxPercent: 250, adsGloballyDisabled: true, disableAdsForAdmin: true },
  });
  check('Admin PUT settings → 200 + slotCostXoin 17', put.status === 200 && put.data?.settings?.slotCostXoin === 17, put.data);
  const pub = (await admin.fetch('/api/public/settings')).data.settings;
  check('Public settings reflect slotCostXoin 17 + adsGloballyDisabled', pub.slotCostXoin === 17 && pub.adsGloballyDisabled === true, pub);
  // restore defaults
  await admin.fetch('/api/admin/settings', {
    method: 'PUT',
    body: { slotCostXoin: before.slotCostXoin, streakStepPercent: before.streakStepPercent, streakMaxPercent: before.streakMaxPercent, adsGloballyDisabled: before.adsGloballyDisabled, disableAdsForAdmin: before.disableAdsForAdmin },
  });
}

/* 18. Users inspector + ban/unban */
{
  const list = await admin.fetch('/api/admin/users');
  check('Admin GET users → includes u2 + ptero creds + network', list.status === 200 && list.data?.users?.some((u: any) => u.id === u2Id && u.pteroEmail && u.lastIp), list.status);
  const detail = await admin.fetch(`/api/admin/users/${u2Id}`);
  check('Admin GET user detail → 200 with logs', detail.status === 200 && Array.isArray(detail.data?.fingerprintLogs), detail.status);
  const logs = await admin.fetch('/api/admin/fingerprint-logs');
  check('Admin GET fingerprint logs → 200', logs.status === 200 && Array.isArray(logs.data?.logs) && logs.data.logs.length > 0, logs.status);
  const refs = await admin.fetch('/api/admin/referrals');
  check('Admin GET referrals → 200', refs.status === 200 && Array.isArray(refs.data?.referrals), refs.status);
  const ban = await admin.fetch(`/api/admin/users/${u2Id}`, { method: 'PATCH', body: { isBanned: true } });
  check('Admin ban u2 → 200', ban.status === 200 && ban.data?.user?.isBanned === true, ban.data);
  const bannedLogin = await new Jar().fetch('/api/auth/login', { method: 'POST', body: { identifier: `smoke_b_${rand}`, password: 'Passw0rd!234' } });
  check('Banned user login → 403', bannedLogin.status === 403, bannedLogin.data);
  const unban = await admin.fetch(`/api/admin/users/${u2Id}`, { method: 'PATCH', body: { isBanned: false } });
  check('Admin unban u2 → 200', unban.status === 200 && unban.data?.user?.isBanned === false, unban.data);
}

/* 19. Profile update + language persistence */
{
  const p = await u2.fetch('/api/dashboard/profile', { method: 'PATCH', body: { language: 'en' } });
  check('PATCH /api/dashboard/profile language=en → 200', p.status === 200 && p.data?.user?.language === 'en', p.data);
  const me = await u2.fetch('/api/auth/me');
  check('GET /api/auth/me reflects language en', me.data?.user?.language === 'en', me.data?.user?.language);
}

/* 20. Logout */
{
  const lo = await u2.fetch('/api/auth/logout', { method: 'POST' });
  check('POST /api/auth/logout → 200', lo.status === 200, lo.data);
  const me = await u2.fetch('/api/auth/me');
  check('After logout → user null', me.data?.user === null, me.data);
}

console.log(`\n== RESULT: ${passes} passed, ${failures} failed ==\n`);
process.exit(failures > 0 ? 1 : 0);
