-- =============================================================================
-- Employee Photo & Resume Upload Support
-- - Extends hr.emp_change_request_t section CHECK to include 'documents'
--   (non-privileged employees submit photo/resume for admin approval)
-- - Ensures Photo and Resume attachment types exist in common.lov_t
-- - Approved photo/resume is tracked via approved_flag=true on common.attachment_t,
--       not copied to employee_t.
-- =============================================================================

BEGIN;

-- 1. Extend section CHECK constraint on hr.emp_change_request_t
ALTER TABLE hr.emp_change_request_t
  DROP CONSTRAINT IF EXISTS emp_change_request_t_section_check;

ALTER TABLE hr.emp_change_request_t
  ADD CONSTRAINT emp_change_request_t_section_check
  CHECK (section IN ('profile', 'contact', 'address', 'qualification', 'documents'));

-- 2. Ensure Photo and Resume attachment types exist in LOV
INSERT INTO common.lov_t (field_name, value, active_flag, creation_date, created_by)
VALUES
  ('Attachment Type', 'Photo',  true, NOW(), 1),
  ('Attachment Type', 'Resume', true, NOW(), 1)
ON CONFLICT DO NOTHING;

COMMIT;
