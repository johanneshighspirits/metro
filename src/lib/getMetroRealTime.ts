import fs from 'fs/promises';
import path from 'path';

export type UpcomingStop = {
  stop_id: string;
  stop_name: string;
  arrival_time: string;
  departure_time: string;
  stop_sequence: string;
};

export type RouteInfo = {
  route_id: string;
  short_name: string;
  long_name: string;
  type: string;
};

export type MetroItem = {
  trip?: Record<string, any>;
  vehicle?: { id?: string; label?: string; licencePlate?: string };
  position: {
    latitude: number;
    longitude: number;
    bearing?: number;
    speed?: number;
  };
  timestamp?: number;
  stopId?: string;
  occupancyStatus?: number;
  tripInfo?: Record<string, any>;
  upcomingStops?: UpcomingStop[];
  routeInfo?: RouteInfo;
};

export async function getMetroRealTime(): Promise<MetroItem[]> {
  const filePath = path.join(process.cwd(), 'src', 'data', 'metro.json');
  const raw = await fs.readFile(filePath, 'utf-8');
  try {
    const parsed = JSON.parse(raw) as MetroItem[];
    return parsed;
  } catch (err) {
    // Re-throw with context for easier debugging on the server
    throw new Error(
      `Failed to parse metro.json at ${filePath}: ${(err as Error).message}`
    );
  }
}
