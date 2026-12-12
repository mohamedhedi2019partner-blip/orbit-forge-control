-- Remove table privileges that bypass row-level security or are unnecessary for app clients.
-- Keep the existing SELECT/INSERT/UPDATE/DELETE grants unchanged.
REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  ON ALL TABLES IN SCHEMA public
  FROM anon, authenticated;

-- Apply the same least-privilege rule to future tables created by postgres migrations.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  ON TABLES
  FROM anon, authenticated;
