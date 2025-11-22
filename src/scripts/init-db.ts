// scripts/gtfs-build.ts
import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import unzipper from 'unzipper';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import { put } from '@vercel/blob';
import { writeFile } from 'fs/promises';
import { Readable } from 'stream';

const operator = 'sl';

const TMP = '/tmp/gtfs_build';
const ZIP_PATH = `${TMP}/${operator}.zip`;
const EXTRACT_DIR = `${TMP}/extracted`;
const DB_PATH = `${TMP}/gtfs.db`;

async function download(url: URL, dest: string): Promise<void> {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/zip, application/octet-stream, */*',
      'Accept-Encoding': 'gzip, deflate, br',
    },
  });
  if (!res.ok) {
    throw new Error(`Download failed with status ${res.status}`);
  }
  if (!res.body) {
    throw new Error('Response body is null');
  }
  // Pipe the Web ReadableStream to a Node writable stream
  const fileStream = fs.createWriteStream(dest);
  const reader = res.body.getReader();

  // Convert Web stream to Node stream manually
  async function pump() {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      fileStream.write(Buffer.from(value));
    }
    fileStream.end();
  }

  await pump();
}

async function unzip(zipPath: string, outDir: string): Promise<void> {
  await pipeline(
    fs.createReadStream(zipPath),
    unzipper.Extract({ path: outDir })
  );
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];

    if (c === '"') {
      if (inQuotes && next === '"') {
        // Escaped quote ("")
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (!inQuotes && c === ',') {
      row.push(cell);
      cell = '';
      continue;
    }

    if (!inQuotes && (c === '\n' || c === '\r')) {
      if (cell.length > 0 || row.length > 0) {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      }
      continue;
    }

    cell += c;
  }

  // Last row if file doesn’t end with newline
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

async function loadTxt(
  db: Database,
  filePath: string,
  tableName: string
): Promise<void> {
  const raw = await fs.promises.readFile(filePath, 'utf8');
  const rows = parseCSV(raw);

  if (rows.length < 2) {
    console.warn(`Skipping empty GTFS file: ${filePath}`);
    return;
  }

  const headers = rows[0];
  await db.exec(`DROP TABLE IF EXISTS ${tableName};`);
  await db.exec(
    `CREATE TABLE ${tableName} (${headers.map((h) => `${h} TEXT`).join(', ')})`
  );

  const placeholders = headers.map(() => '?').join(',');
  const stmt = await db.prepare(
    `INSERT INTO ${tableName} (${headers.join(',')}) VALUES (${placeholders})`
  );

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];

    // Ensure correct column count
    const padded = [
      ...cols,
      ...Array(Math.max(0, headers.length - cols.length)).fill(''),
    ].slice(0, headers.length);

    await stmt.run(padded);
  }

  await stmt.finalize();

  console.log(`Inserted ${rows.length - 1} rows into ${tableName}`);
}

export const build = async () => {
  const apiKey = process.env.GTFS_REGIONAL_STATIC_API_KEY!;
  const baseUrl = process.env.GTFS_REGIONAL_BASE_URL!;

  if (!apiKey) {
    throw new Error('Missing apiKey.');
  }

  await fs.promises.mkdir(EXTRACT_DIR, { recursive: true });

  const staticDataURL = new URL(`/gtfs/${operator}/${operator}.zip`, baseUrl);
  staticDataURL.searchParams.set('key', apiKey);

  console.log('Downloading GTFS zip…');
  await download(staticDataURL, ZIP_PATH);

  console.log('Extracting zip…');
  await unzip(ZIP_PATH, EXTRACT_DIR);

  console.log('Creating SQLite database…');
  const db = await open({
    filename: DB_PATH,
    driver: sqlite3.Database,
  });

  const files = await fs.promises.readdir(EXTRACT_DIR);

  for (const file of files) {
    if (!file.endsWith('.txt')) continue;
    const tableName = file.replace('.txt', '');
    await loadTxt(db, path.join(EXTRACT_DIR, file), tableName);
  }

  console.log('Creating indices…');
  await db.exec(
    `CREATE INDEX IF NOT EXISTS idx_trips_trip_id ON trips(trip_id);`
  );
  await db.exec(
    `CREATE INDEX IF NOT EXISTS idx_trips_route_id ON trips(route_id);`
  );
  await db.exec(
    `CREATE INDEX IF NOT EXISTS idx_routes_route_id ON routes(route_id);`
  );
  await db.exec(
    `CREATE INDEX IF NOT EXISTS idx_shapes_shape_id ON shapes(shape_id);`
  );

  await db.close();

  console.log('Uploading sqlite to Vercel Blob…');
  const stream = fs.createReadStream(DB_PATH);
  // const uploaded = await put(`gtfs/${OPERATOR}/gtfs.db`, stream, {
  //   access: 'public',
  // });
  // console.log('Done:', uploaded.url);
  await writeFile('gtfs.db', stream);
};
