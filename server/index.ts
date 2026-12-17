import path from 'node:path';
import { existsSync, statSync } from 'node:fs';
import { env } from './config';
import { bootstrapDatabase, getDb } from './db';
import { createLogger } from './logger';
import {
  errorResponse,
  Errors,
  json,
  getClientIp,
  intParam,
} from './http';
import { readPublicSettings } from './settings';
import {
  parseCookies,
  makeSessionToken,
  sessionCookie,
  clientFingerprintHashSafe,
} from './security';
import {
  requireUser,
  requireAdmin,
  sessionUserFromRequest,
  findUserByReferralCode,
  toSessionUser,
} from './auth';
import {
  handleRegister,
  handleLogin,
  handleLogout,
  handleReferralClick,
  handleDiscordStart,
  handleDiscordCallback,
  handleDiscordDisconnect,
  handleMe,
  handleUpdateProfile,
} from './routes/auth';
import {
  handleOverview,
  handleDailyClaim,
  handleBuySlot,
  handleReferralStats,
  handleReferralClick as handleUserReferralClick,
  handleEggMappings,
  handleCreateServer,
  handleDeployments,
  handleServerAction,
  handleServerDetail,
  handleUpdateServerDetail,
  handleAddServerPort,
  handleChangeServerRuntime,
  handleBuyPaidServer,
  handleListSubscriptions,
  handleRenewSubscription,
  handleLandingStats,
} from './routes/dashboard';
import {
  handleUpload,
  handleListTickets,
  handleCreateTicket,
  handleGetTicket,
  handlePostMessage,
  handleCloseTicket,
  handleAdminListTickets,
  handleAdminGetTicket,
  handleAdminPostMessage,
  handleAdminSetTicketStatus,
} from './routes/tickets';
import {
  handleAdminOverview,
  handlePteroTest,
  handlePteroNodes,
  handlePteroEggLookup,
  handlePteroNests,
  handleGetSettings,
  handlePutSettings,
  handleListAnnouncements,
  handleCreateAnnouncement,
  handleUpdateAnnouncement,
  handleDeleteAnnouncement,
  handleListEggMappings,
  handleCreateEggMapping,
  handleUpdateEggMapping,
  handleDeleteEggMapping,
  handleAdminCreateServer,
  handleListUsers,
  handleUserDetail,
  handleUpdateUser,
  handleReprovisionUser,
  handleFingerprintLogs,
  handleAllReferrals,
  handleAdminDeployments,
} from './routes/admin';
import { wsOpen, wsClose, wsMessage, wsDrain, authenticateWsRequest, wsStats, type WsData } from './ws';
import { prorate } from './util';
import { maintainPaidSubscriptions } from './services/subscriptions';

const log = createLogger('server');

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const UPLOADS_DIR = path.resolve(process.cwd(), env.uploadDir);

/* ───────────── Uploads static serving ───────────── */

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

function serveFile(absPath: string, cache: 'no-cache' | 'immutable' = 'no-cache'): Response {
  if (!existsSync(absPath)) return new Response('Not found', { status: 404 });
  const st = statSync(absPath);
  if (!st.isFile()) return new Response('Not found', { status: 404 });
  const ext = path.extname(absPath).toLowerCase();
  const type = MIME_BY_EXT[ext] || 'application/octet-stream';
  const headers = new Headers();
  headers.set('Content-Type', type);
  headers.set('Content-Length', String(st.size));
  headers.set('Cache-Control', cache === 'immutable' ? 'public, max-age=31536000, immutable' : 'no-cache');
  headers.set('X-Content-Type-Options', 'nosniff');
  if (absPath.startsWith(UPLOADS_DIR)) {
    headers.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
  }
  return new Response(Bun.file(absPath), { headers });
}

function safeJoin(root: string, rel: string): string | null {
  const normalized = path.normalize(rel).replace(/^([/\\])+/, '');
  const abs = path.resolve(root, normalized);
  if (!abs.startsWith(root + path.sep) && abs !== root) return null;
  return abs;
}

/* ───────────── API handler ───────────── */

async function handleApi(req: Request, url: URL, server: AppServer): Promise<Response> {
  const method = req.method.toUpperCase();
  const p = url.pathname;
  const seg = p.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const route = seg.join('/');

  /* ── Public endpoints ── */

  if (route === 'health' && method === 'GET') {
    return json({ ok: true, time: new Date().toISOString(), ws: wsStats() });
  }

  if (route === 'public/settings' && method === 'GET') {
    const s = readPublicSettings();
    return json({
      settings: {
        siteName: 'Free Hosting by Zapplink',
        pteroPanelUrl: s.pteroPanelUrl,
        pteroClientUrl: s.pteroClientUrl,
        pteroConfigured: s.pteroConfigured,
        pteroClientApiKeySet: s.pteroClientApiKeySet,
        slotCostXoin: s.slotCostXoin,
        streakStepPercent: s.streakStepPercent,
        streakMaxPercent: s.streakMaxPercent,
        adsterraCode: s.adsterraCode,
        adsterraScriptUrl: s.adsterraScriptUrl,
        adBannerSlotId: s.adBannerSlotId,
        disableAdsForAdmin: s.disableAdsForAdmin,
        adsGloballyDisabled: s.adsGloballyDisabled,
        registrationOpen: s.registrationOpen,
        discordConfigured: s.discordConfigured,
      },
    });
  }

  if (route === 'public/stats' && method === 'GET') return handleLandingStats();

  /* ── Auth ── */

  if (route === 'auth/register' && method === 'POST') return handleRegister(req, server);
  if (route === 'auth/login' && method === 'POST') return handleLogin(req, server);
  if (route === 'auth/logout' && method === 'POST') return handleLogout();
  if (route === 'auth/me' && method === 'GET') return handleMe(req);
  if (route === 'auth/discord' && method === 'GET') return handleDiscordStart(req);
  if (route === 'auth/discord/callback' && method === 'GET') return handleDiscordCallback(req, server);
  if (route === 'auth/discord/disconnect' && method === 'POST') return handleDiscordDisconnect(req);
  if (route.startsWith('auth/ref/') && method === 'GET') {
    const code = route.slice('auth/ref/'.length);
    return handleReferralClick(code, req, server);
  }

  /* ── Dashboard ── */

  if (route === 'dashboard/overview' && method === 'GET') {
    return handleOverview(requireUser(req));
  }
  if (route === 'dashboard/daily-claim' && method === 'POST') {
    return handleDailyClaim(req, requireUser(req), server);
  }
  if (route === 'dashboard/slots/buy' && method === 'POST') {
    return handleBuySlot(requireUser(req));
  }
  if (route === 'dashboard/referral' && method === 'GET') {
    return handleReferralStats(requireUser(req));
  }
  if (route === 'dashboard/referral/click' && method === 'POST') {
    return handleUserReferralClick(req, requireUser(req), server);
  }
  if (route === 'dashboard/eggs' && method === 'GET') {
    requireUser(req);
    return handleEggMappings();
  }
  if (route === 'dashboard/servers' && method === 'POST') {
    return handleCreateServer(req, requireUser(req));
  }
  if (route === 'dashboard/paid-servers' && method === 'POST') return handleBuyPaidServer(req, requireUser(req));
  if (route === 'dashboard/subscriptions' && method === 'GET') return handleListSubscriptions(requireUser(req));
  if (seg[0] === 'dashboard' && seg[1] === 'subscriptions' && seg[2] && seg[3] === 'renew' && method === 'POST') {
    const id = intParam(seg[2], 0);
    if (id > 0) return handleRenewSubscription(req, requireUser(req), id);
  }
  if (route === 'dashboard/deployments' && method === 'GET') {
    return handleDeployments(requireUser(req));
  }
  if (seg[0] === 'dashboard' && seg[1] === 'servers' && seg[2] && seg[3] === 'actions' && method === 'POST') {
    const id = intParam(seg[2], 0);
    if (id > 0) return handleServerAction(req, requireUser(req), id);
  }
  if (seg[0] === 'dashboard' && seg[1] === 'servers' && seg[2] && seg[3] === 'details') {
    const id = intParam(seg[2], 0);
    if (id > 0 && method === 'GET') return handleServerDetail(requireUser(req), id);
    if (id > 0 && method === 'PATCH') return handleUpdateServerDetail(req, requireUser(req), id);
  }
  if (seg[0] === 'dashboard' && seg[1] === 'servers' && seg[2] && seg[3] === 'extra-port' && method === 'POST') {
    const id = intParam(seg[2], 0);
    if (id > 0) return handleAddServerPort(requireUser(req), id);
  }
  if (seg[0] === 'dashboard' && seg[1] === 'servers' && seg[2] && seg[3] === 'runtime' && method === 'POST') {
    const id = intParam(seg[2], 0);
    if (id > 0) return handleChangeServerRuntime(req, requireUser(req), id);
  }
  if (route === 'dashboard/profile' && method === 'PATCH') {
    return handleUpdateProfile(req, requireUser(req));
  }

  /* ── Tickets (user) ── */

  if (route === 'uploads' && method === 'POST') {
    requireUser(req);
    return handleUpload(req);
  }
  if (route === 'tickets' && method === 'GET') {
    return handleListTickets(requireUser(req));
  }
  if (route === 'tickets' && method === 'POST') {
    return handleCreateTicket(req, requireUser(req));
  }
  if (seg[0] === 'tickets' && seg[1]) {
    const ticketId = intParam(seg[1], 0);
    if (ticketId > 0) {
      const user = requireUser(req);
      if (seg.length === 2 && method === 'GET') return handleGetTicket(user, ticketId);
      if (seg.length === 3 && seg[2] === 'messages' && method === 'POST') return handlePostMessage(req, user, ticketId);
      if (seg.length === 3 && seg[2] === 'close' && method === 'POST') return handleCloseTicket(user, ticketId);
    }
  }

  /* ── Admin (all routes below require role === 'admin') ── */

  if (seg[0] === 'admin') {
    const admin = requireAdmin(req);
    const sub = seg.slice(1).join('/');

    if (sub === 'overview' && method === 'GET') return handleAdminOverview();
    if (sub === 'ptero/test' && method === 'POST') return handlePteroTest();
    if (sub === 'ptero/nodes' && method === 'GET') return handlePteroNodes();
    if (sub === 'ptero/nests' && method === 'GET') return handlePteroNests();
    if (seg[1] === 'ptero' && seg[2] === 'egg' && seg[3] && method === 'GET') {
      const eggId = intParam(seg[3], 0);
      const nestIdParam = url.searchParams.get('nest');
      return handlePteroEggLookup(eggId, nestIdParam ? intParam(nestIdParam, 0) : undefined);
    }
    if (sub === 'settings' && method === 'GET') return handleGetSettings();
    if (sub === 'settings' && method === 'PUT') return handlePutSettings(req);

    if (sub === 'announcements' && method === 'GET') return handleListAnnouncements(true);
    if (sub === 'announcements' && method === 'POST') return handleCreateAnnouncement(req);
    if (seg[1] === 'announcements' && seg[2]) {
      const id = intParam(seg[2], 0);
      if (id > 0 && seg.length === 3 && method === 'PUT') return handleUpdateAnnouncement(req, id);
      if (id > 0 && seg.length === 3 && method === 'DELETE') return handleDeleteAnnouncement(id);
    }

    if (sub === 'eggs' && method === 'GET') return handleListEggMappings();
    if (sub === 'eggs' && method === 'POST') return handleCreateEggMapping(req);
    if (seg[1] === 'eggs' && seg[2]) {
      const id = intParam(seg[2], 0);
      if (id > 0 && seg.length === 3 && method === 'PUT') return handleUpdateEggMapping(req, id);
      if (id > 0 && seg.length === 3 && method === 'DELETE') return handleDeleteEggMapping(id);
    }

    if (sub === 'servers' && method === 'POST') return handleAdminCreateServer(req, admin);
    if (sub === 'deployments' && method === 'GET') return handleAdminDeployments(url);

    if (sub === 'users' && method === 'GET') return handleListUsers(url);
    if (seg[1] === 'users' && seg[2]) {
      const userId = intParam(seg[2], 0);
      if (userId > 0) {
        if (seg.length === 3 && method === 'GET') return handleUserDetail(userId);
        if (seg.length === 3 && method === 'PATCH') return handleUpdateUser(req, admin, userId);
        if (seg.length === 4 && seg[3] === 'reprovision' && method === 'POST') return handleReprovisionUser(userId);
      }
    }

    if (sub === 'fingerprint-logs' && method === 'GET') return handleFingerprintLogs(url);
    if (sub === 'referrals' && method === 'GET') return handleAllReferrals(url);

    if (sub === 'tickets' && method === 'GET') return handleAdminListTickets(url.searchParams.get('status'));
    if (seg[1] === 'tickets' && seg[2]) {
      const ticketId = intParam(seg[2], 0);
      if (ticketId > 0) {
        if (seg.length === 3 && method === 'GET') return handleAdminGetTicket(admin, ticketId);
        if (seg.length === 4 && seg[3] === 'messages' && method === 'POST') return handleAdminPostMessage(req, admin, ticketId);
        if (seg.length === 4 && seg[3] === 'status' && method === 'POST') return handleAdminSetTicketStatus(req, admin, ticketId);
      }
    }
  }

  throw Errors.notFound('Endpoint tidak ditemukan.', 'Endpoint not found.');
}

type AppServer = {
  requestIP?: (r: Request) => { address: string } | null;
  upgrade: (req: Request, opts?: { data?: WsData; headers?: HeadersInit }) => boolean;
  publish: (topic: string, data: string | ArrayBuffer | Uint8Array) => number;
};

/** CSRF guard: mutating API requests with an Origin header must match our host or APP_URL. */
function crossOriginBlocked(req: Request, url: URL): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  const origin = req.headers.get('origin');
  if (!origin) return false; // non-browser clients (curl, server-to-server)
  try {
    const o = new URL(origin);
    const allowed = new Set<string>([url.host]);
    try {
      allowed.add(new URL(env.appUrl).host);
    } catch {
      // ignore malformed APP_URL
    }
    const hostHeader = req.headers.get('host');
    if (hostHeader) allowed.add(hostHeader);
    return !allowed.has(o.host);
  } catch {
    return true;
  }
}

/* ───────────── Main fetch ───────────── */

async function fetchHandler(req: Request, server: AppServer): Promise<Response | undefined> {
  const url = new URL(req.url);
  const p = url.pathname;

  // Realtime tickets WebSocket: /ws/tickets
  if (p === '/ws/tickets' && (req.headers.get('upgrade') || '').toLowerCase() === 'websocket') {
    // Basic same-origin check on Origin header to avoid cross-site WS hijacking.
    const origin = req.headers.get('origin');
    if (origin) {
      try {
        const o = new URL(origin);
        const okHosts = new Set<string>([url.host, (() => { try { return new URL(env.appUrl).host; } catch { return ''; } })()]);
        if (!okHosts.has(o.host)) return new Response('Forbidden origin', { status: 403 });
      } catch {
        return new Response('Bad origin', { status: 403 });
      }
    }
    const user = authenticateWsRequest(req);
    if (!user) return new Response('Unauthorized', { status: 401 });
    const data: WsData = {
      userId: user.id,
      role: user.role,
      username: user.username,
      subscriptions: new Set<number>(),
      authedAt: Date.now(),
    };
    const upgraded = server.upgrade(req, { data });
    if (upgraded) return undefined;
    return new Response('WebSocket upgrade failed', { status: 400 });
  }

  // API
  if (p.startsWith('/api/')) {
    try {
      if (crossOriginBlocked(req, url)) {
        return json({ error: 'Cross-origin request ditolak.', code: 'CSRF' }, { status: 403 });
      }
      return await handleApi(req, url, server);
    } catch (err) {
      // Localize error response from cookie preference or UA when available.
      const cookies = parseCookies(req.headers.get('cookie'));
      const user = sessionUserFromRequest(req);
      const lang = (user?.language || (cookies['zpl_lang'] === 'en' ? 'en' : 'id')) as 'id' | 'en';
      return errorResponse(err, lang);
    }
  }

  // Uploaded files (ticket images)
  if (p.startsWith('/uploads/')) {
    const rel = decodeURIComponent(p.slice('/uploads/'.length));
    const abs = safeJoin(UPLOADS_DIR, rel);
    if (!abs) return new Response('Forbidden', { status: 403 });
    return serveFile(abs);
  }

  // Static frontend (production build)
  if (existsSync(DIST_DIR)) {
    if (req.method === 'GET' || req.method === 'HEAD') {
      const rel = p === '/' ? 'index.html' : decodeURIComponent(p.slice(1));
      const abs = safeJoin(DIST_DIR, rel);
      if (abs && existsSync(abs) && statSync(abs).isFile()) {
        const cache = p.startsWith('/assets/') ? 'immutable' : 'no-cache';
        return serveFile(abs, cache);
      }
      // SPA fallback for client routes (/, /tos, /privacy, /auth, /dashboard/*)
      if (!path.extname(p)) return serveFile(path.join(DIST_DIR, 'index.html'), 'no-cache');
    }
    return new Response('Not found', { status: 404 });
  }

  // Dev convenience: if no dist, tell the developer how to run the Vite dev server.
  if (p === '/' || p === '/health') {
    return json({
      name: 'Free Hosting by Zapplink API',
      status: 'running',
      hint: 'Frontend belum di-build (dist/). Jalankan `bun run dev` untuk Vite dev server atau `bun run build` lalu `bun run start`.',
      api: '/api/health',
    });
  }
  return new Response('Frontend belum di-build. Jalankan `bun run dev` atau `bun run build`.', { status: 404 });
}

/* ───────────── Bootstrap & serve ───────────── */

await bootstrapDatabase();
// Run at startup and every five minutes. Failures are logged and retried later.
void maintainPaidSubscriptions();
setInterval(() => { void maintainPaidSubscriptions(); }, 5 * 60 * 1000);

const server = Bun.serve<WsData, never>({
  port: env.port,
  hostname: env.host,
  idleTimeout: 60,
  maxRequestBodySize: 16 * 1024 * 1024, // 3 × 2MB images + multipart overhead
  fetch: fetchHandler as unknown as (req: Request, srv: unknown) => Response | Promise<Response>,
  websocket: {
    data: {} as WsData,
    open(ws) {
      wsOpen(ws);
    },
    close(ws) {
      wsClose(ws);
    },
    message(ws, message) {
      wsMessage(ws, message as string | Buffer);
    },
    drain(ws) {
      wsDrain(ws);
    },
    perMessageDeflate: false,
    idleTimeout: 120,
  },
});

log.info(`API & WebSocket berjalan di http://${env.host === '0.0.0.0' ? 'localhost' : env.host}:${server.port}`);
log.info(`APP_URL=${env.appUrl} · ENV=${env.nodeEnv} · Pterodactyl ${readPublicSettings().pteroConfigured ? 'terkonfigurasi' : 'BELUM dikonfigurasi'}`);
if (!existsSync(DIST_DIR)) log.info('dist/ belum ada — gunakan `bun run dev` (Vite :5173) untuk pengembangan.');
else log.info('dist/ ditemukan — frontend production disajikan dari port yang sama.');

// Prevent unused-import lint for helpers kept for future diagnostics.
void getClientIp;
void makeSessionToken;
void sessionCookie;
void findUserByReferralCode;
void toSessionUser;
void clientFingerprintHashSafe;
void prorate;
void getDb;
