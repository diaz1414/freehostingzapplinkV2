/**
 * Root entry point for panel / hosting deployments (Pterodactyl "Bun" egg, etc.)
 *
 * Most hosting panels inject the listen port as `SERVER_PORT` (and sometimes
 * `SERVER_IP`) instead of `PORT`. Bun.serve in `server/index.ts` reads
 * `PORT`/`HOST` from the environment — this launcher maps the panel variables
 * onto them, then boots the real server.
 *
 * Run with:  bun index.ts      (or `bun run start`)
 */
export { };

const srvPort = process.env.SERVER_PORT;
if (srvPort && !process.env.PORT) process.env.PORT = srvPort;
const srvIp = process.env.SERVER_IP;
if (srvIp && !process.env.HOST) process.env.HOST = srvIp;

await import('./server/index.ts');
