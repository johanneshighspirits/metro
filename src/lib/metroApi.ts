// Next.js API route handler for /api/metro
import {
  parseStaticGTFS,
  enrichVehicleWithStaticData,
} from './parseStaticGTFS';
import { fetchVehiclePositions } from './fetchVehiclePositions';
import { getStaticCache, setStaticCache } from './cache';

const STATIC_CACHE_KEY = 'gtfs-static';
const STATIC_CACHE_TTL = 24 * 60 * 60; // 24 hours

export default async function handler(req: any, res: any) {
  try {
    // 1. Get static GTFS data from cache or parse and cache it
    let cacheResult = await getStaticCache(STATIC_CACHE_KEY);
    let staticData;
    let cacheAge = 0;
    if (cacheResult && cacheResult.data) {
      staticData = cacheResult.data;
      cacheAge = cacheResult.ageSeconds;
    } else {
      staticData = await parseStaticGTFS();
      await setStaticCache(STATIC_CACHE_KEY, staticData, STATIC_CACHE_TTL);
      cacheAge = 0;
    }

    // 2. Fetch real-time vehicle positions
    const vehiclePositions = await fetchVehiclePositions();

    // 3. Enhance vehicle positions with static GTFS data (routes, stops, trips)
    const enhanced = vehiclePositions.map((vp) =>
      enrichVehicleWithStaticData(vp, staticData)
    );

    res.status(200).json({
      vehicles: enhanced,
      count: enhanced.length,
      staticCacheAgeSeconds: cacheAge,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('Error in /api/metro:', message);
    res.status(500).json({
      error: 'Failed to fetch metro data',
      message,
    });
  }
}
