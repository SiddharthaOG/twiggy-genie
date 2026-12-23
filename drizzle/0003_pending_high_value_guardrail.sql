ALTER TABLE "conversations" ADD COLUMN "pending_requires_high_value" boolean DEFAULT false NOT NULL;
UPDATE "conversations"
SET "pending_requires_high_value" = ("state" = 'AWAITING_HIGH_VALUE');