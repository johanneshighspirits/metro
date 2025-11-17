/**
 * Build-time script to pre-warm Vercel Blob cache with static GTFS data.
 * Usage: npx tsx prewarmCache.ts
 *
 * This script:
 * 1. Fetches static GTFS data from GTFS_STATIC_DATA_URL
 * 2. Parses it
 * 3. Uploads to Vercel Blob cache
 *
 * Controlled by SHOULD_PREWARM_STATIC_DATA env var (default: false)
 * Set to "true" to enable pre-warming at build time.
 */

import { parseStaticGTFS } from './parseStaticGTFS';
import { setStaticCache } from './cache';

const SHOULD_PREWARM = process.env.SHOULD_PREWARM_STATIC_DATA === 'true';
const STATIC_CACHE_KEY = 'gtfs-static';
const STATIC_CACHE_TTL = 24 * 60 * 60; // 24 hours

async function prewarmCache(): Promise<void> {
  if (!SHOULD_PREWARM) {
    console.log(
      '⏭️  Pre-warming disabled. Set SHOULD_PREWARM_STATIC_DATA=true to enable.'
    );
    return;
  }

  if (!process.env.GTFS_STATIC_DATA_URL) {
    console.error(
      '❌ Error: GTFS_STATIC_DATA_URL is not set. Cannot pre-warm cache.'
    );
    process.exit(1);
  }

  try {
    console.log('🔄 Pre-warming static GTFS cache...');
    console.log(`📍 Fetching from: ${process.env.GTFS_STATIC_DATA_URL}`);

    // Parse static GTFS data
    const staticData = await parseStaticGTFS();
    console.log(`✅ Parsed GTFS data:`);
    console.log(`   - ${Object.keys(staticData.agencies).length} agencies`);
    console.log(`   - ${Object.keys(staticData.routes).length} routes`);
    console.log(`   - ${Object.keys(staticData.stops).length} stops`);
    console.log(`   - ${Object.keys(staticData.trips).length} trips`);
    console.log(
      `   - ${Object.keys(staticData.stopTimes).length} trip stop sequences`
    );

    // Upload to Vercel Blob
    await setStaticCache(STATIC_CACHE_KEY, staticData, STATIC_CACHE_TTL);
    console.log(`✅ Uploaded to Vercel Blob cache (TTL: 24 hours)`);
    console.log('🎉 Pre-warming complete!');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('❌ Pre-warming failed:', message);
    process.exit(1);
  }
}

prewarmCache();
