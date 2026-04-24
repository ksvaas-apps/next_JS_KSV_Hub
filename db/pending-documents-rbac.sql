-- =============================================================================
-- Incremental RBAC: GST Pending Documents page
-- Date     : 2026-04-24
-- Run on   : databases that already have the rbac-migration.sql applied.
-- Safe to  : re-run (all statements are idempotent).
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Register the form
-- ---------------------------------------------------------------------------

INSERT INTO sysadmin.form_t
  (form_name,            form_route,                form_desc,                                   form_menu,  menu_order, removed_flag, added_date)
VALUES
  ('Pending Documents',  '/gst/pending-documents',  'GST pending document follow-up tracker',    'GST',      5,          false,        NOW())
ON CONFLICT (form_route) DO UPDATE
  SET form_name   = EXCLUDED.form_name,
      form_desc   = EXCLUDED.form_desc,
      form_menu   = EXCLUDED.form_menu,
      menu_order  = EXCLUDED.menu_order;

-- ---------------------------------------------------------------------------
-- 2. Helper (recreate locally — dropped at end of original migration)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION sysadmin._insert_grant(
    p_role_value   TEXT,
    p_form_route   TEXT,
    p_perm_level   TEXT
) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_role_id  INTEGER;
    v_form_id  INTEGER;
BEGIN
    SELECT lov_id INTO v_role_id
    FROM   common.lov_t
    WHERE  field_name  = 'Role'
      AND  value       = p_role_value
      AND  active_flag = true
    LIMIT 1;

    IF v_role_id IS NULL THEN
        RAISE NOTICE 'Skipping grant: role "%" not found in common.lov_t', p_role_value;
        RETURN;
    END IF;

    SELECT form_id INTO v_form_id
    FROM   sysadmin.form_t
    WHERE  form_route = p_form_route
    LIMIT 1;

    IF v_form_id IS NULL THEN
        RAISE NOTICE 'Skipping grant: form route "%" not found in sysadmin.form_t', p_form_route;
        RETURN;
    END IF;

    INSERT INTO sysadmin.access_ctrl_mtrx_t
        (role_id, form_id, perm_level, active_flag, start_date, creation_date)
    VALUES
        (v_role_id, v_form_id, p_perm_level, true, CURRENT_DATE, NOW())
    ON CONFLICT DO NOTHING;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Access grants
-- ---------------------------------------------------------------------------

DO $$ BEGIN
    -- Admin — full admin access
    PERFORM sysadmin._insert_grant('Admin',                '/gst/pending-documents', 'admin');

    -- CA — full admin access
    PERFORM sysadmin._insert_grant('CA',                   '/gst/pending-documents', 'admin');

    -- Audit Manager — full admin access
    PERFORM sysadmin._insert_grant('Audit Manager',        '/gst/pending-documents', 'admin');

    -- Team Lead — full admin access
    PERFORM sysadmin._insert_grant('Team Lead',            '/gst/pending-documents', 'admin');

    -- Relationship Manager — edit access
    PERFORM sysadmin._insert_grant('Relationship Manager', '/gst/pending-documents', 'edit');
END $$;

-- ---------------------------------------------------------------------------
-- 4. Cleanup helper
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS sysadmin._insert_grant(TEXT, TEXT, TEXT);

-- ---------------------------------------------------------------------------
-- 5. Verify
-- ---------------------------------------------------------------------------

DO $$
DECLARE
    v_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_count
    FROM   sysadmin.access_ctrl_mtrx_t acm
    JOIN   sysadmin.form_t ft ON ft.form_id = acm.form_id
    WHERE  ft.form_route = '/gst/pending-documents'
      AND  acm.active_flag = true;
    RAISE NOTICE '=== pending-documents grants inserted: % rows ===', v_count;
END $$;

COMMIT;
