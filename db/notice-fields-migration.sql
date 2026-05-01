-- Migration: Add notice_ref_no, notice_date, next_hearing_date to common_notice_t
-- Run date: 2026-05-01

ALTER TABLE common_notice_t
  ADD COLUMN IF NOT EXISTS notice_ref_no     TEXT        NULL,
  ADD COLUMN IF NOT EXISTS notice_date       DATE        NULL,
  ADD COLUMN IF NOT EXISTS next_hearing_date DATE        NULL;

-- Optional: index on next_hearing_date for upcoming-hearing queries
CREATE INDEX IF NOT EXISTS idx_common_notice_t_next_hearing
  ON common_notice_t (next_hearing_date)
  WHERE next_hearing_date IS NOT NULL;

-- Optional: index on notice_ref_no for lookups
CREATE INDEX IF NOT EXISTS idx_common_notice_t_ref_no
  ON common_notice_t (notice_ref_no)
  WHERE notice_ref_no IS NOT NULL;
