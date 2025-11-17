import 'dotenv/config';
import { unzipSync } from 'fflate';
import { put } from '@vercel/blob';
import { writeFile } from 'fs/promises';

const apiKey = process.env.GTFS_REGIONAL_STATIC_API_KEY!;
const baseUrl = process.env.GTFS_REGIONAL_BASE_URL!;

const operator = 'sl';

export const fetchAndStoreStaticData = async () => {
  if (!apiKey || !baseUrl) {
    throw new Error('Missing credentials');
  }

  try {
    const staticDataURL = new URL(`/gtfs/${operator}/${operator}.zip`, baseUrl);
    staticDataURL.searchParams.set('key', apiKey);

    const res = await fetch(staticDataURL.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/zip, application/octet-stream, */*',
        'Accept-Encoding': 'gzip, deflate, br',
      },
    });
    if (!res.ok) throw new Error(`Failed to fetch static data: ${res.status}`);
    const buffer = await res.arrayBuffer();

    // --- 2. Extract files from ZIP ---
    // unzipSync expects Uint8Array
    const files = unzipSync(new Uint8Array(buffer));

    // files = { "file1.txt": Uint8Array, "file2.txt": Uint8Array, ... }

    const results: Record<string, string> = {};

    // --- 3. Upload each .txt file to Vercel Blob ---
    for (const [filename, data] of Object.entries(files)) {
      if (!filename.endsWith('.txt')) continue;

      // ensure `data` is a Uint8Array and make a copy backed by a plain ArrayBuffer
      const uint8 =
        data instanceof Uint8Array ? data : new Uint8Array(data as any);
      const copy = uint8.slice(); // <-- creates a new Uint8Array backed by an ArrayBuffer

      // create a Node Buffer safely using the copy's underlying ArrayBuffer
      // Buffer.from(copy) also usually works, but this signature is explicit and TS-friendly
      const nodeBuf = Buffer.from(
        copy.buffer,
        copy.byteOffset,
        copy.byteLength
      );

      console.log(`Uploading static/${filename}`);
      // const uploaded = await put(`static/${filename}`, nodeBuf, {
      //   access: 'public',
      //   addRandomSuffix: false,
      //   contentType: 'text/plain',
      // });
      // results[filename] = uploaded.url;
      await writeFile(filename, nodeBuf, { encoding: 'utf8' });
      results[filename] = filename;
    }

    return results;
  } catch (err) {
    console.error(err);
  }
};
