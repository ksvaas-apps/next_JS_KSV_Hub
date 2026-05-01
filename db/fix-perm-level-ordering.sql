-- Fix user_permissions_v: replace alphabetical MAX(perm_level) with
-- hierarchy-aware aggregation so the HIGHEST privilege wins when the
-- same form is reachable via multiple roles.
--
-- Privilege order: view(1) < edit(2) < admin(3)
-- Before fix: MAX('admin','view') = 'view' (alphabetical — wrong!)
-- After  fix: MAX('admin','view') = 'admin' (by numeric rank — correct)
--
-- Everything else in the view is unchanged and already correct:
--   • Multiple roles are unioned via the emp_role_map_t join
--   • emp_role_map_t  filtered by: active_flag, start_date <= TODAY, end_date >= TODAY
--   • access_ctrl_mtrx_t filtered by: active_flag, start_date <= TODAY, end_date >= TODAY
--   • user_t           filtered by: active_flag, end_date >= TODAY

CREATE OR REPLACE VIEW sysadmin.user_permissions_v AS
SELECT
    ut.user_id,
    ut.employee_id,
    ft.form_id,
    ft.form_route,
    ft.form_name,
    ft.form_menu,
    ft.menu_order,
    -- Map each perm_level to a numeric rank, take the highest, then map back.
    -- This ensures 'admin' wins over 'edit' wins over 'view' when a user has
    -- multiple roles that grant different levels to the same form.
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

-- Active role assignments for this user's employee record
JOIN hr.emp_role_map_t erm
    ON  erm.emp_id      = ut.employee_id
    AND erm.active_flag = TRUE
    AND (erm.start_date IS NULL OR erm.start_date <= CURRENT_DATE)
    AND (erm.end_date   IS NULL OR erm.end_date   >= CURRENT_DATE)

-- Active form-access grants for those roles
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
