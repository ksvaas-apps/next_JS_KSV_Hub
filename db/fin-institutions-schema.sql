-- =============================================================================
-- Financial Institutions & Branches  (schema: sysadmin)
-- =============================================================================

-- Master table for financial institutions (banks, NBFCs, etc.)
CREATE TABLE IF NOT EXISTS sysadmin.fin_institution_t (
  inst_id         SERIAL        NOT NULL,
  inst_name       VARCHAR(200)  NOT NULL,
  inst_short_name VARCHAR(50)   NOT NULL,
  fin_inst_type   VARCHAR(100)  NOT NULL,
  stmt_email      VARCHAR(255),
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CONSTRAINT fin_institution_t_pkey     PRIMARY KEY (inst_id),
  CONSTRAINT fin_institution_t_name_key UNIQUE (inst_name)
);

-- Branches linked to a financial institution, identified by IFSC code
CREATE TABLE IF NOT EXISTS sysadmin.fin_inst_branch_t (
  branch_id   SERIAL       NOT NULL,
  inst_id     INTEGER      NOT NULL,
  ifsc_code   VARCHAR(11)  NOT NULL,
  branch_name VARCHAR(200) NOT NULL,
  address     TEXT,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT fin_inst_branch_t_pkey      PRIMARY KEY (branch_id),
  CONSTRAINT fin_inst_branch_t_ifsc_key  UNIQUE (ifsc_code),
  CONSTRAINT fin_inst_branch_t_inst_fkey FOREIGN KEY (inst_id)
    REFERENCES sysadmin.fin_institution_t (inst_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fin_inst_branch_inst_id ON sysadmin.fin_inst_branch_t (inst_id);
