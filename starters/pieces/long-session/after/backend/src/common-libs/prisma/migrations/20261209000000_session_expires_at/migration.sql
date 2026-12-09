-- Hard end of every login. Sessions that exist already end 90 days after they started.
ALTER TABLE "Session" ADD COLUMN "expiresAt" TIMESTAMP(3);
UPDATE "Session" SET "expiresAt" = "createdAt" + INTERVAL '90 days';
ALTER TABLE "Session" ALTER COLUMN "expiresAt" SET NOT NULL;
