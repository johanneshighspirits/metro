'use client';

import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MetroItem } from '@/lib/getMetroRealTime';
import { REFRESH_INTERVAL } from '@/lib/constants';
import './metro2.css';
import { createPortal } from 'react-dom';

const fetcher = (url: string) =>
  fetch(url)
    .then((r) => r.json())
    .then((data) => data.vehicles);

type Props = { data: MetroItem[] };

export default function Metro2({ data }: Props) {
  const mapElementRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [markerPositions, setMarkerPositions] = useState<
    Record<
      string,
      {
        x: number;
        y: number;
        bearing: number;
        routeType: string;
        routeNr: string;
      }
    >
  >({});

  const { data: vehicles } = useSWR<MetroItem[]>('/api/metro/rt', fetcher, {
    refreshInterval: REFRESH_INTERVAL,
    fallbackData: data,
  });

  useEffect(() => {
    if (!mapElementRef.current) return;
    if (mapRef.current) return;

    mapRef.current = L.map(mapElementRef.current, {
      preferCanvas: true,
    });
    const map = mapRef.current;

    L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      {
        attribution:
          '&copy; <a href="https://carto.com/attributions">CartoDB</a> | &copy; OpenStreetMap contributors',
      }
    ).addTo(map);

    if (vehicles) {
      const lats = vehicles.map((d: MetroItem) => d.position.latitude);
      const lons = vehicles.map((d: MetroItem) => d.position.longitude);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLon = Math.min(...lons);
      const maxLon = Math.max(...lons);

      const sw = [minLat, minLon] as [number, number];
      const ne = [maxLat, maxLon] as [number, number];
      const bounds = [sw, ne] as L.LatLngBoundsLiteral;

      map.fitBounds(bounds, { padding: [20, 20] });
    }

    // Overlay pane for custom HTML markers
    const overlay = L.DomUtil.create('div', 'custom-overlay');
    overlay.style.position = 'absolute';
    overlay.style.top = '0';
    overlay.style.left = '0';
    overlay.style.width = '100%';
    overlay.style.height = '100%';
    overlay.style.pointerEvents = 'none';

    overlayRef.current = overlay;
    map.getPanes().overlayPane.appendChild(overlay);

    map.on('move zoom', () => {
      if (!vehicles) return;
      updateMarkerPositions(vehicles);
    });
  }, [vehicles]);

  // -----------------------------------------------------
  // Reposition + animate markers when data changes
  // -----------------------------------------------------
  // useEffect(() => {
  //   if (!vehicles) return;
  //   updateMarkers(vehicles);
  // }, [vehicles]);

  // // -----------------------------------------------------
  // // Marker DOM creation + updates
  // // -----------------------------------------------------
  // const updateMarkers = (items: MetroItem[]) => {
  //   if (!mapRef.current || !overlayRef.current) return;

  //   items.forEach((vehicle) => {
  //     const id = vehicle.vehicle?.id;
  //     if (!id) {
  //       return;
  //     }
  //     const { latitude, longitude, bearing = 0 } = vehicle.position;

  //     let el = document.getElementById(id);
  //     if (!el) {
  //       // Create marker container
  //       el = document.createElement('div');
  //       el.id = id;
  //       el.className = `vehicle route-type-${vehicle.routeInfo?.type} line-${
  //         vehicle.routeInfo?.short_name ?? 'default'
  //       }`;

  //       // Circle
  //       const circle = document.createElement('div');
  //       circle.className = 'vehicle-circle';
  //       el.appendChild(circle);

  //       // Bearing line
  //       const line = document.createElement('div');
  //       line.className = 'vehicle-bearing';
  //       el.appendChild(line);

  //       overlayRef.current?.appendChild(el);
  //     }

  //     // Rotate the whole marker
  //     // el.style.rotate = `${bearing}deg`;

  //     // Convert lat/lon → screen pixel coords
  //     const latLng = new L.LatLng(latitude, longitude);
  //     const point = mapRef.current?.latLngToLayerPoint(latLng) || {
  //       x: 0,
  //       y: 0,
  //     };

  //     el.style.transform = `translate(${point.x}px, ${point.y}px)`;
  //   });
  // };

  // Compute pixel positions in React
  const updateMarkerPositions = (vehicles: MetroItem[]) => {
    if (!mapRef.current) return;

    const updated: Record<
      string,
      {
        x: number;
        y: number;
        bearing: number;
        routeNr: string;
        routeType: string;
      }
    > = {};

    vehicles.forEach((v) => {
      const { latitude, longitude, bearing = 0 } = v.position;
      const point = mapRef.current!.latLngToLayerPoint([latitude, longitude]);
      const vehicleId = v.vehicle?.id;
      if (vehicleId) {
        updated[vehicleId] = {
          x: point.x,
          y: point.y,
          bearing,
          routeNr: v.routeInfo?.short_name ?? 'default',
          routeType: v.routeInfo?.type ?? 'nope',
        };
      }
    });

    setMarkerPositions(updated);
  };

  // Recalculate positions when SWR delivers new data
  useEffect(() => {
    if (!vehicles) return;
    updateMarkerPositions(vehicles);
  }, [vehicles]);

  return (
    <section className="p-0">
      <div className="relative w-full h-screen">
        <div ref={mapElementRef} className="w-full h-full" />

        {overlayRef.current &&
          createPortal(
            <>
              {Object.entries(markerPositions).map(([id, p]) => (
                <div
                  key={id}
                  className={`vehicle route-type-${p.routeType} route-number-${p.routeNr}`}
                  style={{
                    transform: `translate(${p.x}px, ${p.y}px) rotate(${p.bearing}deg)`,
                  }}>
                  <div className="vehicle-circle" />
                  <div className="vehicle-bearing" />
                </div>
              ))}
            </>,
            overlayRef.current
          )}
      </div>
    </section>
  );
}
