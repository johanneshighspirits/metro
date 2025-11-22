'use client';

import React, { useEffect, useRef } from 'react';
import useSWR from 'swr';
import { REFRESH_INTERVAL, ANIMATION_DURATION } from '../lib/constants';
import type { MetroItem, UpcomingStop } from '../lib/getMetroRealTime';

// Leaflet is imported dynamically inside useEffect to avoid server-side execution

type Props = { data: MetroItem[] };

export default function Metro({ data }: Props) {
  const fetcher = (url: string) =>
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error('failed to fetch');
        return r.json();
      })
      .then((data) => data.vehicles) as Promise<MetroItem[]>;

  const { data: rtData } = useSWR('/api/metro/rt', fetcher, {
    refreshInterval: REFRESH_INTERVAL,
    fallbackData: data,
  });

  if (!rtData || rtData.length === 0) {
    return <div>No real-time metro data available.</div>;
  }

  const mapEl = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any | null>(null);
  const markersRef = useRef<Map<string, { marker: any; anim?: number }>>(
    new Map()
  );

  // compute bounds
  const lats = rtData.map((d: MetroItem) => d.position.latitude);
  const lons = rtData.map((d: MetroItem) => d.position.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);

  const paddingPercent = 0.05;
  const latPad = (maxLat - minLat) * paddingPercent || 0.001;
  const lonPad = (maxLon - minLon) * paddingPercent || 0.001;

  useEffect(() => {
    if (!mapEl.current) return;

    let mounted = true;

    async function init() {
      // dynamically import leaflet and its CSS only on the client
      const L = (await import('leaflet')).default;
      await import('leaflet/dist/leaflet.css');
      // local CSS for glowing LED markers
      await import('./metro.css');

      if (!mounted) return;

      // init map once
      if (!mapRef.current) {
        mapRef.current = L.map(mapEl.current, { preferCanvas: true });
        // use a dark basemap for a night theme
        L.tileLayer(
          'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
          {
            attribution:
              '&copy; <a href="https://carto.com/attributions">CartoDB</a> | &copy; OpenStreetMap contributors',
          }
        ).addTo(mapRef.current);
      }

      const map = mapRef.current;

      const sw = [minLat - latPad, minLon - lonPad] as [number, number];
      const ne = [maxLat + latPad, maxLon + lonPad] as [number, number];
      const bounds = [sw, ne] as [[number, number], [number, number]];
      map.fitBounds(bounds as any, { padding: [20, 20] });

      // update or create markers keyed by vehicle id (fallback to position+route)
      const newKeys = new Set<string>();

      const makeKey = (m: MetroItem) => {
        if (m.vehicle?.id) return String(m.vehicle.id);
        // fallback: unique by lat/lon + route
        return `${m.position.latitude.toFixed(
          6
        )}_${m.position.longitude.toFixed(6)}_${String(
          m.routeInfo?.short_name ?? ''
        )}`;
      };

      const makeIcon = (route: string) => {
        const routeClass = route ? `line-${route}` : 'line-default';
        const ledHtml = `<span class="led ${routeClass}"></span>`;
        return L.divIcon({
          className: 'led-icon',
          html: ledHtml,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        });
      };

      const animateMarker = (
        obj: { marker: any; anim?: number },
        from: [number, number],
        to: [number, number],
        duration: number
      ) => {
        // cancel previous animation
        if (obj.anim) cancelAnimationFrame(obj.anim);
        const start = performance.now();

        function step(now: number) {
          const t = Math.min(1, (now - start) / duration);
          const lat = from[0] + (to[0] - from[0]) * t;
          const lon = from[1] + (to[1] - from[1]) * t;
          obj.marker.setLatLng([lat, lon]);
          if (t < 1) obj.anim = requestAnimationFrame(step);
          else obj.anim = undefined;
        }

        obj.anim = requestAnimationFrame(step);
      };

      rtData.forEach((m: MetroItem) => {
        const key = makeKey(m);
        newKeys.add(key);
        const pos = [m.position.latitude, m.position.longitude] as [
          number,
          number
        ];
        const route = String(m.routeInfo?.short_name ?? '').trim();

        const html = `
        <div class="p-2 text-xs">
          <div class="font-bold">${m.routeInfo?.short_name ?? ''} — ${
          m.routeInfo?.long_name ?? ''
        }</div>
          <div class="text-[11px] opacity-80">${m.vehicle?.label ?? ''}</div>
          <div class="mt-1">
            <div class="font-semibold">Upcoming</div>
            ${(m.upcomingStops || [])
              .slice(0, 3)
              .map(
                (s: UpcomingStop) =>
                  `<div class="opacity-80 text-[11px]">${s.stop_name} — ${s.arrival_time}</div>`
              )
              .join('')}
          </div>
        </div>
        `;

        if (markersRef.current.has(key)) {
          const existingObj = markersRef.current.get(key)!;
          const existing = existingObj.marker;
          // animate from current to new position over refreshInterval
          const cur = existing.getLatLng();
          const from: [number, number] = [cur.lat, cur.lng];
          const to: [number, number] = pos;
          animateMarker(existingObj, from, to, ANIMATION_DURATION);
          // update icon if route changed
          const newIcon = makeIcon(route);
          existing.setIcon(newIcon);
          // update tooltip content
          const tooltip = existing.getTooltip && existing.getTooltip();
          if (tooltip && tooltip.setContent) tooltip.setContent(html);
          else {
            existing.unbindTooltip && existing.unbindTooltip();
            existing.bindTooltip &&
              existing.bindTooltip(html, { className: 'my-tooltip' });
          }
        } else {
          const icon = makeIcon(route);
          const marker: any = L.marker(pos, { icon });
          marker.bindTooltip &&
            marker.bindTooltip(html, { className: 'my-tooltip' });
          marker.addTo(mapRef.current!);
          markersRef.current.set(key, { marker });
        }
      });

      // remove markers that are no longer present
      Array.from(markersRef.current.keys()).forEach((k) => {
        if (!newKeys.has(k)) {
          const obj = markersRef.current.get(k);
          if (obj) {
            if (obj.anim) cancelAnimationFrame(obj.anim);
            obj.marker && obj.marker.remove && obj.marker.remove();
          }
          markersRef.current.delete(k);
        }
      });
    }

    init().catch((err) => {
      // dynamic import or leaflet initialization failed — log for debugging
      // eslint-disable-next-line no-console
      console.error('Leaflet init error', err);
    });

    return () => {
      mounted = false;
      // remove any markers we created and clear the map
      markersRef.current.forEach((obj) => {
        if (!obj) return;
        if (obj.anim) cancelAnimationFrame(obj.anim);
        obj.marker && obj.marker.remove && obj.marker.remove();
      });
      markersRef.current.clear();
    };
  }, [data, latPad, lonPad, minLat, maxLat, minLon, maxLon]);

  return (
    <section className="p-0">
      <h2 className="sr-only">Metro Real-time Positions</h2>
      <div ref={mapEl} className="w-screen h-screen" />
    </section>
  );
}
