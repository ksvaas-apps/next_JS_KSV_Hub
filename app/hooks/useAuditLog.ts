"use client";

/**
 * useAuditLog — tracks field-level changes for any form and writes to
 * sysadmin.proc_audit_log_t.  Fields that are tracked are configured in the
 * Proc Audit Field Config admin page (sysadmin.proc_audit_field_config_t).
 *
 * ── Usage ─────────────────────────────────────────────────────────────────────
 *
 *   import { useAuditLog } from "@/app/hooks/useAuditLog";
 *
 *   // Inside your component:
 *   const { snapshot, commit } = useAuditLog();
 *
 *   // 1. When you open/load a record for editing, capture the "before" state:
 *   snapshot(record.id, record);
 *
 *   // 2. After saving successfully, write the audit log:
 *   await commit(record.id, savedRecord);
 *
 * The object passed to snapshot/commit should be keyed by the field_id values
 * configured in sysadmin.form_field_t (= field_name in proc_audit_field_config_t).
 * You can pass the full form state — only configured, active fields are logged.
 *
 * Errors are silently swallowed — audit tracking must never break the main flow.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useSecureSession } from "@/app/hooks/useSecureSession";
import { gql } from "@/app/lib/gql";

// ── Internal types ────────────────────────────────────────────────────────────

interface AuditField {
  field_name: string;    // = field_id from form_field_t  (the key in your form state)
  display_label: string; // human-readable label from proc_audit_field_config_t
}

// ── GQL queries ───────────────────────────────────────────────────────────────

const Q_FORM_ID = `query AuditLog_FormId($route: String!) {
  sysadmin_form_t(
    where: { form_route: { _eq: $route }, removed_flag: { _eq: false } }
    limit: 1
  ) {
    form_id
  }
}`;

const Q_AUDIT_FIELDS = `query AuditLog_Fields($formId: Int!) {
  sysadmin_proc_audit_field_config_t(
    where: { form_id: { _eq: $formId }, active_flag: { _eq: true } }
    order_by: { sort_order: asc }
  ) {
    field_name
    display_label
  }
}`;

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useAuditLog(formRouteOverride?: string) {
  const { status } = useSecureSession();

  const [formId, setFormId]   = useState<number | null>(null);
  const [fields, setFields]   = useState<AuditField[]>([]);
  const [isReady, setIsReady] = useState(false);

  // Map<recordId → old values for tracked fields captured at snapshot time>
  const snapshots = useRef<Map<string, Record<string, unknown>>>(new Map());

  // Groups all changes from one editing session together in the log viewer
  const sessionRef = useRef<string>(
    `ses_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );

  // ── Load audit config for this page ────────────────────────────────────────

  useEffect(() => {
    if (status !== "authenticated") return;

    const route =
      formRouteOverride ??
      (typeof window !== "undefined" ? window.location.pathname : "");
    if (!route) return;

    let cancelled = false;

    (async () => {
      try {
        const formRes = (await gql(Q_FORM_ID, { route })) as {
          sysadmin_form_t: { form_id: number }[];
        };
        const id = formRes.sysadmin_form_t?.[0]?.form_id;
        if (!id || cancelled) return;

        setFormId(id);

        const fieldsRes = (await gql(Q_AUDIT_FIELDS, { formId: id })) as {
          sysadmin_proc_audit_field_config_t: AuditField[];
        };
        if (cancelled) return;

        setFields(fieldsRes.sysadmin_proc_audit_field_config_t ?? []);
        setIsReady(true);
      } catch {
        // Silently ignore — audit tracking is non-critical
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [status, formRouteOverride]);

  // ── snapshot ──────────────────────────────────────────────────────────────
  // Call this when the record is loaded / opened for editing.

  const snapshot = useCallback(
    (recordId: string | number, values: Record<string, unknown>) => {
      if (!isReady || fields.length === 0) return;
      const old: Record<string, unknown> = {};
      fields.forEach(({ field_name }) => {
        old[field_name] = values[field_name] ?? null;
      });
      snapshots.current.set(String(recordId), old);
    },
    [isReady, fields]
  );

  // ── commit ────────────────────────────────────────────────────────────────
  // Call this AFTER a successful save.  Diffs against the snapshot and writes
  // a log row for every changed tracked field.

  const commit = useCallback(
    async (recordId: string | number, newValues: Record<string, unknown>) => {
      if (!formId || fields.length === 0) return;

      const key = String(recordId);
      const old = snapshots.current.get(key) ?? {};

      const changes = fields
        .map(({ field_name }) => ({
          field_name,
          old_value: old[field_name] == null ? "" : String(old[field_name]),
          new_value: newValues[field_name] == null ? "" : String(newValues[field_name]),
        }))
        .filter((c) => c.old_value !== c.new_value);

      if (changes.length === 0) return;

      try {
        await fetch("/api/audit-log", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            form_id: formId,
            record_id: key,
            changes,
            session_ref: sessionRef.current,
          }),
        });
        // Clear snapshot after a successful commit
        snapshots.current.delete(key);
      } catch {
        // Silently ignore — must not break the main save flow
      }
    },
    [formId, fields]
  );

  return {
    /** True once audit config has loaded for this page. */
    isReady,
    /** Capture "before" state for a record. Call when loading a record to edit. */
    snapshot,
    /** Diff + write audit log after a successful save. */
    commit,
    /** The tracked fields configured for this page (for debugging / display). */
    trackedFields: fields,
  };
}
