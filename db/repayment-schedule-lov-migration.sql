-- Migration: Add "Repayment Schedule" to Attachment Type LOV
-- Required for repayment schedule uploads on loan accounts in the payments section.
-- Without this entry, uploads fail with "Invalid attachment type: Repayment Schedule".

INSERT INTO common.lov_t (field_name, value, active_flag)
SELECT 'Attachment Type', 'Repayment Schedule', true
WHERE NOT EXISTS (
    SELECT 1 FROM common.lov_t
    WHERE field_name = 'Attachment Type' AND value = 'Repayment Schedule'
);
