import { db, type AdminAuditLog, type UsageEvent } from '@/lib/store';
import { supabase } from '@/lib/supabase';

export async function recordUsageEvent(input: {
  shopId?: string | null;
  channel: UsageEvent['channel'];
  status: UsageEvent['status'];
  latencyMs?: number;
  detail?: string | null;
}) {
  const event: UsageEvent = {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    shop_id: input.shopId ?? null,
    channel: input.channel,
    status: input.status,
    latency_ms: Math.max(0, Math.round(input.latencyMs ?? 0)),
    detail: input.detail ? String(input.detail).slice(0, 240) : null,
    created_at: new Date().toISOString(),
  };

  db.usageEvents.unshift(event);
  if (db.usageEvents.length > 1000) {
    db.usageEvents.length = 1000;
  }

  if (supabase) {
    try {
      await supabase.from('usage_events').insert({
        shop_id: event.shop_id,
        channel: event.channel,
        status: event.status,
        latency_ms: event.latency_ms,
        detail: event.detail,
        created_at: event.created_at,
      });
    } catch {
      // Never block user-facing requests if telemetry table migration is pending.
    }
  }
}

export async function recordAdminAudit(input: {
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
}) {
  const entry: AdminAuditLog = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    admin_email: input.adminEmail,
    action: input.action,
    target_type: input.targetType,
    target_id: input.targetId,
    details: input.details ?? {},
    created_at: new Date().toISOString(),
  };

  db.adminAuditLogs.unshift(entry);
  if (db.adminAuditLogs.length > 500) {
    db.adminAuditLogs.length = 500;
  }

  if (supabase) {
    try {
      await supabase.from('admin_audit_logs').insert({
        admin_email: entry.admin_email,
        action: entry.action,
        target_type: entry.target_type,
        target_id: entry.target_id,
        details: entry.details,
        created_at: entry.created_at,
      });
    } catch {
      // Keep runtime audit log intact if admin_audit_logs table is pending migration.
    }
  }
}
