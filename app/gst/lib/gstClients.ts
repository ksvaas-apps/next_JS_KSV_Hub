"use client";

import { useState, useEffect } from "react";
import { gql } from "@/app/lib/gql";

// ─── Shared type ──────────────────────────────────────────────────────────────

export interface GstClient {
  client_id: number;
  trade_name: string;
  group_id: number;
  reg_nos: { reg_typ_id: number; reg_no: string; hsn_required_flag: boolean }[];
}

// ─── Queries ──────────────────────────────────────────────────────────────────

const QUERY_ACTIVE = `
  query gst_clients_active {
    party_client_t(where: {
      _and: [
        { active_flag: { _eq: true } }
        { start_date: { _lte: "now()" } }
        { _or: [{ end_date: { _gte: "now()" } }, { end_date: { _is_null: true } }] }
        { sub_services_ts: { _and: [
          { active_flag: { _eq: true } }
          { start_date: { _lte: "now()" } }
          { _or: [{ end_date: { _gte: "now()" } }, { end_date: { _is_null: true } }] }
          { lov_t: { value: { _eq: "GST Filing" }, active_flag: { _eq: true } } }
        ] } }
        { reg_typ_ts: { _and: [
          { active_flag: { _eq: true } }
          { start_date: { _lte: "now()" } }
          { _or: [{ end_date: { _gte: "now()" } }, { end_date: { _is_null: true } }] }
          { lov_t: { value: { _eq: "GST" }, active_flag: { _eq: true } } }
        ] } }
      ]
      is_register: { _eq: true }
    }
    order_by: [{ trade_name: asc }]) {
      client_id trade_name group_id
      reg_typ_ts(where: { lov_t: { value: { _eq: "GST" } } }) { reg_typ_id reg_no hsn_required_flag }
    }
  }
`;

const QUERY_ALL = `
  query gst_clients_all {
    party_client_t(where: {
      is_register: { _eq: true }
      reg_typ_ts: { lov_t: { value: { _eq: "GST" } } }
    }
    order_by: [{ trade_name: asc }]) {
      client_id trade_name group_id
      reg_typ_ts(where: { lov_t: { value: { _eq: "GST" } } }) { reg_typ_id reg_no hsn_required_flag }
    }
  }
`;

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * Fetches GST clients (with GSTN reg_nos).
 * By default returns only active parties (active GST Registration + active GST Filing service).
 * When `includeInactive` is toggled on, returns all registered clients that have any GST reg.
 */
export function useGstClients(sessionStatus: string) {
  const [clients, setClients] = useState<GstClient[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    let cancelled = false;
    setClientsLoading(true);
    gql(includeInactive ? QUERY_ALL : QUERY_ACTIVE)
      .then((data: any) => {
        if (cancelled) return;
        setClients(
          (data?.party_client_t ?? []).map((r: any) => ({
            client_id:  r.client_id,
            trade_name: r.trade_name ?? "—",
            group_id:   r.group_id ?? 0,
            reg_nos:    r.reg_typ_ts ?? [],
          }))
        );
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setClientsLoading(false); });
    return () => { cancelled = true; };
  }, [sessionStatus, includeInactive]);

  return { clients, clientsLoading, includeInactive, setIncludeInactive };
}
