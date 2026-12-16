import type { Lang, TicketCategory } from './constants';
export type { Lang, TicketCategory };

export type UserRole = 'user' | 'admin';

export interface SessionUser {
  id: number;
  username: string;
  email: string;
  discordId: string | null;
  avatarUrl: string | null;
  role: UserRole;
  language: Lang;
  xoinBalance: number;
  maxSlots: number;
  usedSlots: number;
  availableSlots: number | 'unlimited';
  streakDays: number;
  completedCycles: number;
  lastClaimDate: string | null;
  referralCode: string;
  referredByUserId: number | null;
  pteroUserId: number | null;
  pteroUsername: string | null;
  pteroEmail: string | null;
  pteroPassword: string | null;
  pteroClientApiKeySet: boolean;
  isBanned: boolean;
  flagReason: string | null;
  createdAt: string;
}

export interface Announcement {
  id: number;
  titleId: string;
  titleEn: string;
  contentId: string;
  contentEn: string;
  isActive: boolean;
  createdAt: string;
}

export interface EggMapping {
  id: number;
  label: string;
  pteroEggId: number;
  pteroNestId: number;
  dockerImage: string | null;
  startupCmd: string | null;
  /** Optional env overrides for the egg's variables, e.g. {"CMD_RUN":"node index.js"}. */
  envJson: Record<string, string> | null;
  descriptionId: string;
  descriptionEn: string;
  isActive: boolean;
  sortOrder: number;
}

export interface Deployment {
  id: number;
  userId: number;
  serverName: string;
  runtimeLabel: string;
  pteroEggId: number;
  pteroServerId: number | null;
  pteroIdentifier: string | null;
  nodeId: number;
  nodeName: string;
  allocationId: number;
  allocationIp: string;
  allocationPort: number;
  memoryMb: number;
  cpuPercent: number;
  diskMb: number;
  createdAt: string;
  deletedAt?: string | null;
  /** Optional join for admin view */
  username?: string;
}

export interface ReferralRow {
  id: number;
  referrerUserId: number;
  referredUserId: number;
  referredUsername: string;
  referredEmailMasked: string;
  status: 'valid' | 'flagged' | 'pending';
  xoinAwarded: number;
  reason: string | null;
  createdAt: string;
}

export interface ReferralStats {
  totalClicks: number;
  totalReferrals: number;
  validReferrals: number;
  flaggedReferrals: number;
  pendingReferrals: number;
  totalXoinEarned: number;
  referrals: ReferralRow[];
  recentClicks: { id: number; visitorIp: string; createdAt: string }[];
}

export interface TicketAttachment {
  id: string;
  url: string;
  name: string;
  size: number;
  mime: string;
}

export interface TicketMessage {
  id: number;
  ticketId: number;
  senderUserId: number | null;
  senderUsername: string;
  senderRole: UserRole | 'system';
  body: string;
  attachments: TicketAttachment[];
  createdAt: string;
}

export interface Ticket {
  id: number;
  userId: number;
  username: string;
  subject: string;
  status: 'open' | 'closed';
  category?: TicketCategory;
  lastMessagePreview?: string;
  messageCount?: number;
  updatedAt: string;
  createdAt: string;
}

export interface TicketDetail extends Ticket {
  messages: TicketMessage[];
}

export interface DailyClaimState {
  claimedToday: boolean;
  streakDays: number;
  completedCycles: number;
  cyclePercent: number;
  nextReward: number;
  /** Day (1..7) that the next claim will occupy within the current cycle. */
  nextDay: number;
  /** Day (1..7) claimed today, if claimedToday. */
  claimedDay: number | null;
  secondsUntilReset: number;
  lastClaimDate: string | null;
  baseReward: number;
  cycleRewards: number[];
  stepPercent: number;
  maxPercent: number;
}

export interface DailyClaimResult {
  awarded: number;
  xoinBalance: number;
  streakDays: number;
  completedCycles: number;
  claimedDay: number;
  cycleBroken: boolean;
}

export interface DashboardOverview {
  user: SessionUser;
  announcements: Announcement[];
  daily: DailyClaimState;
  deployments: Deployment[];
  metrics: {
    activeServers: number;
    online: boolean;
  };
}

export interface LandingStats {
  totalUsers: number;
  totalDeployments: number;
  totalReferrals: number;
  online: boolean;
}

export interface AdminUserRow extends SessionUser {
  lastIp: string | null;
  deviceFingerprint: string | null;
  deploymentsCount: number;
}

export interface AdminUserDetail {
  user: AdminUserRow;
  deployments: Deployment[];
  referrals: ReferralRow[];
  fingerprintLogs: FingerprintLogRow[];
  ticketsCount: number;
}

export interface FingerprintLogRow {
  id: number;
  userId: number | null;
  username?: string | null;
  eventType: string;
  ipAddress: string | null;
  deviceFingerprint: string | null;
  riskScore: number;
  notes: string | null;
  createdAt: string;
}

export interface ServersPayload {
  nodeName: string;
  eggId: number;
  nestId: number;
}

export interface ApiError {
  error: string;
  code: string;
  messageId?: string;
  messageEn?: string;
}

export interface CreateServerPayload {
  serverName: string;
  eggMappingId: number;
  nodeId?: number;
}

export interface CreateTicketPayload {
  subject: string;
  category: TicketCategory;
  body: string;
  attachments: TicketAttachment[];
}

export interface WsTicketEvent {
  type: 'message' | 'ticket_update' | 'subscribed' | 'pong' | 'error';
  ticketId?: number;
  message?: TicketMessage;
  ticket?: Ticket;
}
