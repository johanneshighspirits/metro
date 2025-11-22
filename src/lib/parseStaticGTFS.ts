// Parses static GTFS files and returns route/trip/stop data
// Cache result externally for at least 24h

import { parse } from 'csv-parse';
import { readFile } from 'fs/promises';
import { Readable } from 'stream';
import { VehiclePositionData } from './fetchVehiclePositions';

export interface Agency {
  agency_id?: string;
  agency_name: string;
  agency_url?: string;
  agency_timezone: string;
  agency_lang?: string;
  agency_phone?: string;
}

export interface Route {
  route_id: string;
  agency_id?: string;
  route_short_name?: string;
  route_long_name?: string;
  route_desc?: string;
  route_type: string;
  route_url?: string;
  route_color?: string;
  route_text_color?: string;
}

export interface Stop {
  stop_id: string;
  stop_code?: string;
  stop_name: string;
  stop_desc?: string;
  stop_lat: number;
  stop_lon: number;
  zone_id?: string;
  stop_url?: string;
  location_type?: number;
  parent_station?: string;
}

export interface Trip {
  route_id: string;
  service_id: string;
  trip_id: string;
  trip_headsign?: string;
  direction_id?: number;
  block_id?: string;
  shape_id?: string;
  bikes_allowed?: number;
}

export interface StopTime {
  trip_id: string;
  arrival_time: string;
  departure_time: string;
  stop_id: string;
  stop_sequence: number;
  stop_headsign?: string;
  pickup_type?: number;
  drop_off_type?: number;
}

export interface StaticGTFSDataSerialized {
  agencies: Record<string, Agency>;
  routes: Record<string, Route>;
  stops: Record<string, Stop>;
  trips: Record<string, Trip>;
  stopTimes: Record<string, StopTime[]>; // Key: trip_id
}

function parseCSVFromStream<T>(stream: NodeJS.ReadableStream): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const records: T[] = [];
    stream
      .pipe(
        // @ts-ignore - csv-parse types are ok at runtime
        parse({ columns: true, skip_empty_lines: true })
      )
      .on('data', (record: T) => records.push(record))
      .on('end', () => resolve(records))
      .on('error', reject);
  });
}

async function parseFileFromText<T>(text: string): Promise<T[]> {
  const stream = Readable.from([text]);
  return parseCSVFromStream<T>(stream as any);
}

/**
 * Fetch GTFS CSV file from URL
 */
async function fetchGTFSFile(fileName: string): Promise<string> {
  const fileUrl = `./static-data/${fileName}`;
  const content = await readFile(fileUrl, { encoding: 'utf8' });
  return content;
  // try {
  //   const resp = await fetch(fileUrl, { signal: AbortSignal.timeout(30000) });
  //   if (!resp.ok) {
  //     throw new Error(`HTTP ${resp.status}: ${resp.statusText}`);
  //   }
  //   return await resp.text();
  // } catch (err) {
  //   const message = err instanceof Error ? err.message : String(err);
  //   throw new Error(`Failed to fetch ${fileName} : ${message}`);
  // }
}

/**
 * Parse static GTFS from remote URL configured in GTFS_STATIC_DATA_URL
 * Requires GTFS CSV files to be accessible at the URL (agency.txt, routes.txt, etc.)
 */
export async function parseStaticGTFS(): Promise<StaticGTFSDataSerialized> {
  const result: StaticGTFSDataSerialized = {
    agencies: {},
    routes: {},
    stops: {},
    trips: {},
    stopTimes: {},
  };

  // Helper to fetch and parse a file, with graceful fallback if missing
  const tryFetchFile = async <T>(
    fileName: string,
    parser: (text: string) => Promise<T[]>
  ): Promise<T[]> => {
    try {
      const txt = await fetchGTFSFile(fileName);
      // console.log(txt.slice(0, 256));
      console.log(fileName, '👍');
      return await parser(txt);
    } catch (err) {
      console.warn(
        `Could not fetch ${fileName}:`,
        err instanceof Error ? err.message : err
      );
      return [];
    }
  };

  // Fetch and parse each file
  const agencies = await tryFetchFile('agency.txt', (text) =>
    parseFileFromText<Agency>(text)
  );
  agencies.forEach((agency) => {
    const key = agency.agency_id || '_default';
    result.agencies[key] = agency;
  });

  const routes = await tryFetchFile('routes.txt', (text) =>
    parseFileFromText<Route>(text)
  );
  routes.forEach((route) => {
    result.routes[route.route_id] = route;
  });

  const stops = await tryFetchFile('stops.txt', (text) =>
    parseFileFromText<any>(text)
  );
  stops.forEach((stop) => {
    result.stops[stop.stop_id] = {
      ...stop,
      stop_lat: parseFloat(stop.stop_lat),
      stop_lon: parseFloat(stop.stop_lon),
    } as Stop;
  });

  const trips = await tryFetchFile('trips.txt', (text) =>
    parseFileFromText<Trip>(text)
  );
  trips.forEach((trip) => {
    result.trips[trip.trip_id] = trip;
  });

  const stopTimes = await tryFetchFile('stop_times.txt', (text) =>
    parseFileFromText<StopTime>(text)
  );
  stopTimes.forEach((st) => {
    const list = result.stopTimes[st.trip_id] || [];
    list.push(st);
    result.stopTimes[st.trip_id] = list;
  });
  console.log('👉 parseStaticGTFS completed');
  return result;
}

/**
 * Enrich vehicle position data with static GTFS references.
 * This is copied/adapted from the original parser so it can be reused in the API.
 */
export function enrichVehicleWithStaticData(
  vehicleData: VehiclePositionData,
  staticData: StaticGTFSDataSerialized
): Record<string, any> {
  const enriched: Record<string, any> = { ...vehicleData };

  let tripRecord: Trip | undefined;
  if (vehicleData.trip?.tripId) {
    tripRecord = staticData.trips[vehicleData.trip.tripId];
    if (tripRecord) {
      enriched.tripInfo = {
        trip_id: tripRecord.trip_id,
        trip_headsign: tripRecord.trip_headsign,
        direction_id: tripRecord.direction_id,
      };

      const stopTimes = staticData.stopTimes[tripRecord.trip_id];
      if (stopTimes) {
        enriched.upcomingStops = stopTimes.slice(0, 3).map((st) => {
          const stop = staticData.stops[st.stop_id];
          return {
            stop_id: st.stop_id,
            stop_name: stop?.stop_name,
            arrival_time: st.arrival_time,
            departure_time: st.departure_time,
            stop_sequence: st.stop_sequence,
          };
        });
      }
    }
  }

  let resolvedRouteId: string | undefined = undefined;
  if (vehicleData.trip?.routeId) resolvedRouteId = vehicleData.trip.routeId;
  if (!resolvedRouteId && tripRecord?.route_id)
    resolvedRouteId = tripRecord.route_id;

  if (resolvedRouteId) {
    const route = staticData.routes[resolvedRouteId];
    if (route.route_id === '9011001001000000') {
      console.log({ route, vehicleData });
    }
    if (route) {
      enriched.routeInfo = {
        route_id: route.route_id,
        short_name: route.route_short_name,
        long_name: route.route_long_name,
        type: route.route_type,
      };
    }
  }

  if (vehicleData.stopId) {
    const currentStop = staticData.stops[vehicleData.stopId];
    if (currentStop) {
      enriched.currentStopInfo = {
        stop_id: currentStop.stop_id,
        stop_name: currentStop.stop_name,
        stop_lat: currentStop.stop_lat,
        stop_lon: currentStop.stop_lon,
      };
    }
  }

  return enriched;
}
