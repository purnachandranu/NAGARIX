import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Crosshair, MapPin, Search, X } from 'lucide-react';
import type { Grievance, GrievanceSeverity } from '../types/grievance';
import { getSlaRemainingLabel } from '../utils/grievanceLogic';

export const DEFAULT_CITY_CENTER = { lat: 14.4669, lng: 75.9269 };

export const SEVERITY_HEX: Record<GrievanceSeverity, string> = {
  Critical: '#E11D48',
  High: '#D97706',
  Medium: '#2563EB',
  Low: '#059669',
};

interface CityMapProps {
  grievances: Grievance[];
  selectedId?: string | null;
  onSelectGrievance?: (grievance: Grievance) => void;
  heightClass?: string;
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickLocation?: (coords: { lat: number; lng: number; address?: string }) => void;
  showSearch?: boolean;
  quotaExceeded?: boolean;
  centerOverride?: { lat: number; lng: number } | null;
}

interface PlacePredictionLike {
  placeId: string;
  mainText?: { text?: string };
  secondaryText?: { text?: string };
  text: { text: string };
  toPlace: () => {
    fetchFields: (opts: { fields: string[] }) => Promise<void>;
    location?: { lat: () => number; lng: () => number } | null;
    formattedAddress?: string;
    displayName?: string;
  };
}

interface SuggestionItem {
  id: string;
  label: string;
  sublabel: string;
  placePrediction: PlacePredictionLike;
}

function MapCameraController({
  center,
  zoom,
}: {
  center: { lat: number; lng: number } | null;
  zoom?: number;
}) {
  const map = useMap();
  const lastKeyRef = useRef<string>('');
  const initializedTypeRef = useRef(false);
  const lat = center?.lat;
  const lng = center?.lng;

  useEffect(() => {
    if (!map || initializedTypeRef.current) return;
    initializedTypeRef.current = true;
    map.setMapTypeId('satellite');
  }, [map]);

  useEffect(() => {
    if (!map || lat === undefined || lng === undefined) return;
    const key = `${lat.toFixed(5)},${lng.toFixed(5)},${zoom ?? ''}`;
    if (lastKeyRef.current === key) return;
    lastKeyRef.current = key;
    map.panTo({ lat, lng });
    if (zoom !== undefined) {
      map.setZoom(zoom);
    }
  }, [map, lat, lng, zoom]);

  return null;
}

function PlacesSearchControl({
  onSelectPlace,
}: {
  onSelectPlace: (loc: { lat: number; lng: number; address: string }) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const [queryText, setQueryText] = useState('');
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [searchError, setSearchError] = useState('');
  const tokenRef = useRef<unknown>(null);
  const lastQueryRef = useRef('');
  const onSelectRef = useRef(onSelectPlace);
  onSelectRef.current = onSelectPlace;

  useEffect(() => {
    const trimmed = queryText.trim();
    if (!placesLib || trimmed.length < 3) {
      setSuggestions([]);
      setSearchError('');
      return;
    }
    if (lastQueryRef.current === trimmed) return;

    const timer = window.setTimeout(async () => {
      try {
        if (!tokenRef.current) {
          tokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        lastQueryRef.current = trimmed;
        const { suggestions: raw } =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmed,
            sessionToken: tokenRef.current as never,
          });
        const items: SuggestionItem[] = (raw ?? [])
          .filter((s: { placePrediction?: unknown }) => Boolean(s.placePrediction))
          .slice(0, 5)
          .map((s: { placePrediction?: unknown }) => {
            const pred = s.placePrediction as PlacePredictionLike;
            return {
              id: pred.placeId,
              label: pred.mainText?.text || pred.text.text,
              sublabel: pred.secondaryText?.text || '',
              placePrediction: pred,
            };
          });
        setSuggestions(items);
        setIsOpen(items.length > 0);
        setSearchError('');
      } catch (err) {
        console.error('Places autocomplete error:', err);
        setSearchError('Address lookup unavailable right now.');
        setSuggestions([]);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [placesLib, queryText]);

  const handlePick = async (item: SuggestionItem) => {
    setIsOpen(false);
    setQueryText(item.sublabel ? `${item.label}, ${item.sublabel}` : item.label);
    try {
      const place = item.placePrediction.toPlace();
      await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] });
      tokenRef.current = null;
      if (place.location) {
        onSelectRef.current({
          lat: place.location.lat(),
          lng: place.location.lng(),
          address: place.formattedAddress || place.displayName || item.label,
        });
      }
    } catch (err) {
      console.error('Place fetchFields error:', err);
      setSearchError('Could not load coordinates for that place.');
    }
  };

  return (
    <div className="relative w-full max-w-sm">
      <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-sm focus-within:ring-2 focus-within:ring-[#2563EB]/30 focus-within:border-[#2563EB]">
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          type="text"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          onFocus={() => suggestions.length > 0 && setIsOpen(true)}
          placeholder="Search street or landmark..."
          aria-label="Search street or landmark on map"
          className="w-full text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
        />
        {queryText && (
          <button
            type="button"
            aria-label="Clear map search"
            onClick={() => {
              setQueryText('');
              setSuggestions([]);
              lastQueryRef.current = '';
              setIsOpen(false);
            }}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {searchError && (
        <p className="mt-1 text-xs text-rose-600 bg-white/95 rounded px-2 py-1 border border-rose-100">
          {searchError}
        </p>
      )}
      {isOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden divide-y divide-slate-100"
        >
          {suggestions.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handlePick(item)}
                className="w-full text-left px-3 py-2.5 hover:bg-blue-50 transition-colors"
              >
                <div className="text-sm font-medium text-slate-900 truncate">{item.label}</div>
                {item.sublabel && (
                  <div className="text-xs text-slate-500 truncate">{item.sublabel}</div>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Interactive municipal coordinate grid fallback shown only if the Google Maps
 * API key is absent or blocked by quota/network restrictions.
 */
function FallbackSpatialGrid({
  grievances,
  selectedId,
  onSelectGrievance,
  pickerMode,
  pickedCoords,
  onPickLocation,
  heightClass,
  reason,
}: {
  grievances: Grievance[];
  selectedId?: string | null;
  onSelectGrievance?: (grievance: Grievance) => void;
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickLocation?: (coords: { lat: number; lng: number; address?: string }) => void;
  heightClass: string;
  reason: string;
}) {
  const minLat = 14.442;
  const maxLat = 14.492;
  const minLng = 75.898;
  const maxLng = 75.956;

  const project = (lat: number, lng: number) => ({
    left: `${Math.max(4, Math.min(96, ((lng - minLng) / (maxLng - minLng)) * 100))}%`,
    top: `${Math.max(6, Math.min(94, (1 - (lat - minLat) / (maxLat - minLat)) * 100))}%`,
  });

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pickerMode || !onPickLocation) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xRatio = (e.clientX - rect.left) / rect.width;
    const yRatio = (e.clientY - rect.top) / rect.height;
    const lng = minLng + xRatio * (maxLng - minLng);
    const lat = maxLat - yRatio * (maxLat - minLat);
    onPickLocation({
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
    });
  };

  return (
    <div
      className={`relative w-full ${heightClass} rounded-xl border border-slate-200 overflow-hidden bg-gradient-to-br from-[#EFF6FF] via-[#F8FAFC] to-[#ECFDF5]`}
      onClick={handleSurfaceClick}
      role={pickerMode ? 'application' : undefined}
      aria-label="City incident coordinate grid"
    >
      <div
        className="absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            'linear-gradient(to right, #CBD5E1 1px, transparent 1px), linear-gradient(to bottom, #CBD5E1 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />
      <div className="relative z-10 flex items-center justify-between px-4 py-2.5 bg-white/90 border-b border-slate-200 text-xs text-slate-600">
        <span className="font-medium text-slate-800">{reason}</span>
        <span className="font-mono tabular-nums">{grievances.length} plotted</span>
      </div>
      {grievances.map((g) => {
        const pos = project(g.lat, g.lng);
        const active = selectedId === g.id;
        return (
          <button
            key={g.id}
            type="button"
            onClick={(ev) => {
              ev.stopPropagation();
              onSelectGrievance?.(g);
            }}
            aria-label={`View ${g.trackingId}: ${g.title}`}
            style={{
              left: pos.left,
              top: pos.top,
              backgroundColor: SEVERITY_HEX[g.severity],
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 border-white shadow-md flex items-center justify-center text-white transition-transform hover:scale-110 ${
              active ? 'scale-125 ring-4 ring-[#2563EB]/30 z-20' : 'z-10'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
          </button>
        );
      })}
      {pickedCoords && (
        <div
          style={project(pickedCoords.lat, pickedCoords.lng)}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#7C3AED] border-2 border-white shadow-lg flex items-center justify-center text-white z-30"
        >
          <Crosshair className="w-4 h-4" />
        </div>
      )}
    </div>
  );
}

export function CityMap({
  grievances,
  selectedId = null,
  onSelectGrievance,
  heightClass = 'h-[440px]',
  pickerMode = false,
  pickedCoords = null,
  onPickLocation,
  showSearch = false,
  quotaExceeded = false,
  centerOverride = null,
}: CityMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [infoItem, setInfoItem] = useState<Grievance | null>(null);
  const [panTarget, setPanTarget] = useState<{ lat: number; lng: number } | null>(null);

  const selectedGrievance = useMemo(
    () => grievances.find((g) => g.id === selectedId) ?? null,
    [grievances, selectedId],
  );

  useEffect(() => {
    if (selectedGrievance) {
      setInfoItem(selectedGrievance);
      setPanTarget({ lat: selectedGrievance.lat, lng: selectedGrievance.lng });
    }
  }, [selectedGrievance]);

  useEffect(() => {
    if (centerOverride) {
      setPanTarget(centerOverride);
    }
  }, [centerOverride]);

  if (!apiKey || quotaExceeded) {
    return (
      <FallbackSpatialGrid
        grievances={grievances}
        selectedId={selectedId}
        onSelectGrievance={onSelectGrievance}
        pickerMode={pickerMode}
        pickedCoords={pickedCoords}
        onPickLocation={onPickLocation}
        heightClass={heightClass}
        reason={
          quotaExceeded
            ? 'Google Maps quota reached — showing coordinate grid'
            : 'Map preview grid active'
        }
      />
    );
  }

  return (
    <div className={`relative w-full ${heightClass} rounded-xl border border-slate-200 overflow-hidden bg-slate-100`}>
      {showSearch && (
        <div className="absolute top-3 left-3 right-3 z-20 flex items-start justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto flex-1 max-w-sm">
            <PlacesSearchControl
              onSelectPlace={(loc) => {
                setPanTarget({ lat: loc.lat, lng: loc.lng });
                if (pickerMode && onPickLocation) {
                  onPickLocation(loc);
                }
              }}
            />
          </div>
          {pickerMode && (
            <div className="pointer-events-auto hidden sm:flex items-center gap-1.5 bg-white/95 border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 shadow-sm">
              <Crosshair className="w-3.5 h-3.5 text-[#7C3AED]" />
              Click map to drop pin
            </div>
          )}
        </div>
      )}

      <GoogleMap
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        defaultCenter={pickedCoords ?? DEFAULT_CITY_CENTER}
        defaultZoom={14}
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={true}
        className="w-full h-full"
        onClick={(ev) => {
          if (pickerMode && onPickLocation && ev.detail.latLng) {
            const lat = Number(ev.detail.latLng.lat.toFixed(5));
            const lng = Number(ev.detail.latLng.lng.toFixed(5));
            onPickLocation({ lat, lng });
          } else {
            setInfoItem(null);
          }
        }}
      >
        <MapCameraController center={panTarget} zoom={panTarget ? 15 : undefined} />

        {grievances.map((g) => {
          const isSelected = selectedId === g.id;
          const color = g.status === 'Resolved' ? '#059669' : SEVERITY_HEX[g.severity];
          return (
            <AdvancedMarker
              key={g.id}
              position={{ lat: g.lat, lng: g.lng }}
              title={`${g.trackingId} · ${g.title}`}
              zIndex={isSelected ? 50 : g.severity === 'Critical' ? 30 : 10}
              onClick={() => {
                setInfoItem(g);
                onSelectGrievance?.(g);
              }}
            >
              <div
                style={{ backgroundColor: color }}
                className={`flex items-center justify-center rounded-full border-2 border-white text-white shadow-md transition-transform ${
                  isSelected ? 'w-9 h-9 scale-110 ring-4 ring-[#2563EB]/30' : 'w-7 h-7 hover:scale-110'
                }`}
              >
                <span className="text-[10px] font-bold font-mono leading-none">
                  {g.status === 'Resolved' ? '✓' : g.severity[0]}
                </span>
              </div>
            </AdvancedMarker>
          );
        })}

        {pickedCoords && (
          <AdvancedMarker
            position={pickedCoords}
            title="Selected report location"
            zIndex={60}
          >
            <div className="w-9 h-9 rounded-full bg-[#7C3AED] border-2 border-white text-white shadow-lg flex items-center justify-center">
              <Crosshair className="w-4 h-4" />
            </div>
          </AdvancedMarker>
        )}

        {infoItem && !pickerMode && (
          <InfoWindow
            position={{ lat: infoItem.lat, lng: infoItem.lng }}
            pixelOffset={[0, -34]}
            onCloseClick={() => setInfoItem(null)}
          >
            <div className="max-w-[240px] p-1 font-sans">
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500">
                <span>{infoItem.trackingId}</span>
                <span aria-hidden="true">·</span>
                <span
                  style={{ color: SEVERITY_HEX[infoItem.severity] }}
                  className="font-semibold"
                >
                  {infoItem.severity}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-slate-900 leading-snug">
                {infoItem.title}
              </p>
              <p className="mt-1 text-xs text-slate-600">{infoItem.address}</p>
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span>{infoItem.status}</span>
                <span className="font-mono tabular-nums">{getSlaRemainingLabel(infoItem)}</span>
              </div>
              {onSelectGrievance && (
                <button
                  type="button"
                  onClick={() => onSelectGrievance(infoItem)}
                  className="mt-2.5 w-full text-center px-3 py-1.5 rounded-md bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] transition-colors"
                >
                  View Details
                </button>
              )}
            </div>
          </InfoWindow>
        )}
      </GoogleMap>
    </div>
  );
}
