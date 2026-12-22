import { useCallback, useEffect, useRef } from 'react';
import L from 'leaflet';
import { Maximize2 } from 'lucide-react';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sublabel?: string;
  /** Text/emoji shown inside the pin (keep to 1-3 chars). */
  pin?: string;
  tone?: 'green' | 'blue' | 'amber' | 'gray';
  active?: boolean;
}

const TONE_BG: Record<string, string> = {
  green: '#16a36a',
  blue: '#2563eb',
  amber: '#d97706',
  gray: '#64748b',
};

interface LeafletMapProps {
  markers: MapMarker[];
  height?: number | string;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  center?: [number, number];
  zoom?: number;
  className?: string;
}

export default function LeafletMap({ markers, height = 380, selectedId, onSelect, center, zoom, className }: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  const fitAll = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const valid = markers.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng));
    if (valid.length === 1) {
      map.setView([valid[0].lat, valid[0].lng], zoom ?? 13, { animate: true });
    } else if (valid.length > 1) {
      const bounds = L.latLngBounds(valid.map((m) => [m.lat, m.lng] as [number, number]));
      map.fitBounds(bounds.pad(0.22), { maxZoom: 13, animate: true });
    }
  }, [markers, zoom]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const map = L.map(el, {
      center: center ?? [17.385, 78.4867],
      zoom: zoom ?? 11,
      scrollWheelZoom: false,
      attributionControl: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.invalidateSize()) : null;
    ro?.observe(el);
    const t = window.setTimeout(() => map.invalidateSize(), 120);
    return () => {
      window.clearTimeout(t);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const valid = markers.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng));
    for (const m of valid) {
      const isActive = selectedId ? m.id === selectedId : Boolean(m.active);
      const bg = isActive ? '#12352d' : TONE_BG[m.tone ?? 'green'] ?? TONE_BG.green;
      const icon = L.divIcon({
        className: 'ev-map-icon',
        html: `<div class="marker-pin" style="background:${bg};${isActive ? 'transform:scale(1.16);box-shadow:0 0 0 4px rgba(18,53,45,0.22),0 8px 18px rgba(18,53,45,0.42);' : ''}">${escapeHtml(m.pin ?? '•')}</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        popupAnchor: [0, -16],
      });
      const marker = L.marker([m.lat, m.lng], { icon, title: m.label, zIndexOffset: isActive ? 500 : 0 });
      marker.bindTooltip(
        `<div style="font-family:Inter,sans-serif;line-height:1.35"><strong>${escapeHtml(m.label)}</strong>${m.sublabel ? `<br/><span style="color:#5b6b66">${escapeHtml(m.sublabel)}</span>` : ''}</div>`,
        { direction: 'top', offset: [0, -14], opacity: 1 },
      );
      marker.on('click', () => selectRef.current?.(m.id));
      marker.addTo(layer);
    }
    if (selectedId) {
      const activeMarker = valid.find((m) => m.id === selectedId);
      if (activeMarker) {
        map.panTo([activeMarker.lat, activeMarker.lng], { animate: false });
        return;
      }
    }
    if (valid.length === 1) {
      map.setView([valid[0].lat, valid[0].lng], zoom ?? 13, { animate: false });
    } else if (valid.length > 1) {
      const bounds = L.latLngBounds(valid.map((m) => [m.lat, m.lng] as [number, number]));
      map.fitBounds(bounds.pad(0.22), { maxZoom: 13, animate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, selectedId]);

  const validCount = markers.filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng)).length;

  return (
    <div className={className ? `relative ${className}` : 'relative'}>
      <div ref={containerRef} style={{ height, width: '100%', borderRadius: '1rem', overflow: 'hidden', zIndex: 0 }} />
      {validCount > 1 && (
        <button
          type="button"
          onClick={fitAll}
          className="absolute top-3 right-3 z-[400] inline-flex items-center gap-1.5 rounded-lg border border-brand-line bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-brand-deep shadow-md backdrop-blur transition hover:bg-white"
          title="Fit all markers in view"
        >
          <Maximize2 size={12} /> Fit all ({validCount})
        </button>
      )}
    </div>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}
