// Fetches and parses real-time vehicle positions from GTFS-Realtime protobuf

import protobufjs from 'protobufjs';
import { readFile } from 'fs/promises';
import path from 'path';

let rootProto: protobufjs.Root | null = null;

/**
 * Load the GTFS Realtime proto definition from file
 * Expects gtfs-realtime.proto to be bundled with the build
 */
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
  const root = await loadProto();
  const FeedMessage = root.lookupType('FeedMessage');

  // Get the protobuf buffer
  const buffer = await fetchPositionBuffer();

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
