/**
 * Root entry point for panel / hosting deployments (Pterodactyl "Bun" egg, etc.)
 *
 * Most hosting panels inject the listen port as `SERVER_PORT` (and sometimes
 * `SERVER_IP`) instead of `PORT`. Bun.serve in `server/index.ts` reads
 * `PORT`/`HOST` from the environment — this launcher maps the panel variables
 * onto them, ensures `dist/` is built when available, then boots the real server.
 *
 * Run with:  bun index.ts      (or `bun run start`)
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

const srvPort = process.env.SERVER_PORT;
if (srvPort && !process.env.PORT) process.env.PORT = srvPort;

const srvIp = process.env.SERVER_IP;
if (srvIp && !process.env.HOST) process.env.HOST = srvIp;

const rootDir = process.cwd();
const distIndex = join(rootDir, "dist", "index.html");
const pkgJson = join(rootDir, "package.json");

if (!existsSync(distIndex) && existsSync(pkgJson)) {
  const autoBuildDisabled = process.env.AUTO_BUILD_DIST === "0" || process.env.AUTO_BUILD_DIST === "false";
  if (!autoBuildDisabled) {
    console.log("[launcher] dist/index.html belum ditemukan, menjalankan `bun run build`...");
    const result = Bun.spawnSync(["bun", "run", "build"], {
      cwd: rootDir,
      stdout: "inherit",
      stderr: "inherit",
    });
    if (result.exitCode !== 0) {
      console.error(`[launcher] Gagal menjalankan \`bun run build\` (exit code: ${result.exitCode}).`);
    }
  }
}

await import("./server/index.ts");