// Abstract cache logic for static GTFS data
// Use Vercel Blob, S3, or a database for persistent caching

const DEFAULT_TTL_SECONDS = 24 * 60 * 60; // 24 hours

export async function getStaticCache(key: string): Promise<any | null> {
  try {
    // require at runtime so TypeScript doesn't fail when the package is not installed in this repo
    // In your Next.js project, install @vercel/blob and this will call the SDK.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { get } = require('@vercel/blob');
    const blob = await get(key);
    if (!blob) return null;
    const text = await blob.text();
    try {
      const { timestamp, data } = JSON.parse(text);
      const ageSeconds = (Date.now() - timestamp) / 1000;
      if (ageSeconds > DEFAULT_TTL_SECONDS) return null;
      return { data, ageSeconds };
    } catch {
      return null;
    }
  } catch (err) {
    // Blob SDK not available or runtime error: fall back to null cache
    return null;
  }
}

export async function setStaticCache(
  key: string,
  value: any,
  ttlSeconds: number = DEFAULT_TTL_SECONDS
): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { put } = require('@vercel/blob');
    const payload = {
      timestamp: Date.now(),
      data: value,
    };
    await put(key, JSON.stringify(payload), {
      contentType: 'application/json',
    });
  } catch (err) {
    // ignore if SDK not installed in this environment; in production the SDK should be available
  }
}
