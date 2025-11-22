// Abstract cache logic for static GTFS data
// Use Vercel Blob, S3, or a database for persistent caching

import { put, PutBlobResult } from '@vercel/blob';

const DEFAULT_TTL_SECONDS = 24 * 60 * 60; // 24 hours

export async function getStaticCache(key: string): Promise<any | null> {
  // try {
  //   const blob = await get(key);
  //   if (!blob) return null;
  //   const text = await blob.text();
  //   try {
  //     const { timestamp, data } = JSON.parse(text);
  //     const ageSeconds = (Date.now() - timestamp) / 1000;
  //     if (ageSeconds > DEFAULT_TTL_SECONDS) return null;
  //     return { data, ageSeconds };
  //   } catch {
  //     return null;
  //   }
  // } catch (err) {
  return null;
  // }
}

export async function setStaticCache(
  key: string,
  value: any,
  ttlSeconds: number = DEFAULT_TTL_SECONDS
): Promise<PutBlobResult | null> {
  try {
    const payload = {
      timestamp: Date.now(),
      data: value,
    };
    return put(key, JSON.stringify(payload), {
      contentType: 'application/json',
      access: 'public',
      multipart: true,
    });
  } catch (err) {
    console.log('could not write to blob', err);
    // ignore if SDK not installed in this environment; in production the SDK should be available
  }
  return null;
}
