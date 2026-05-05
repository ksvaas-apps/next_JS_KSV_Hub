-- =============================================================================
-- Asset Sale Receipt Table  (schema: party)
-- Records how proceeds from asset sales were received. test
-- Receipt modes: CASH or EFT.
-- For EFT the amount is received either:
--   (a) into a known client account  → account_id FK to fins.account_t
--   (b) into a third-party account   → other_account_no / other_ifsc_code /
--                                       other_person_name / other_person_mobile
-- Exactly one of (a) or (b) should be populated for EFT receipts.
--
-- Run ONCE against your PostgreSQL database.
-- =============================================================================

CREATE TABLE IF NOT EXISTS party.asset_sale_receipt_t (
  receipt_id          SERIAL        PRIMARY KEY,
  asset_id            INTEGER       NOT NULL REFERENCES party.client_asset_t(asset_id),
  receipt_date        DATE          NOT NULL,
  receipt_mode        VARCHAR(10)   NOT NULL CHECK (receipt_mode IN ('CASH', 'EFT')),
  amount              NUMERIC(15,2) NOT NULL,

  -- EFT: common field
  ref_no              VARCHAR(100),

  -- (a) Known client account: bank → branch → account filter chain
  ins_id              INTEGER       REFERENCES fins.fin_ins_t(ins_id),
  ins_branch_id       INTEGER       REFERENCES fins.fin_ins_branch_t(ins_branch_id),
  account_id          INTEGER       REFERENCES fins.account_t(account_id),

  -- (b) Other person's account (mutually exclusive with account_id)
  other_account_no    VARCHAR(100),
  other_ifsc_code     VARCHAR(20),
  other_person_name   VARCHAR(200),
  other_person_mobile VARCHAR(20),

  active_flag         BOOLEAN       NOT NULL DEFAULT TRUE,
  created_by          INTEGER,
  created_at          TIMESTAMP,
  updated_by          INTEGER,
  updated_at          TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_asset_sale_receipt_asset
  ON party.asset_sale_receipt_t(asset_id);

COMMENT ON TABLE party.asset_sale_receipt_t IS
  'Records how sale proceeds were received for sold assets. '
  'receipt_mode: CASH or EFT. ref_no is the UTR/transaction reference. '
  'For Own Account (a): ins_id/ins_branch_id/account_id link to client account chain. '
  'For Other Person (b): other_* columns capture the third-party account details.';
