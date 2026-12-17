import { getSetting } from './db';
import { readPublicSettings } from './settings';
import { createLogger } from './logger';
import { SETTING_KEYS } from '@shared/constants';

const log = createLogger('pterodactyl');

/**
 * Pterodactyl PLTA Reseller client.
 *
 * Supported endpoints:
 *   POST /api/application/users
 *   GET  /api/application/nodes
 *   GET  /api/application/nodes/{id}/allocations
 *   GET  /api/application/nests/{nestId}/eggs
 *   GET  /api/application/nests/{nestId}/eggs/{eggId}
 *   POST /api/application/servers
 *   POST /api/application/servers/{id}/suspend|unsuspend (subscription lifecycle key)
 *   DELETE /api/application/servers/{id} (subscription lifecycle key)
 */

export class PterodactylError extends Error {
  status: number;
  detail: unknown;
  constructor(message: string, status = 0, detail: unknown = null) {
    super(message);
    this.name = 'PterodactylError';
    this.status = status;
    this.detail = detail;
  }
}

export interface PteroConfig {
  panelUrl: string;
  apiKey: string;
}

export function getPteroConfig(): PteroConfig {
  const s = readPublicSettings();
  const panelUrl = s.pteroPanelUrl.replace(/\/+$/, '');
  const apiKey = getSetting(SETTING_KEYS.pteroApiKey, '');
  return { panelUrl, apiKey };
}

export function isPteroConfigured(): boolean {
  const c = getPteroConfig();
  return Boolean(c.panelUrl && c.apiKey);
}

async function request<T>(method: string, pathname: string, body?: unknown, timeoutMs = 20_000, apiKeyOverride?: string): Promise<T> {
  const { panelUrl, apiKey: configuredKey } = getPteroConfig();
  const apiKey = apiKeyOverride || configuredKey;
  if (!panelUrl || !apiKey) {
    throw new PterodactylError('Pterodactyl panel belum dikonfigurasi.', 503, { code: 'NOT_CONFIGURED' });
  }
  const url = `${panelUrl}/api/application${pathname}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    if (!res.ok) {
      const errs = (json as { errors?: { detail?: string; code?: string }[] } | null)?.errors;
      const detail = errs?.map((e) => e.detail).filter(Boolean).join('; ') || (typeof json === 'string' ? json : res.statusText);
      throw new PterodactylError(detail || `HTTP ${res.status}`, res.status, json);
    }
    return json as T;
  } catch (err) {
    if (err instanceof PterodactylError) throw err;
    if (err instanceof Error && err.name === 'AbortError') throw new PterodactylError('Pterodactyl request timeout', 504);
    throw new PterodactylError(err instanceof Error ? err.message : 'Pterodactyl request gagal', 502);
  } finally {
    clearTimeout(timer);
  }
}

async function clientRequest<T>(apiKey: string, method: string, pathname: string, body?: unknown, panelUrlOverride?: string): Promise<T> {
  const { panelUrl: configuredPanelUrl } = getPteroConfig();
  const panelUrl = (panelUrlOverride || configuredPanelUrl || '').replace(/\/+$/, '');
  if (!panelUrl || !apiKey) throw new PterodactylError('Client API key Pterodactyl belum dikonfigurasi.', 503);
  const res = await fetch(`${panelUrl}/api/client${pathname}`, {
    method,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const details = (data as { errors?: { detail?: string }[] } | null)?.errors?.map((e) => e.detail).filter(Boolean).join('; ');
    throw new PterodactylError(details || `Client API HTTP ${res.status}`, res.status, data);
  }
  return data as T;
}

export async function validateRootClientApiKey(apiKey: string, panelUrlOverride?: string): Promise<void> {
  const result = await clientRequest<{ attributes?: { email?: string; admin?: boolean; root_admin?: boolean } }>(apiKey, 'GET', '/account', undefined, panelUrlOverride);
  if (!(result?.attributes?.admin || result?.attributes?.root_admin)) {
    throw new PterodactylError('Gunakan Client API key akun owner/root admin Pterodactyl.', 403);
  }
}

export async function clientPower(identifier: string, apiKey: string, signal: 'start' | 'stop' | 'restart'): Promise<void> {
  await clientRequest(apiKey, 'POST', `/servers/${encodeURIComponent(identifier)}/power`, { signal });
}

export async function clientReinstall(identifier: string, apiKey: string): Promise<void> {
  await clientRequest(apiKey, 'POST', `/servers/${encodeURIComponent(identifier)}/settings/reinstall`, {});
}

export async function clientServerResources(identifier: string, apiKey: string): Promise<Record<string, unknown>> {
  const result = await clientRequest<{ attributes?: Record<string, unknown> }>(apiKey, 'GET', `/servers/${encodeURIComponent(identifier)}/resources`);
  return result?.attributes || {};
}

export async function updateServerDetails(serverId: number, userId: number, name: string, description: string): Promise<void> {
  await request('PATCH', `/servers/${serverId}/details`, { name, user: userId, description });
}

export async function updateServerStartup(serverId: number, eggId: number, image: string, startup: string, environment: Record<string, string>): Promise<void> {
  await request('PATCH', `/servers/${serverId}/startup`, { egg: eggId, image, startup, environment, skip_scripts: false });
}

export async function reinstallServer(serverId: number): Promise<void> {
  await request('POST', `/servers/${serverId}/reinstall`);
}

export async function addServerAllocation(serverId: number, allocationId: number, primaryAllocationId: number): Promise<void> {
  await request('PATCH', `/servers/${serverId}/build`, { allocation: primaryAllocationId, add_allocations: [allocationId] });
}

/* ───────────── Response shapes (subset) ───────────── */

export interface PteroList<T> {
  object: 'list';
  data: { object: string; attributes: T }[];
  meta?: { pagination?: { total: number; count: number; per_page: number; current_page: number; total_pages: number } };
}

export interface PteroUser {
  id: number;
  external_id: string | null;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  language: string;
  root_admin: boolean;
}

export interface PteroNode {
  id: number;
  name: string;
  fqdn: string;
  public: boolean;
  maintenance_mode: boolean;
  allocation_memory?: number;
  allocation_disk?: number;
  allocated_resources?: { memory: number; disk: number };
}

export interface PteroAllocation {
  id: number;
  ip: string;
  alias: string | null;
  port: number;
  notes: string | null;
  assigned: boolean;
  node?: number;
}

export interface PteroEggVariable {
  name: string;
  description?: string;
  env_variable: string;
  default_value: string | null;
  user_viewable?: boolean;
  user_editable?: boolean;
  rules?: string;
}

/**
 * Shape returned by GET /api/application/nests/{nest}/eggs/{egg} in the real
 * Pterodactyl Application API. Note: there is NO `docker_image` string field —
 * the panel returns a `docker_images` map (e.g. `{ "Docker Image": "ghcr.io/..." }`)
 * and `startup` plus an `relationships.variables` list with the egg's defaults.
 */
export interface PteroEgg {
  id: number;
  uuid: string;
  name: string;
  nest: number;
  author?: string;
  description: string | null;
  /** Some panels/serializers include this; the official API uses `docker_images`. */
  docker_image?: string;
  docker_images?: Record<string, string> | null;
  startup: string;
  force_outgoing_ip?: boolean;
  relationships?: {
    variables?: { object: string; attributes: PteroEggVariable }[];
  };
  variables?: PteroEggVariable[];
}

export interface PteroNest {
  id: number;
  uuid?: string;
  name: string;
  description?: string | null;
  egg_count?: number;
}

/** Pick a docker image from an egg's docker_images map (string field or map). */
export function eggDockerImage(egg: PteroEgg | null | undefined): string {
  if (!egg) return '';
  const direct = typeof egg.docker_image === 'string' ? egg.docker_image.trim() : '';
  if (direct) return direct;
  const map = egg.docker_images;
  if (map && typeof map === 'object') {
    // Prefer the first entry (Pterodactyl lists the default image first).
    for (const key of Object.keys(map)) {
      const val = map[key];
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
  }
  return '';
}

/** List all egg variables with default values from the egg object. */
export function eggVariables(egg: PteroEgg | null | undefined): PteroEggVariable[] {
  if (!egg) return [];
  const rel = egg.relationships?.variables as unknown;
  if (Array.isArray(rel)) {
    // Legacy / legacy-like shape: [{ object, attributes }] or flat [{ env_variable, ... }]
    const flat = rel.map((v) => (v && typeof v === 'object' && 'attributes' in v ? (v as { attributes: PteroEggVariable }).attributes : v));
    return (flat as PteroEggVariable[]).filter((v) => v && typeof v === 'object' && typeof v.env_variable === 'string');
  }
  // Pterodactyl v1 Application API shape: { object: 'list', data: [{ object, attributes }] }
  if (rel && typeof rel === 'object' && Array.isArray((rel as { data?: unknown[] }).data)) {
    const data = (rel as { data: { attributes?: PteroEggVariable }[] }).data;
    return data.map((v) => v?.attributes).filter((v): v is PteroEggVariable => Boolean(v && typeof v.env_variable === 'string'));
  }
  if (Array.isArray(egg.variables)) return egg.variables.filter((v) => v && typeof v.env_variable === 'string');
  return [];
}

/**
 * Build the default environment map (ENV_VAR → default_value) from an egg.
 *
 * Pterodactyl's server create endpoint validates EVERY required egg variable
 * ("The X variable field is required.") — if any variable is missing from the
 * `environment` object the request fails with HTTP 422. So this map must
 * contain every variable the egg defines, using the egg's default_value and
 * falling back to a sensible value for `required` variables whose default is
 * empty (e.g. "Command Run", "SERVER_JARFILE", "STARTUP_FILE").
 */
export function eggDefaultEnvironment(egg: PteroEgg | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  // Uses the egg's default_value when present; otherwise fills a value so
  // Pterodactyl's `required` validation never fails on a missing variable.
  for (const v of eggVariables(egg)) {
    if (!v || !v.env_variable) continue;
    let value = v.default_value != null ? String(v.default_value).trim() : '';
    if (!value) value = requiredFallback(v);
    out[v.env_variable] = value;
  }
  return out;
}

function isRequiredRule(rules: string | undefined): boolean {
  if (!rules) return false;
  const parts = rules
    .split('|')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);
  // Laravel: a field is required unless `nullable`/`sometimes` is present.
  // If the rule list is empty/absent, don't guess.
  if (parts.length === 0) return false;
  if (parts.includes('nullable') || parts.includes('sometimes')) return false;
  return parts.some((r) => r === 'required' || r.startsWith('required_'));
}

/**
 * Sensible non-empty defaults for common egg variables whose default_value is
 * empty. Pterodactyl rejects server creation with 422 "The X variable field is
 * required." whenever ANY egg variable is missing from `environment` — so every
 * variable gets a value: its default, a known fallback, or a command-like
 * fallback when the name looks like a command/run variable.
 */
const REQUIRED_VAR_DEFAULTS: Record<string, string> = {
  STARTUP_FILE: 'index.js',
  MAIN_FILE: 'index.js',
  SERVER_JARFILE: 'server.jar',
  STARTUP_MODE: 'normal',
  COMMAND: 'run',
  COMMAND_RUN: 'run',
  CMD_RUN: 'node index.js',
  COMMAND_RUN_CMD: 'node index.js',
  RUN_COMMAND: 'node index.js',
  EXECUTION_COMMAND: 'node index.js',
  NODE_VERSION: 'latest',
  PYTHON_VERSION: 'latest',
  BUN_VERSION: 'latest',
  MINECRAFT_VERSION: 'latest',
  AUTO_UPDATE: '0',
  USER_UPLOAD: '0',
  PORT: '3000',
  HOST: '0.0.0.0',
};

function requiredFallback(v: PteroEggVariable): string {
  const key = v.env_variable.toUpperCase();
  const label = String(v.name || '').toLowerCase();
  if (/main application file/.test(label)) return 'index.js';
  if (/user upload only/.test(label)) return '0';
  if (/command run/.test(label)) return 'node index.js';
  if (REQUIRED_VAR_DEFAULTS[key]) return REQUIRED_VAR_DEFAULTS[key];
  // Command-like variable names → a safe command string (valid when
  // interpolated by the egg's startup command, e.g. `{{CMD_RUN}}`).
  if (/^(CMD|COMMAND|RUN|START)/.test(key) || /(CMD|COMMAND|RUN)$/.test(key)) return 'node index.js';
  if (/VERSION/i.test(key)) return 'latest';
  if (/PORT/i.test(key)) return '3000';
  if (/HOST/i.test(key)) return '0.0.0.0';
  if (/FILE/i.test(key)) return 'index.js';
  if (/BOOL|ENABLE|DISABLE|AUTO|UPDATE/i.test(key)) return '0';
  // Use the variable name as a safe generic non-empty value (passes `required|string`).
  return v.env_variable;
}

/**
 * Validate that every required egg variable exists in an environment map —
 * mirrors Pterodactyl's 422 check so we can give a clear message before POST.
 */
export function missingRequiredEggVars(egg: PteroEgg | null | undefined, env: Record<string, unknown>): string[] {
  const missing: string[] = [];
  for (const v of eggVariables(egg)) {
    if (!v || !v.env_variable) continue;
    if (!isRequiredRule(v.rules)) continue;
    const val = env[v.env_variable];
    if (val === undefined || val === null || String(val).trim() === '') missing.push(v.env_variable);
  }
  return missing;
}

export interface PteroServerAttributes {
  id: number;
  external_id: string | null;
  uuid: string;
  identifier: string;
  name: string;
  status: string | null;
}

export interface CreateServerInput {
  name: string;
  userId: number;
  eggId: number;
  nestId: number;
  dockerImage?: string | null;
  startup?: string | null;
  environment?: Record<string, string | number | boolean>;
  memoryMb: number;
  swapMb: number;
  diskMb: number;
  io: number;
  cpuPercent: number;
  databases: number;
  allocations: number;
  backups: number;
  allocationId: number;
  nodeId: number;
  description?: string;
}

/* ───────────── API surface ───────────── */

export async function createUser(input: {
  username: string;
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
}): Promise<PteroUser> {
  const res = await request<{ attributes: PteroUser }>('POST', '/users', {
    username: input.username,
    email: input.email,
    first_name: input.firstName || 'Zapplink',
    last_name: input.lastName || 'User',
    password: input.password,
    language: 'en',
  });
  return res.attributes;
}

export async function listNodes(): Promise<PteroNode[]> {
  return listAll<PteroNode>('/nodes');
}

export async function listNodeAllocations(nodeId: number): Promise<PteroAllocation[]> {
  return listAll<PteroAllocation>(`/nodes/${nodeId}/allocations`);
}

export async function getEgg(nestId: number, eggId: number): Promise<PteroEgg> {
  const res = await request<{ attributes: PteroEgg }>('GET', `/nests/${nestId}/eggs/${eggId}?include=variables`);
  return res.attributes;
}

export async function listNests(): Promise<PteroNest[]> {
  return listAll<PteroNest>('/nests');
}

export async function listEggs(nestId: number): Promise<PteroEgg[]> {
  return listAll<PteroEgg>(`/nests/${nestId}/eggs?include=variables`);
}

export interface EggLookupResult {
  egg: PteroEgg;
  nestId: number;
  /** True when the configured nestId was wrong and the nest was discovered. */
  nestWasAutoDiscovered: boolean;
}

/**
 * Find an egg and its REAL nest. Tries the configured nest first, then walks
 * every nest via `GET /nests` + `GET /nests/{id}/eggs`. This is what lets the
 * admin (or a seed mapping) specify just the Egg ID and have the nest detected
 * automatically — the panel's egg endpoint requires the correct nest id.
 *
 * Results are cached in-memory for 60 seconds (admin settings rarely change);
 * call `invalidateEggCache()` after editing egg mappings/settings.
 */
const eggCache = new Map<string, { at: number; value: EggLookupResult }>();
const EGG_CACHE_TTL_MS = 60_000;

export function invalidateEggCache(): void {
  eggCache.clear();
}

export async function findEggAuto(eggId: number, preferredNestId?: number): Promise<EggLookupResult | null> {
  const cacheKey = `${eggId}:${preferredNestId ?? ''}`;
  const hit = eggCache.get(cacheKey);
  if (hit && Date.now() - hit.at < EGG_CACHE_TTL_MS) return hit.value;

  // 1. Try the preferred nest (fast path).
  if (preferredNestId && preferredNestId > 0) {
    try {
      const egg = await getEgg(preferredNestId, eggId);
      if (egg && egg.id) {
        const realNest = typeof egg.nest === 'number' && egg.nest > 0 ? egg.nest : preferredNestId;
        const value: EggLookupResult = { egg, nestId: realNest, nestWasAutoDiscovered: false };
        eggCache.set(cacheKey, { at: Date.now(), value });
        return value;
      }
    } catch {
      // wrong nest, or list-only permissions — fall through to searching nests
    }
  }

  // 2. Search every nest.
  let nests: PteroNest[] = [];
  try {
    nests = await listNests();
  } catch (err) {
    log.warn(`Tidak bisa membaca daftar nest: ${err instanceof Error ? err.message : err}`);
  }
  for (const nest of nests) {
    if (preferredNestId && nest.id === preferredNestId) continue; // already tried
    try {
      const egg = await getEgg(nest.id, eggId);
      if (egg && egg.id) {
        const value: EggLookupResult = { egg, nestId: nest.id, nestWasAutoDiscovered: true };
        eggCache.set(cacheKey, { at: Date.now(), value });
        log.info(`Egg ${eggId} ditemukan di nest ${nest.id} ("${nest.name}") — nest terdeteksi otomatis.`);
        return value;
      }
    } catch {
      // not in this nest — keep scanning
    }
  }

  // 3. Last resort: scan eggs list per nest (some panels allow list but not single-egg GET).
  for (const nest of nests) {
    try {
      const eggs = await listEggs(nest.id);
      const found = eggs.find((e) => Number(e.id) === eggId);
      if (found) {
        const value: EggLookupResult = { egg: found, nestId: nest.id, nestWasAutoDiscovered: nest.id !== preferredNestId };
        eggCache.set(cacheKey, { at: Date.now(), value });
        return value;
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export async function createServer(input: CreateServerInput): Promise<PteroServerAttributes> {
  const body = {
    name: input.name,
    user: input.userId,
    description: input.description || 'Deployed via Free Hosting by Zapplink',
    external_id: null,
    start_on_completion: true,
    egg: input.eggId,
    docker_image: input.dockerImage || undefined,
    startup: input.startup || undefined,
    skip_scripts: false,
    environment: input.environment || {},
    limits: {
      memory: input.memoryMb,
      swap: input.swapMb,
      disk: input.diskMb,
      io: input.io,
      cpu: input.cpuPercent,
      threads: null,
    },
    feature_limits: {
      databases: input.databases,
      allocations: Math.max(1, input.allocations),
      backups: input.backups,
    },
    allocation: {
      default: input.allocationId,
      additional: [] as number[],
    },
  };
  const res = await request<{ attributes: PteroServerAttributes }>('POST', '/servers', body, 60_000);
  return res.attributes;
}

/** Server lifecycle operations used by paid subscription expiry/renewal. */
export async function suspendServer(serverId: number, apiKey?: string): Promise<void> {
  await request('POST', `/servers/${serverId}/suspend`, {}, 20_000, apiKey);
}

export async function unsuspendServer(serverId: number, apiKey?: string): Promise<void> {
  await request('POST', `/servers/${serverId}/unsuspend`, {}, 20_000, apiKey);
}

export async function deleteServer(serverId: number, apiKey?: string): Promise<void> {
  await request('DELETE', `/servers/${serverId}`, undefined, 20_000, apiKey);
}

/** Helper: paginate through any list endpoint. */
async function listAll<T>(pathname: string, perPage = 50): Promise<T[]> {
  const out: T[] = [];
  let page = 1;
  const separator = pathname.includes('?') ? '&' : '?';
  for (let guard = 0; guard < 50; guard++) {
    const res = await request<PteroList<T>>('GET', `${pathname}${separator}per_page=${perPage}&page=${page}`);
    for (const item of res.data) out.push(item.attributes);
    const pg = res.meta?.pagination;
    if (!pg || pg.current_page >= pg.total_pages) break;
    page++;
  }
  return out;
}

/* ───────────── Allocation selection ───────────── */

export interface AllocationCandidate {
  nodeId: number;
  nodeName: string;
  nodeFqdn: string;
  allocationId: number;
  ip: string;
  alias: string | null;
  port: number;
}

/**
 * Walk nodes and find the first unassigned allocation. Nodes can be restricted
 * to a single nodeId if the admin picks one explicitly. Nodes in maintenance
 * mode are skipped.
 */
export async function findFreeAllocation(preferredNodeId?: number, excludedNodeIds: number[] = []): Promise<AllocationCandidate | null> {
  const nodes = await listNodes();
  const ordered = [...nodes].sort((a, b) => a.id - b.id);
  for (const node of ordered) {
    if (preferredNodeId && node.id !== preferredNodeId) continue;
    if (!preferredNodeId && excludedNodeIds.includes(node.id)) continue;
    if (node.maintenance_mode) continue;
    let allocations: PteroAllocation[];
    try {
      allocations = await listNodeAllocations(node.id);
    } catch (err) {
      log.warn(`Gagal membaca alokasi node ${node.id}: ${err instanceof Error ? err.message : err}`);
      continue;
    }
    const free = allocations.find((a) => a.assigned === false);
    if (!free) continue;
    return {
      nodeId: node.id,
      nodeName: node.name,
      nodeFqdn: node.fqdn,
      allocationId: free.id,
      ip: free.alias || free.ip,
      alias: free.alias,
      port: free.port,
    };
  }
  return null;
}

export async function listFreeAllocationCounts(): Promise<{ nodeId: number; nodeName: string; free: number; total: number; maintenance: boolean }[]> {
  const nodes = await listNodes();
  const out: { nodeId: number; nodeName: string; free: number; total: number; maintenance: boolean }[] = [];
  for (const node of nodes) {
    try {
      const allocations = await listNodeAllocations(node.id);
      out.push({
        nodeId: node.id,
        nodeName: node.name,
        free: allocations.filter((a) => a.assigned === false).length,
        total: allocations.length,
        maintenance: node.maintenance_mode,
      });
    } catch {
      out.push({ nodeId: node.id, nodeName: node.name, free: 0, total: 0, maintenance: node.maintenance_mode });
    }
  }
  return out;
}

/** Quick connectivity probe for the admin panel. */
export async function testConnection(): Promise<{ ok: boolean; message: string; nodes?: number }> {
  try {
    const nodes = await listNodes();
    return { ok: true, message: `Terhubung ke Pterodactyl (${nodes.length} node ditemukan).`, nodes: nodes.length };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Koneksi gagal' };
  }
}
