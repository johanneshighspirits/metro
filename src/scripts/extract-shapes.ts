import sqlite3 from 'sqlite3';
import fs from 'fs';

interface ShapeRow {
  shape_id: string;
  shape_pt_lat: number;
  shape_pt_lon: number;
  shape_pt_sequence: number;
  route_short_name: string;
}

function isShapeRow(row: unknown): row is ShapeRow {
  return (
    !!row &&
    typeof row === 'object' &&
    'shape_id' in row &&
    'shape_pt_lat' in row &&
    'shape_pt_lon' in row &&
    'shape_pt_sequence' in row &&
    'route_short_name' in row
  );
}

function getRouteColor(route_short_name: string): string {
  const colors = ['red', 'blue', 'green', 'orange', 'purple', 'brown', 'cyan'];
  let hash = 0;
  for (let c of route_short_name) hash += c.charCodeAt(0);
  return colors[hash % colors.length];
}

async function main() {
  const db = new sqlite3.Database('./gtfs.db');

  const outFile = 'shapes.geojson';
  const out = fs.createWriteStream(outFile);
  out.write('{"type":"FeatureCollection","features":[\n');

  let currentShape: string | null = null;
  let currentRouteName: string | null = null;
  let buffer: [number, number][] = [];
  let firstFeature = true;

  /**
   * Recommended TOLERANCE values:
   * 0.0002 → good for city-scale metro (about ~20 meters tolerance)
   * 0.0005 → more simplified (40–50 meters)
   * 0.0010 → very simplified (70–100 meters)
   */
  const TOLERANCE = 0.001;

  const flushChunk = () => {
    if (!currentShape || buffer.length === 0) return;
    console.log('flushing 🚽');
    // simplify the chunk
    const simplified = rdp(buffer, TOLERANCE);

    const chunk = simplified.map(([lat, lon]) => [lon, lat]); // geojson order

    const feature = {
      type: 'Feature',
      properties: {
        shape_id: currentShape,
        route_name: currentRouteName,
        color: getRouteColor(currentRouteName!),
      },
      geometry: {
        type: 'LineString',
        coordinates: chunk,
      },
    };

    if (!firstFeature) out.write(',\n');
    out.write(JSON.stringify(feature));
    firstFeature = false;

    buffer = []; // cleared
  };

  const sql = `
    SELECT s.shape_id, s.shape_pt_lat, s.shape_pt_lon, s.shape_pt_sequence, r.route_short_name
    FROM shapes s
    JOIN trips t ON s.shape_id = t.shape_id
    JOIN routes r ON t.route_id = r.route_id
    WHERE r.route_type = 401
    ORDER BY s.shape_id, s.shape_pt_sequence
  `;

  await new Promise<void>((resolve, reject) => {
    db.each(
      sql,
      [],
      (err, row: unknown) => {
        if (err) return reject(err);
        if (!isShapeRow(row)) return;

        const { shape_id, shape_pt_lat, shape_pt_lon, route_short_name } = row;

        // shape change → flush whole previous shape
        if (currentShape && shape_id !== currentShape) {
          while (buffer.length > 0) flushChunk();
        }

        currentShape = shape_id;
        currentRouteName = route_short_name;

        buffer.push([shape_pt_lat, shape_pt_lon]);

        // flush every 1000 points
        if (buffer.length >= 1000) flushChunk();
      },
      (err) => {
        if (err) return reject(err);

        // Flush last shape
        while (buffer.length > 0) flushChunk();

        out.write('\n]}');
        out.end();
        db.close();
        resolve();
      }
    );
  });

  console.log('Finished writing shapes.geojson');
}

function rdp(points: [number, number][], epsilon: number): [number, number][] {
  if (points.length < 3) return points;

  const first = points[0];
  const last = points[points.length - 1];

  let index = -1;
  let maxDist = 0;

  const sq = (n: number) => n * n;

  const distToLine = (
    p: [number, number],
    a: [number, number],
    b: [number, number]
  ) => {
    const [px, py] = p;
    const [ax, ay] = a;
    const [bx, by] = b;

    const dx = bx - ax;
    const dy = by - ay;

    if (dx === 0 && dy === 0) {
      return Math.sqrt(sq(px - ax) + sq(py - ay));
    }

    const t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
    const projx = ax + t * dx;
    const projy = ay + t * dy;

    return Math.sqrt(sq(px - projx) + sq(py - projy));
  };

  for (let i = 1; i < points.length - 1; i++) {
    const d = distToLine(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdp(points.slice(0, index + 1), epsilon);
    const right = rdp(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [first, last];
}

main().catch(console.error);
