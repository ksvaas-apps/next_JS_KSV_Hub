-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Add hsn_required_flag to reg_typ_t
-- Date: 2026-05-16
-- Purpose:
--   1. Capture whether HSN is required per GST registration (party.reg_typ_t)
--   2. Carry that flag forward into inv_processing.inv_group_t (hsn_flag column
--      already exists in that table — populated at upload time)
-- ─────────────────────────────────────────────────────────────────────────────

-- Add column to party.reg_typ_t
ALTER TABLE party.reg_typ_t
  ADD COLUMN IF NOT EXISTS hsn_required_flag boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN party.reg_typ_t.hsn_required_flag
  IS 'Indicates whether HSN codes are required for invoices under this GST registration.';
