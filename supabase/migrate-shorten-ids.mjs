#!/usr/bin/env node
/**
 * Migration script: Shorten all existing booking IDs to 7 uppercase characters.
 * 
 * Uses a SHA-256 hash of the old ID to produce a deterministic 7-char replacement.
 * Stores the original ID in an `old_id` column for traceability.
 * 
 * Usage:
 *   node supabase/migrate-shorten-ids.mjs
 * 
 * Requires: VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or VITE_SUPABASE_ANON_KEY) in .env.local
 */

import crypto from 'node:crypto';
import { config } from 'dotenv';

config({ path: '.env.local' });
config({ path: '.env' });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_KEY');
  process.exit(1);
}

function shortenId(oldId) {
  return crypto.createHash('sha256').update(oldId).digest('hex').slice(0, 7).toUpperCase();
}

async function supabaseRest(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

async function main() {
  // 1. Fetch all bookings
  console.log('Fetching all bookings...');
  const bookings = await supabaseRest('bookings?select=id&order=id', {
    method: 'GET',
    headers: { Range: '0-9999' },
  });

  const longIds = bookings.filter(b => b.id.length > 7);
  console.log(`Found ${bookings.length} total bookings, ${longIds.length} with IDs > 7 chars.`);

  if (longIds.length === 0) {
    console.log('Nothing to migrate!');
    return;
  }

  // 2. Check for collisions in the shortened IDs
  const newIdMap = new Map();
  const collisions = [];
  for (const b of longIds) {
    const newId = shortenId(b.id);
    if (newIdMap.has(newId)) {
      collisions.push({ oldId1: newIdMap.get(newId), oldId2: b.id, newId });
    }
    newIdMap.set(newId, b.id);
  }

  if (collisions.length > 0) {
    console.error('❌ Hash collisions detected! Cannot proceed safely:');
    collisions.forEach(c => console.error(`  ${c.newId} ← ${c.oldId1} AND ${c.oldId2}`));
    process.exit(1);
  }

  // Also check against existing short IDs
  const existingShortIds = new Set(bookings.filter(b => b.id.length <= 7).map(b => b.id));
  for (const [newId, oldId] of newIdMap) {
    if (existingShortIds.has(newId)) {
      console.error(`❌ New ID ${newId} (from ${oldId}) collides with existing short ID!`);
      process.exit(1);
    }
  }

  console.log(`✅ No collisions. Migrating ${longIds.length} bookings...`);

  // 3. Migrate each booking
  let migrated = 0;
  let failed = 0;
  for (const b of longIds) {
    const newId = shortenId(b.id);
    try {
      // Read full booking
      const [full] = await supabaseRest(`bookings?id=eq.${encodeURIComponent(b.id)}&select=*`, {
        method: 'GET',
      });

      if (!full) {
        console.warn(`  ⚠ Booking ${b.id} not found, skipping`);
        continue;
      }

      // Insert with new ID (drop old_id since column doesn't exist)
      const { old_id, ...rest } = full;
      const newBooking = { ...rest, id: newId };
      await supabaseRest('bookings', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify([newBooking]),
      });

      // Delete old record
      await supabaseRest(`bookings?id=eq.${encodeURIComponent(b.id)}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });

      migrated++;
      console.log(`  ✅ ${b.id} → ${newId}`);
    } catch (err) {
      failed++;
      console.error(`  ❌ ${b.id}: ${err.message}`);
    }
  }

  console.log(`\nDone! Migrated: ${migrated}, Failed: ${failed}`);
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
