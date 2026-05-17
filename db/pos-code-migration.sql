-- ============================================================
-- Migration: Create inv_processing.pos_code_t (POS/State master)
-- and add FK constraints on invoice_t state columns
-- ============================================================

-- ── 1. Create table ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inv_processing.pos_code_t (
    pos_code          VARCHAR(2)    NOT NULL,
    pos_name          VARCHAR(100)  NOT NULL,
    union_territory   BOOLEAN       NOT NULL DEFAULT FALSE,
    start_date        DATE DEFAULT CURRENT_DATE,
    end_date          DATE,
    created_by        INTEGER,
    created_at        TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_by        INTEGER,
    updated_at        TIMESTAMP WITH TIME ZONE,
    CONSTRAINT pk_pos_code_t PRIMARY KEY (pos_code)
);

COMMENT ON TABLE  inv_processing.pos_code_t                IS 'GST Place of Supply (State/UT) master';
COMMENT ON COLUMN inv_processing.pos_code_t.pos_code       IS 'Two-digit GST state code (e.g. 07 = Delhi)';
COMMENT ON COLUMN inv_processing.pos_code_t.pos_name       IS 'State or Union Territory name';
COMMENT ON COLUMN inv_processing.pos_code_t.union_territory IS 'TRUE if Union Territory, FALSE if State';
COMMENT ON COLUMN inv_processing.pos_code_t.start_date     IS 'Date from which this code is effective';
COMMENT ON COLUMN inv_processing.pos_code_t.end_date       IS 'Date until which this code is effective (NULL = still active)';


-- ── 2. Seed data (source: GST POS code list) ─────────────────
INSERT INTO inv_processing.pos_code_t
    (pos_code, pos_name, union_territory)
VALUES
    ('35', 'Andaman and Nicobar Islands',                       TRUE ),
    ('37', 'Andhra Pradesh',                                    FALSE),
    ('12', 'Arunachal Pradesh',                                 FALSE),
    ('18', 'Assam',                                             FALSE),
    ('10', 'Bihar',                                             FALSE),
    ('99', 'CBIC',                                              FALSE),
    ('04', 'Chandigarh',                                        TRUE ),
    ('22', 'Chhattisgarh',                                      FALSE),
    ('26', 'Dadra and Nagar Haveli and Daman and Diu',          TRUE ),
    ('25', 'Daman and Diu',                                     TRUE ),
    ('07', 'Delhi',                                             FALSE),
    ('30', 'Goa',                                               FALSE),
    ('24', 'Gujarat',                                           FALSE),
    ('06', 'Haryana',                                           FALSE),
    ('02', 'Himachal Pradesh',                                  FALSE),
    ('01', 'Jammu and Kashmir',                                 FALSE),
    ('20', 'Jharkhand',                                         FALSE),
    ('29', 'Karnataka',                                         FALSE),
    ('32', 'Kerala',                                            FALSE),
    ('38', 'Ladakh',                                            TRUE ),
    ('31', 'Lakshadweep',                                       TRUE ),
    ('23', 'Madhya Pradesh',                                    FALSE),
    ('27', 'Maharashtra',                                       FALSE),
    ('14', 'Manipur',                                           FALSE),
    ('17', 'Meghalaya',                                         FALSE),
    ('15', 'Mizoram',                                           FALSE),
    ('13', 'Nagaland',                                          FALSE),
    ('21', 'Odisha',                                            FALSE),
    ('97', 'Other Territory',                                   FALSE),
    ('34', 'Puducherry',                                        FALSE),
    ('03', 'Punjab',                                            FALSE),
    ('08', 'Rajasthan',                                         FALSE),
    ('11', 'Sikkim',                                            FALSE),
    ('33', 'Tamil Nadu',                                        FALSE),
    ('36', 'Telangana',                                         FALSE),
    ('16', 'Tripura',                                           FALSE),
    ('09', 'Uttar Pradesh',                                     FALSE),
    ('05', 'Uttarakhand',                                       FALSE),
    ('19', 'West Bengal',                                       FALSE)
ON CONFLICT (pos_code) DO UPDATE
    SET pos_name        = EXCLUDED.pos_name,
        union_territory = EXCLUDED.union_territory;


-- ── 3. Add FK constraints on invoice_t ───────────────────────
-- Columns supplier_pos_code and buyer_pos_code reference the
-- new master table.  Use DEFERRABLE so bulk inserts can set the
-- codes and they are validated at commit time.

ALTER TABLE inv_processing.invoice_t
    ADD CONSTRAINT fk_invoice_supplier_pos_code
        FOREIGN KEY (supplier_pos_code)
        REFERENCES inv_processing.pos_code_t (pos_code)
        ON UPDATE CASCADE ON DELETE RESTRICT
        DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE inv_processing.invoice_t
    ADD CONSTRAINT fk_invoice_buyer_pos_code
        FOREIGN KEY (buyer_pos_code)
        REFERENCES inv_processing.pos_code_t (pos_code)
        ON UPDATE CASCADE ON DELETE RESTRICT
        DEFERRABLE INITIALLY DEFERRED;

-- ── 4. Recommended index (optional) ──────────────────────────
CREATE INDEX IF NOT EXISTS idx_pos_code_t_pos_name
    ON inv_processing.pos_code_t (pos_name);
