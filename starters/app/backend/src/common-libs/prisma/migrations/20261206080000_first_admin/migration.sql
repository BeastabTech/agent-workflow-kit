-- The first admin, so a new database can be signed in to straight after `migrate deploy`.
-- Email: admin@example.com   Password: Password123!   (the hash below is bcrypt of that password)
-- CHANGE THE PASSWORD before real use. The API logs a warning at every start while it is unchanged.
-- ON CONFLICT: running against a database that already has this email changes nothing.
INSERT INTO "User" ("id", "email", "passwordHash", "name", "role", "createdAt", "updatedAt")
VALUES ('00000000-0000-4000-8000-000000000001', 'admin@example.com', '$2a$10$Eo0hvbB.FCUj82btVpnrxeLHx9w0P.jbdniepxBwtq83ACtOC3okG', 'Admin', 'ADMIN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("email") DO NOTHING;
