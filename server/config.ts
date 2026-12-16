// Loaded once for the Bun process. Reads .env if present (Bun auto-loads .env,
// but we keep explicit fallbacks so the app works even without a .env file).

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 3001),
  host: process.env.HOST || '0.0.0.0',
  appUrl: (process.env.APP_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  databasePath: process.env.DATABASE_PATH || './data/zapplink.sqlite',
  appSecret: process.env.APP_SECRET || 'dev-only-secret-please-change-in-production-0123456789abcdef',
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminEmail: process.env.ADMIN_EMAIL || 'admin@zapplink.cv',
  adminPassword: process.env.ADMIN_PASSWORD || 'ChangeMe!Admin123',
  discordClientId: (process.env.DISCORD_CLIENT_ID || '').trim(),
  discordClientSecret: (process.env.DISCORD_CLIENT_SECRET || '').trim(),
  discordRedirectUri: (process.env.DISCORD_REDIRECT_URI || '').trim(),
  pterodactylPanelUrl: (process.env.PTERODACTYL_PANEL_URL || '').trim(),
  pterodactylApiKey: (process.env.PTERODACTYL_API_KEY || '').trim(),
  pterodactylClientUrl: (process.env.PTERODACTYL_CLIENT_URL || '').trim(),
  defaultMemory: Number(process.env.PTERODACTYL_DEFAULT_MEMORY || 512),
  defaultCpu: Number(process.env.PTERODACTYL_DEFAULT_CPU || 50),
  defaultDisk: Number(process.env.PTERODACTYL_DEFAULT_DISK || 3072),
  defaultSwap: Number(process.env.PTERODACTYL_DEFAULT_SWAP || 0),
  defaultIo: Number(process.env.PTERODACTYL_DEFAULT_IO || 500),
  defaultNestId: Number(process.env.PTERODACTYL_DEFAULT_NEST_ID || 0),
  uploadDir: process.env.UPLOAD_DIR || './data/uploads',
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 2),
  isProd: (process.env.NODE_ENV || 'development') === 'production',
};

export const discordConfigured = Boolean(env.discordClientId && env.discordClientSecret);

export function discordRedirectUri(): string {
  // Prefer the API-origin callback (the backend handles the exchange). If APP_URL
  // points to the Vite dev server (5173), the Vite proxy forwards /api to us, so
  // both work. Explicit DISCORD_REDIRECT_URI always wins.
  if (env.discordRedirectUri) return env.discordRedirectUri;
  return `${env.appUrl}/api/auth/discord/callback`;
}

export const COOKIE_SESSION = 'zpl_session';
export const COOKIE_REF = 'zpl_ref';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
