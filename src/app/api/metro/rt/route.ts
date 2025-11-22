import { getStaticCache, setStaticCache } from '@/lib/cache';
import { fetchVehiclePositions } from '@/lib/fetchVehiclePositions';
import {
  enrichVehicleWithStaticData,
  parseStaticGTFS,
  StaticGTFSDataSerialized,
} from '@/lib/parseStaticGTFS';
import { writeFile } from 'fs/promises';
import { NextResponse } from 'next/server';
import {
  mockResponse1,
  mockResponse2,
  mockResponse3,
} from './_mock/mockResponses';

const STATIC_CACHE_KEY = 'gtfs-static';
const STATIC_CACHE_TTL = 24 * 60 * 60; // 24 hours
const mocks = [mockResponse1, mockResponse2, mockResponse3];
let index = mocks.length;

export const GET = async (req: any, res: any) => {
  // index = (index + 1) % mocks.length;
  // console.log('mock', index);
  // return NextResponse.json(mocks[index]);
  try {
    // 1. Get static GTFS data from cache or parse and cache it
    console.log('👉 Get static GTFS data from cache or parse and cache it');
    let cacheResult = await getStaticCache(STATIC_CACHE_KEY);
    let staticData: StaticGTFSDataSerialized;
    let cacheAge = 0;
    if (cacheResult && cacheResult.data) {
      console.log('👉 Found cache');
      staticData = cacheResult.data;
      cacheAge = cacheResult.ageSeconds;
    } else {
      console.log('👉 No cache, parsing');
      staticData = await parseStaticGTFS();
      console.log('👉 Setting cache');
      // await setStaticCache(STATIC_CACHE_KEY, staticData, STATIC_CACHE_TTL);
      cacheAge = 0;
    }

    // 2. Fetch real-time vehicle positions
    console.log('👉 Fetching real-time vehicle positions');
    const vehiclePositions = await fetchVehiclePositions();

    // 3. Enhance vehicle positions with static GTFS data (routes, stops, trips)
    console.log(
      '👉 Enhance vehicle positions with static GTFS data (routes, stops, trips)'
    );
    const enhanced = vehiclePositions.map((vp) =>
      enrichVehicleWithStaticData(vp, staticData)
    );

    const metroVehiclesOnly = enhanced.filter(
      (vehicle) => vehicle?.routeInfo?.type === '401'
    );
    return NextResponse.json({
      vehicles: metroVehiclesOnly,
      count: metroVehiclesOnly.length,
      totalCount: enhanced.length,
      staticCacheAgeSeconds: cacheAge,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(error);
    console.error('Error in /api/metro:', message);
    return NextResponse.json(
      {
        error: 'Failed to fetch metro data',
        message,
      },
      { status: 500 }
    );
  }
};
