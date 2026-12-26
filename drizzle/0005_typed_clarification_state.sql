ALTER TABLE "conversations"
  ADD COLUMN "clarification_type" text;

ALTER TABLE "conversations"
  ADD COLUMN "clarification_context" jsonb;

ALTER TABLE "conversations"
  ADD CONSTRAINT "conversations_clarification_type_check"
  CHECK (
    "clarification_type" IS NULL
    OR "clarification_type" IN ('budget', 'eta', 'cuisine_dish', 'dietary_preference', 'other')
  );
