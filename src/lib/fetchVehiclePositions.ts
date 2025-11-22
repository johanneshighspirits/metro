// Fetches and parses real-time vehicle positions from GTFS-Realtime protobuf
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import protobufjs from 'protobufjs';
import protobuf from 'protobufjs';

const operator = 'sl';
const baseUrl = process.env.GTFS_REGIONAL_BASE_URL ?? '';
const apiKey = process.env.GTFS_REGIONAL_REALTIME_API_KEY ?? '';

const vehiclePositionsURL = new URL(
  `/gtfs-rt/${operator}/VehiclePositions.pb`,
  baseUrl
);
vehiclePositionsURL.searchParams.set('key', apiKey);

let rootProto: protobufjs.Root | null = null;

async function loadProto(): Promise<protobufjs.Root> {
  if (rootProto) return rootProto;

  // In Next.js, bundled proto files should be in __dirname or imported
  // Adjust based on your build output structure
  const possiblePaths = [
    path.join(__dirname, 'gtfs-realtime.proto'),
    path.join(__dirname, '..', 'gtfs-realtime.proto'),
  ];

  for (const protoPath of possiblePaths) {
    try {
      rootProto = await protobufjs.load(protoPath);
      return rootProto;
    } catch {
      // Try next path
    }
  }

  throw new Error(
    'Could not find gtfs-realtime.proto. Ensure it is bundled with your build in the same directory as the API handler.'
  );
}

export interface VehiclePositionData {
  trip?: {
    tripId?: string;
    routeId?: string;
    directionId?: number;
    startTime?: string;
    startDate?: string;
  };
  vehicle?: {
    id?: string;
    label?: string;
    licencePlate?: string;
  };
  position?: {
    latitude: number;
    longitude: number;
    bearing?: number;
    speed?: number;
  };
  timestamp?: number;
  stopId?: string;
  occupancyStatus?: string;
}

/**
 * Fetch vehicle positions from remote URL
 * Requires GTFS_REALTIME_URL environment variable
 */
async function fetchPositionBuffer(): Promise<Buffer> {
  const remoteUrl = process.env.GTFS_REALTIME_URL;

  if (!remoteUrl) {
    throw new Error(
      'GTFS_REALTIME_URL environment variable is not set. Please configure it to fetch real-time vehicle positions.'
    );
  }

  try {
    const resp = await fetch(remoteUrl, { signal: AbortSignal.timeout(30000) });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}: ${resp.statusText}`);
    }
    return Buffer.from(await resp.arrayBuffer());
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Failed to fetch vehicle positions from ${remoteUrl}: ${message}`
    );
  }
}

/**
 * Parse a GTFS Realtime protobuf buffer and return vehicle positions
 */
export async function fetchVehiclePositions(): Promise<VehiclePositionData[]> {
  const headers: HeadersInit = {
    'Accept-Encoding': 'br, gzip, deflate',
  };
  const res = await fetch(vehiclePositionsURL, { headers });

  const buffer = new Uint8Array(await res.arrayBuffer());

  // __dirname equivalent in ESM
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);

  // Load proto schema
  const protoPath = path.join(__dirname, '../app/protos/gtfs-realtime.proto');
  const root = await protobuf.load(protoPath);

  const FeedMessage = root.lookupType('FeedMessage');

  // Decode the protobuf message
  const feedMessage = FeedMessage.decode(buffer) as any;

  // Extract vehicle positions
  const vehiclePositions: VehiclePositionData[] = [];

  if (feedMessage.entity && Array.isArray(feedMessage.entity)) {
    for (const entity of feedMessage.entity) {
      if (entity.vehicle) {
        const vp = entity.vehicle;
        vehiclePositions.push({
          trip: vp.trip
            ? {
                tripId: vp.trip.tripId,
                routeId: vp.trip.routeId,
                directionId: vp.trip.directionId,
                startTime: vp.trip.startTime,
                startDate: vp.trip.startDate,
              }
            : undefined,
          vehicle: vp.vehicle
            ? {
                id: vp.vehicle.id,
                label: vp.vehicle.label,
                licencePlate: vp.vehicle.licensePlate,
              }
            : undefined,
          position: vp.position
            ? {
                latitude: vp.position.latitude,
                longitude: vp.position.longitude,
                bearing: vp.position.bearing,
                speed: vp.position.speed,
              }
            : undefined,
          timestamp: vp.timestamp ? Number(vp.timestamp) : undefined,
          stopId: vp.stopId,
          occupancyStatus: vp.occupancyStatus,
        });
      }
    }
  }

  return vehiclePositions;
}
