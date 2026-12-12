CREATE TYPE "UserRole" AS ENUM ('USER', 'MODERATOR', 'ADMIN');
CREATE TYPE "AlertStatus" AS ENUM ('ACTIVE', 'CANCELLED', 'RESOLVED');
CREATE TYPE "DeliveryStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'FAILED');
CREATE TYPE "ReportStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "ReportCategory" AS ENUM ('HARASSMENT', 'POOR_LIGHTING', 'ISOLATED_AREA', 'STALKING', 'OTHER');
CREATE TYPE "TripStatus" AS ENUM ('ACTIVE', 'CHECK_IN_REQUIRED', 'ALERTED', 'COMPLETED');

CREATE TABLE "User" (
  "id" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "role" "UserRole" NOT NULL DEFAULT 'USER',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "OtpChallenge" (
  "id" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OtpChallenge_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "EmergencyContact" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "priority" INTEGER NOT NULL DEFAULT 1,
  "consentedAt" TIMESTAMP(3),
  CONSTRAINT "EmergencyContact_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "DeviceToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "platform" TEXT NOT NULL DEFAULT 'android',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DeviceToken_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AlertSession" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "status" "AlertStatus" NOT NULL DEFAULT 'ACTIVE',
  "triggerType" TEXT NOT NULL DEFAULT 'manual',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "lastLat" DOUBLE PRECISION,
  "lastLon" DOUBLE PRECISION,
  "lastBattery" INTEGER,
  CONSTRAINT "AlertSession_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "AlertDelivery" (
  "id" TEXT NOT NULL,
  "alertId" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "status" "DeliveryStatus" NOT NULL DEFAULT 'QUEUED',
  "providerId" TEXT,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AlertDelivery_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "LocationPing" (
  "id" TEXT NOT NULL,
  "alertId" TEXT NOT NULL,
  "lat" DOUBLE PRECISION NOT NULL,
  "lon" DOUBLE PRECISION NOT NULL,
  "accuracy" DOUBLE PRECISION,
  "battery" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LocationPing_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Trip" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "destinationLat" DOUBLE PRECISION NOT NULL,
  "destinationLon" DOUBLE PRECISION NOT NULL,
  "route" JSONB NOT NULL,
  "status" "TripStatus" NOT NULL DEFAULT 'ACTIVE',
  "deviationMeters" INTEGER NOT NULL DEFAULT 300,
  "deviationSeconds" INTEGER NOT NULL DEFAULT 60,
  "stopSeconds" INTEGER NOT NULL DEFAULT 300,
  "checkInTimeoutSeconds" INTEGER NOT NULL DEFAULT 60,
  "deviationSince" TIMESTAMP(3),
  "stationarySince" TIMESTAMP(3),
  "checkInDeadline" TIMESTAMP(3),
  "lastLat" DOUBLE PRECISION,
  "lastLon" DOUBLE PRECISION,
  "lastMovementAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Trip_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TripSafeZone" (
  "id" TEXT NOT NULL,
  "tripId" TEXT NOT NULL,
  "lat" DOUBLE PRECISION NOT NULL,
  "lon" DOUBLE PRECISION NOT NULL,
  "radiusM" INTEGER NOT NULL,
  CONSTRAINT "TripSafeZone_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Report" (
  "id" TEXT NOT NULL,
  "category" "ReportCategory" NOT NULL,
  "lat" DOUBLE PRECISION NOT NULL,
  "lon" DOUBLE PRECISION NOT NULL,
  "geohash" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "description" TEXT,
  "status" "ReportStatus" NOT NULL DEFAULT 'PENDING',
  "moderationNote" TEXT,
  "spamFlag" BOOLEAN NOT NULL DEFAULT false,
  "duplicateCandidateId" TEXT,
  "mergedIntoId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "moderatedAt" TIMESTAMP(3),
  CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ContactConsentChallenge" (
  "id" TEXT NOT NULL,
  "contactId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ContactConsentChallenge_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ModerationAction" (
  "id" TEXT NOT NULL,
  "reportId" TEXT NOT NULL,
  "adminId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ModerationAction_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "RateLimitBucket" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "windowAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");
CREATE INDEX "OtpChallenge_phone_createdAt_idx" ON "OtpChallenge"("phone", "createdAt");
CREATE INDEX "EmergencyContact_userId_priority_idx" ON "EmergencyContact"("userId", "priority");
CREATE UNIQUE INDEX "DeviceToken_token_key" ON "DeviceToken"("token");
CREATE UNIQUE INDEX "AlertSession_tokenHash_key" ON "AlertSession"("tokenHash");
CREATE INDEX "AlertSession_userId_status_idx" ON "AlertSession"("userId", "status");
CREATE INDEX "AlertDelivery_alertId_status_idx" ON "AlertDelivery"("alertId", "status");
CREATE INDEX "LocationPing_alertId_createdAt_idx" ON "LocationPing"("alertId", "createdAt");
CREATE INDEX "Trip_userId_status_idx" ON "Trip"("userId", "status");
CREATE INDEX "Report_status_createdAt_idx" ON "Report"("status", "createdAt");
CREATE INDEX "Report_geohash_status_idx" ON "Report"("geohash", "status");
CREATE UNIQUE INDEX "ContactConsentChallenge_contactId_key" ON "ContactConsentChallenge"("contactId");
CREATE UNIQUE INDEX "ContactConsentChallenge_tokenHash_key" ON "ContactConsentChallenge"("tokenHash");
CREATE INDEX "ModerationAction_reportId_createdAt_idx" ON "ModerationAction"("reportId", "createdAt");

ALTER TABLE "EmergencyContact" ADD CONSTRAINT "EmergencyContact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DeviceToken" ADD CONSTRAINT "DeviceToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlertSession" ADD CONSTRAINT "AlertSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlertDelivery" ADD CONSTRAINT "AlertDelivery_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "AlertSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LocationPing" ADD CONSTRAINT "LocationPing_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "AlertSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TripSafeZone" ADD CONSTRAINT "TripSafeZone_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
