-- =============================================================================
-- Dashboard RBAC Registration
-- Registers /dashboard in sysadmin.form_t and grants 'view' access to every
-- active role so all authenticated users can reach the dashboard page.
-- Safe to re-run (idempotent).
-- =============================================================================

BEGIN;

-- 1. Register the dashboard form
INSERT INTO sysadmin.form_t
  (form_name, form_route, form_desc, form_menu, menu_order, removed_flag, added_date)
VALUES
  ('Dashboard', '/dashboard', 'Main dashboard — accessible to all authenticated users',
   'Overview', 0, false, NOW())
ON CONFLICT (form_route) DO UPDATE
  SET form_name  = EXCLUDED.form_name,
      form_desc  = EXCLUDED.form_desc,
      form_menu  = EXCLUDED.form_menu,
      menu_order = EXCLUDED.menu_order;

-- 2. Grant 'view' on /dashboard to every active role in lov_t
--    New roles added later will need to run this migration again (or a new one).
INSERT INTO sysadmin.access_ctrl_mtrx_t
  (role_id, form_id, perm_level, active_flag, start_date, creation_date)
SELECT
  lt.lov_id          AS role_id,
  ft.form_id,
  'view'             AS perm_level,
  true               AS active_flag,
  CURRENT_DATE       AS start_date,
  NOW()              AS creation_date
FROM  common.lov_t       lt
CROSS JOIN sysadmin.form_t ft
WHERE lt.field_name = 'Role'
  AND lt.active_flag  = true
  AND ft.form_route   = '/dashboard'
ON CONFLICT DO NOTHING;

COMMIT;
