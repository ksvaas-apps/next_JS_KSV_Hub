-- Migration: Set addl_value1 display labels for Document Required LOV entries
-- Purpose : Tab labels on the Client Requirements page will use addl_value1 as
--           the display name, falling back to value when addl_value1 is blank.
-- Table   : common.lov_t
-- Logic   : All entries start with "List of " / "List Of " (8 chars).
--           SUBSTRING(value, 9) strips the prefix and stores the remainder.

-- Preview (run before updating):
-- SELECT lov_id, value, SUBSTRING(value, 9) AS display_label
-- FROM   common.lov_t
-- WHERE  field_name = 'Document Required'
-- AND    value LIKE 'List%';

UPDATE common.lov_t
SET    addl_value1 = SUBSTRING(value, 9)
WHERE  field_name  = 'Document Required'
AND    value       LIKE 'List%';

    select * from common.lov_t
    where field_name = 'Document Required'

    Secured Loans


    UPDATE common.lov_t
SET    addl_value1 = 'Secured Loans'
WHERE  field_name  = 'Document Required'
AND    value       LIKE 'List of Loans /OD/CC';