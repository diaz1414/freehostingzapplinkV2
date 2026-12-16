/**
 * Root entry point for panel / hosting deployments (Pterodactyl "Bun" egg, etc.)
 *
 * Most hosting panels inject the listen port as `SERVER_PORT` (and sometimes
 * `SERVER_IP`) instead of `PORT`. Bun auto-loads `.env` before this file runs,
 * so a shipped `.env` containing `PORT=3001` would otherwise win — the panel's
 * `SERVER_PORT` must take precedence when present.
 *
 * Run with:  bun index.ts      (or `bun run start` / `bun run start:panel`)
 */
export {};

const srvPort = process.env.SERVER_PORT;
if (srvPort) process.env.PORT = srvPort;
const srvIp = process.env.SERVER_IP;
if (srvIp) process.env.HOST = srvIp;

await import('./server/index.ts');
