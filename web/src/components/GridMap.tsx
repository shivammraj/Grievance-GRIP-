"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export interface MapCell {
  grid_cell_id: string;
  lat: number;
  lng: number;
  district: string;
  volume: number;
  max_risk: number;
  cluster_id: string;
  title: string;
}

function riskColor(risk: number): string {
  if (risk >= 65) return "#DC2626";
  if (risk >= 40) return "#F59E0B";
  return "#16A34A";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface GoogleMapsGlobal {
  maps: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => unknown;
    Circle: new (opts: Record<string, unknown>) => {
      addListener: (event: string, cb: () => void) => void;
    };
    InfoWindow: new (opts?: Record<string, unknown>) => {
      setContent: (html: string) => void;
      setPosition: (pos: { lat: number; lng: number }) => void;
      open: (map: unknown) => void;
      close: () => void;
    };
  };
}

function loadGoogleMapsScript(apiKey: string): Promise<GoogleMapsGlobal> {
  const win = window as unknown as { google?: GoogleMapsGlobal };
  if (win.google?.maps) return Promise.resolve(win.google);

  return new Promise((resolve, reject) => {
    const existing = document.getElementById("google-maps-js") as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => {
        if (win.google?.maps) resolve(win.google);
        else reject(new Error("Google Maps unavailable"));
      });
      existing.addEventListener("error", () => reject(new Error("Google Maps failed to load")));
      return;
    }

    const script = document.createElement("script");
    script.id = "google-maps-js";
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (win.google?.maps) resolve(win.google);
      else reject(new Error("Google Maps unavailable"));
    };
    script.onerror = () => reject(new Error("Google Maps failed to load"));
    document.head.appendChild(script);
  });
}

export default function GridMap({ cells, height = 300 }: { cells: MapCell[]; height?: number }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const router = useRouter();
  const [provider, setProvider] = useState<"google" | "osm">("google");
  const hotspotListId = useId();

  useEffect(() => {
    let leafletMap: import("leaflet").Map | null = null;
    let cancelled = false;

    async function initLeaflet() {
      if (!containerRef.current) return;
      setProvider("osm");
      const L = (await import("leaflet")).default;
      if (!document.getElementById("leaflet-css")) {
        const link = document.createElement("link");
        link.id = "leaflet-css";
        link.rel = "stylesheet";
        link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
        document.head.appendChild(link);
      }
      if (cancelled || !containerRef.current) return;

      const centerLat = cells.length > 0 ? cells[0].lat : 23.25;
      const centerLng = cells.length > 0 ? cells[0].lng : 77.41;

      leafletMap = L.map(containerRef.current, {
        center: [centerLat, centerLng],
        zoom: cells.length <= 3 ? 13 : 6,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(leafletMap);

      for (const c of cells) {
        const radius = Math.max(8, Math.min(26, Math.sqrt(c.volume) * 1.8));
        const color = riskColor(c.max_risk);
        const circle = L.circleMarker([c.lat, c.lng], {
          radius,
          color,
          fillColor: color,
          fillOpacity: 0.45,
          weight: 2,
        }).addTo(leafletMap);

        circle.bindTooltip(
          `${c.grid_cell_id} (${c.district}) — ${c.volume} complaints, Risk ${c.max_risk}`
        );
        circle.on("click", () => {
          router.push(`/clusters/${c.cluster_id}`);
        });
      }
    }

    async function initMap() {
      const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
      if (!apiKey || apiKey.includes("your-google-maps")) {
        await initLeaflet();
        return;
      }

      try {
        const google = await loadGoogleMapsScript(apiKey);
        if (cancelled || !containerRef.current) return;
        setProvider("google");

        const centerLat = cells.length > 0 ? cells[0].lat : 23.25;
        const centerLng = cells.length > 0 ? cells[0].lng : 77.41;

        const gmap = new google.maps.Map(containerRef.current, {
          center: { lat: centerLat, lng: centerLng },
          zoom: cells.length <= 3 ? 13 : 6,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });

        const info = new google.maps.InfoWindow();

        for (const c of cells) {
          const color = riskColor(c.max_risk);
          const radiusMeters = Math.max(600, Math.min(2500, Math.sqrt(c.volume) * 180));
          const circle = new google.maps.Circle({
            map: gmap,
            center: { lat: c.lat, lng: c.lng },
            radius: radiusMeters,
            strokeColor: color,
            strokeOpacity: 0.9,
            strokeWeight: 2,
            fillColor: color,
            fillOpacity: 0.35,
            clickable: true,
          });

          circle.addListener("mouseover", () => {
            info.setContent(
              `<div style="font-size:12px"><strong>${escapeHtml(c.grid_cell_id)}</strong> (${escapeHtml(
                c.district
              )})<br/>${Number(c.volume)} complaints • Risk ${Number(c.max_risk)}</div>`
            );
            info.setPosition({ lat: c.lat, lng: c.lng });
            info.open(gmap);
          });
          circle.addListener("mouseout", () => {
            info.close();
          });
          circle.addListener("click", () => {
            router.push(`/clusters/${c.cluster_id}`);
          });
        }
      } catch {
        await initLeaflet();
      }
    }

    initMap();
    return () => {
      cancelled = true;
      if (leafletMap) {
        leafletMap.remove();
      }
    };
  }, [cells, router]);

  return (
    <div className="space-y-2">
      <a
        href={`#${hotspotListId}`}
        className="sr-only focus:not-sr-only focus:inline-block focus:px-2.5 focus:py-1 focus:rounded focus:bg-[#C2410C] focus:text-white focus:text-xs focus:font-medium"
      >
        Skip interactive map to hotspot list
      </a>
      <div
        ref={containerRef}
        style={{ height }}
        className="relative z-0 w-full rounded-lg border border-slate-200 overflow-hidden bg-slate-100"
        role="region"
        aria-label="Grid-cell repeat complaint map (~1 km cells, no exact GPS)"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          Location granularity: ~1 km grid cells only (no exact GPS) •{" "}
          {provider === "google" ? "Google Maps" : "OpenStreetMap"}
        </span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
            High risk (&ge;65)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" aria-hidden="true" />
            Medium (40–64)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full text-[#15803D]" aria-hidden="true" />
            Lower (&lt;40)
          </span>
        </div>
      </div>

      {cells.length > 0 && (
        <div id={hotspotListId} className="pt-1">
          <div className="text-[11px] font-medium text-slate-600 mb-1">
            Keyboard-accessible hotspots ({cells.length}):
          </div>
          <ul className="flex flex-wrap gap-1.5" aria-label="Grid cell hotspots">
            {cells.slice(0, 8).map((c) => (
              <li key={`${c.grid_cell_id}-${c.cluster_id}`}>
                <Link
                  href={`/clusters/${c.cluster_id}`}
                  className="inline-flex items-center gap-1 px-2 py-1 min-h-6 rounded border border-slate-200 bg-white text-[11px] text-slate-700 hover:bg-[#FFF7F0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
                >
                  <span className="font-mono text-[#C2410C]">{c.cluster_id}</span>
                  <span>
                    {c.district} ({c.volume})
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
