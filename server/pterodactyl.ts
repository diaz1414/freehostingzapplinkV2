import { getSetting } from './db';
import { readPublicSettings } from './settings';
import { createLogger } from './logger';
import { SETTING_KEYS } from '@shared/constants';

const log = createLogger('pterodactyl');

/**
 * Pterodactyl PLTA Reseller client.
 *
 * Supported (reseller-scoped) endpoints ONLY:
 *   POST /api/application/users
 *   GET  /api/application/nodes
 *   GET  /api/application/nodes/{id}/allocations
 *   GET  /api/application/nests/{nestId}/eggs
 *   GET  /api/application/nests/{nestId}/eggs/{eggId}
 *   POST /api/application/servers
 *
 * We intentionally do NOT call server list / power / delete endpoints because
 * the reseller key lacks those permissions.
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

async function request<T>(method: string, pathname: string, body?: unknown, timeoutMs = 20_000): Promise<T> {
  const { panelUrl, apiKey } = getPteroConfig();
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

export interface PteroEgg {
  id: number;
  uuid: string;
  name: string;
  nest: number;
  docker_image: string;
  startup: string;
  description: string | null;
  force_outgoing_ip?: boolean;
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
  const res = await request<{ attributes: PteroEgg }>('GET', `/nests/${nestId}/eggs/${eggId}`);
  return res.attributes;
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
