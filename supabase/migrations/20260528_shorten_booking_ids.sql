-- Migration: Shorten all existing booking IDs to 7 characters (uppercase hex)
-- Takes the first 7 characters of a SHA-256 hash of the old ID to preserve deterministic mapping.
-- This ensures existing references (Stripe metadata, emails, etc.) can still be traced back.

-- Step 1: Add a column to store the old ID for reference
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS old_id TEXT;

-- Step 2: Update all bookings with IDs longer than 7 characters
UPDATE bookings
SET old_id = id,
    id = UPPER(SUBSTRING(encode(sha256(id::bytea), 'hex') FROM 1 FOR 7))
WHERE LENGTH(id) > 7;
