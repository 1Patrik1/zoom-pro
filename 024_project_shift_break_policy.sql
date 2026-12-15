-- Apply the new planned-break policy without changing saved shift times, GPS
-- mode/radius, or any attendance records. Ignore malformed legacy times.
ALTER TABLE "Project"
  ALTER COLUMN "shiftStart" SET DEFAULT '07:00',
  ALTER COLUMN "shiftEnd" SET DEFAULT '15:30',
  ALTER COLUMN "breakMinutes" SET DEFAULT 30;

WITH shift_lengths AS (
  SELECT id,
    CASE WHEN "shiftStart" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          AND "shiftEnd" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      THEN COALESCE(NULLIF(MOD(
          (SPLIT_PART("shiftEnd", ':', 1)::INTEGER * 60 + SPLIT_PART("shiftEnd", ':', 2)::INTEGER)
        - (SPLIT_PART("shiftStart", ':', 1)::INTEGER * 60 + SPLIT_PART("shiftStart", ':', 2)::INTEGER)
        + 1440, 1440), 0), 1440)
    END AS duration_minutes
  FROM "Project"
), policy AS (
  SELECT id, CASE WHEN duration_minutes > 540 THEN 60 ELSE 30 END AS minutes
  FROM shift_lengths WHERE duration_minutes IS NOT NULL
)
UPDATE "Project" p SET "breakMinutes" = policy.minutes
FROM policy
WHERE p.id = policy.id AND p."breakMinutes" IS DISTINCT FROM policy.minutes;
