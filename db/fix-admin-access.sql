-- =============================================================================
-- Fix: Admin access for user_id 1 (dharshi) + register employee-deactivation page
-- Date     : 2026-04-25
-- =============================================================================

-- ---------------------------------------------------------------------------
-- STEP 0 — Diagnostic: identify why user 1 has no admin permissions
-- ---------------------------------------------------------------------------

-- 1. Check user_t record for user_id 1
SELECT user_id, user_name, employee_id, active_flag, end_date
FROM   sysadmin.user_t
WHERE  user_id = 1;

-- 2. Check if their employee has active role mappings
SELECT erm.role_map_id, erm.emp_id, erm.role_id, lv.value AS role_name,
       erm.start_date, erm.end_date, erm.active_flag
FROM   hr.emp_role_map_t erm
JOIN   common.lov_t      lv  ON lv.lov_id = erm.role_id AND lv.field_name = 'Role'
JOIN   sysadmin.user_t   ut  ON ut.employee_id = erm.emp_id
WHERE  ut.user_id = 1;


-- 3. Check what permissions user 1 currently has
SELECT form_route, perm_level
FROM   sysadmin.user_permissions_v
WHERE  user_id = 1
ORDER  BY form_route;

-- ---------------------------------------------------------------------------
-- STEP 1 — Register the new Employee Deactivation page in form_t
-- (safe to re-run — ON CONFLICT DO NOTHING)
-- ---------------------------------------------------------------------------

INSERT INTO sysadmin.form_t
  (form_name, form_route, form_desc, form_menu, menu_order, removed_flag, added_date)
VALUES
  ('Employee Deactivation', '/admin/employee-deactivation',
   'End-date and deactivate employee accounts', 'Admin', 4, false, NOW())
ON CONFLICT (form_route) DO NOTHING;

-- ---------------------------------------------------------------------------
-- STEP 2 — Grant admin access to the new page for all roles that have
--          full admin-tab access (Admin, CA)
--          (Inlined — does not depend on _insert_grant helper function)
-- ---------------------------------------------------------------------------

INSERT INTO sysadmin.access_ctrl_mtrx_t
    (role_id, form_id, perm_level, active_flag, start_date, creation_date)
SELECT lv.lov_id, ft.form_id, 'admin', true, CURRENT_DATE, NOW()
FROM   common.lov_t        lv
JOIN   sysadmin.form_t     ft ON ft.form_route = '/admin/employee-deactivation'
WHERE  lv.field_name = 'Role'
  AND  lv.value      IN ('Admin', 'CA')
  AND  lv.active_flag = true
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- STEP 3 — Fix user 1 (dharshi) admin access
--
-- The user_permissions_v view resolves permissions via:
--   user_t.employee_id → emp_role_map_t → access_ctrl_mtrx_t → form_t
--
-- Run the STEP 0 diagnostics first, then use ONE of the fixes below:
-- ---------------------------------------------------------------------------

-- FIX A: If user_t.employee_id is NULL — link user 1 to their employee record.
--        Replace <EMPLOYEE_ID> with the actual employee_id from hr.employee_t.
-- UPDATE sysadmin.user_t
-- SET    employee_id = <EMPLOYEE_ID>
-- WHERE  user_id = 1;

-- FIX B: If the employee has no active role mapping — add/reactivate it.
--        Replace <EMPLOYEE_ID> and <ROLE_LOV_ID> accordingly.
--        (Get role lov_id: SELECT lov_id, value FROM common.lov_t WHERE field_name = 'Role')
-- INSERT INTO hr.emp_role_map_t (emp_id, role_id, start_date, active_flag, created_by, creation_date)
-- VALUES (<EMPLOYEE_ID>, <ROLE_LOV_ID>, CURRENT_DATE, true, 1, NOW())
-- ON CONFLICT DO NOTHING;

-- FIX C: If the role doesn't have admin-tab grants — insert them directly.
--        Replace 'Admin' with the actual role name if different.
-- INSERT INTO sysadmin.access_ctrl_mtrx_t (role_id, form_id, perm_level, active_flag, start_date, creation_date)
-- SELECT lv.lov_id, ft.form_id, 'admin', true, CURRENT_DATE, NOW()
-- FROM   common.lov_t    lv
-- JOIN   sysadmin.form_t ft ON ft.form_route IN (
--     '/admin/signup-approvals', '/admin/lov-management',
--     '/admin/view-report',      '/admin/employee-deactivation'
-- )
-- WHERE  lv.field_name = 'Role' AND lv.value = 'Admin' AND lv.active_flag = true
-- ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- STEP 4 — Verify after applying fix
-- ---------------------------------------------------------------------------

-- Confirm user 1's permissions now include admin routes:
-- SELECT form_route, perm_level
-- FROM   sysadmin.user_permissions_v
-- WHERE  user_id = 1
-- ORDER  BY form_route;
