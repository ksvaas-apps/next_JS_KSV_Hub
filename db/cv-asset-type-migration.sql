-- ============================================================
-- Migration: Add "Commercial Vehicle" Asset Type LOV
-- Migrate existing Vehicle (lov_id=215) assets → Commercial Vehicle
-- "Vehicle" remains in LOV and becomes available in Other Assets
--
-- Scope  : 176 records, 17 clients
-- Date   : 2026-05-20
-- ============================================================

BEGIN;

-- Step 1: Insert new "Commercial Vehicle" LOV entry
INSERT INTO common.lov_t (field_name, value, value_desc,addl_value1, active_flag)
VALUES ('Asset Type', 'Commercial Vehicle', 'Commercial Vehicle', NULL, TRUE)
RETURNING lov_id;

-- Step 2: Migrate existing Vehicle assets to Commercial Vehicle
-- new "Commercial Vehicle" lov_id = 336 (inserted in step 1)
UPDATE party.client_asset_t
SET    asset_type_id = 336   -- new "Commercial Vehicle" lov_id
WHERE  asset_type_id = 215;  -- old "Vehicle" lov_id

-- Step 3: Verify — should show 0 remaining Vehicle assets
--         and 176 Commercial Vehicle assets
SELECT
    l.value          AS asset_type,
    COUNT(a.asset_id) AS record_count
FROM   party.client_asset_t a
JOIN   common.lov_t          l ON l.lov_id = a.asset_type_id
WHERE  l.field_name = 'Asset Type'
  AND  l.value IN ('Vehicle', 'Commercial Vehicle')
GROUP  BY l.value
ORDER  BY l.value;

COMMIT;
