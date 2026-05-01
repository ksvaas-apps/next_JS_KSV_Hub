-- =============================================================================
-- Incremental RBAC: Role Assignment Management + Form Access Management pages
-- Date     : 2026-05-01
-- Run on   : databases that already have the rbac-migration.sql applied.
-- Safe to  : re-run (all statements are idempotent).
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Register the forms
-- ---------------------------------------------------------------------------

INSERT INTO sysadmin.form_t
  (form_name,                   form_route,                  form_desc,                                      form_menu,  menu_order, removed_flag, added_date)
VALUES
  ('Role Assignment',           '/admin/role-assignment',    'Manage employee role assignments',              'Admin',    5,          false,        NOW()),
  ('Form Access Management',    '/admin/form-access',        'Manage role-level access to application forms', 'Admin',    6,          false,        NOW())
ON CONFLICT (form_route) DO UPDATE
  SET form_name   = EXCLUDED.form_name,
      form_desc   = EXCLUDED.form_desc,
      form_menu   = EXCLUDED.form_menu,
      menu_order  = EXCLUDED.menu_order;

-- ---------------------------------------------------------------------------
-- 2. Helper (recreate locally — dropped at end)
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
    -- Role Assignment page: Admin and CA only
    PERFORM sysadmin._insert_grant('Admin', '/admin/role-assignment',  'admin');
    PERFORM sysadmin._insert_grant('CA',    '/admin/role-assignment',  'admin');

    -- Form Access Management page: Admin and CA only
    PERFORM sysadmin._insert_grant('Admin', '/admin/form-access',  'admin');
    PERFORM sysadmin._insert_grant('CA',    '/admin/form-access',  'admin');
END $$;

-- ---------------------------------------------------------------------------
-- 4. Cleanup helper
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS sysadmin._insert_grant(TEXT, TEXT, TEXT);

-- ---------------------------------------------------------------------------
-- 5. Fix user_permissions_v: hierarchy-aware perm_level aggregation
--    (was: MAX(perm_level::text) — alphabetical, so 'view' > 'edit' > 'admin')
--    (now: rank-based MAX so 'admin' always wins over 'edit' over 'view')
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW sysadmin.user_permissions_v AS
SELECT
    ut.user_id,
    ut.employee_id,
    ft.form_id,
    ft.form_route,
    ft.form_name,
    ft.form_menu,
    ft.menu_order,
    -- Numeric rank → take highest → map back to label
    CASE MAX(
        CASE acm.perm_level
            WHEN 'admin' THEN 3
            WHEN 'edit'  THEN 2
            WHEN 'view'  THEN 1
            ELSE 0
        END
    )
        WHEN 3 THEN 'admin'
        WHEN 2 THEN 'edit'
        ELSE        'view'
    END AS perm_level

FROM sysadmin.user_t ut

-- Active role assignments (respects start_date / end_date)
JOIN hr.emp_role_map_t erm
    ON  erm.emp_id      = ut.employee_id
    AND erm.active_flag = TRUE
    AND (erm.start_date IS NULL OR erm.start_date <= CURRENT_DATE)
    AND (erm.end_date   IS NULL OR erm.end_date   >= CURRENT_DATE)

-- Active form-access grants for those roles (respects start_date / end_date)
JOIN sysadmin.access_ctrl_mtrx_t acm
    ON  acm.role_id     = erm.role_id
    AND acm.active_flag = TRUE
    AND (acm.start_date IS NULL OR acm.start_date <= CURRENT_DATE)
    AND (acm.end_date   IS NULL OR acm.end_date   >= CURRENT_DATE)

-- The form being protected
JOIN sysadmin.form_t ft
    ON  ft.form_id      = acm.form_id
    AND (ft.removed_flag IS NULL OR ft.removed_flag = FALSE)

WHERE ut.active_flag = TRUE
  AND (ut.end_date IS NULL OR ut.end_date >= CURRENT_DATE)

GROUP BY
    ut.user_id,
    ut.employee_id,
    ft.form_id,
    ft.form_route,
    ft.form_name,
    ft.form_menu,
    ft.menu_order;

-- ---------------------------------------------------------------------------
-- 6. Verify
-- ---------------------------------------------------------------------------

DO $$
DECLARE
    v_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_count
    FROM   sysadmin.access_ctrl_mtrx_t acm
    JOIN   sysadmin.form_t ft ON ft.form_id = acm.form_id
    WHERE  ft.form_route IN ('/admin/role-assignment', '/admin/form-access')
      AND  acm.active_flag = true;
    RAISE NOTICE '=== [6] role-assignment + form-access grants inserted: % rows (expect 4) ===', v_count;
END $$;

COMMIT;
