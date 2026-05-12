-- =============================================================================
-- RBAC: Admin Dashboard page
-- Date     : 2026-05-09
-- Depends  : rbac-migration.sql already applied
-- Safe to  : re-run (all statements are idempotent)
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Register the form
-- ---------------------------------------------------------------------------

INSERT INTO sysadmin.form_t
  (form_name,          form_route,          form_desc,                                  form_menu, menu_order, removed_flag, added_date)
VALUES
  ('Admin Dashboard',  '/admin/dashboard',  'Platform-wide admin overview dashboard',   'Admin',   0,          false,        NOW())
ON CONFLICT (form_route) DO UPDATE
  SET form_name    = EXCLUDED.form_name,
      form_desc    = EXCLUDED.form_desc,
      form_menu    = EXCLUDED.form_menu,
      menu_order   = EXCLUDED.menu_order;

-- ---------------------------------------------------------------------------
-- 2. Helper function (identical pattern to other migration files)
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
--    Admin & CA      → admin  (full access)
--    Team Lead       → view   (read-only overview; no admin actions)
--    Audit Manager   → view   (read-only overview)
-- ---------------------------------------------------------------------------

DO $$ BEGIN
    PERFORM sysadmin._insert_grant('Admin',         '/admin/dashboard', 'admin');
    PERFORM sysadmin._insert_grant('CA',            '/admin/dashboard', 'admin');
    PERFORM sysadmin._insert_grant('Team Lead',     '/admin/dashboard', 'view');
    PERFORM sysadmin._insert_grant('Audit Manager', '/admin/dashboard', 'view');
END $$;

-- ---------------------------------------------------------------------------
-- 4. Cleanup helper
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS sysadmin._insert_grant(TEXT, TEXT, TEXT);

COMMIT;
