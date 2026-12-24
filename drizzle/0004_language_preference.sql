ALTER TABLE "profiles"
  ADD COLUMN "language" text DEFAULT 'en' NOT NULL;

ALTER TABLE "profiles"
  ADD CONSTRAINT "profiles_language_check"
  CHECK ("language" IN ('en', 'hinglish', 'hi', 'auto'));
