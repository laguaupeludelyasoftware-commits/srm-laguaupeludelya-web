import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Button, Field, Notice } from '../../components/ui';

type Result = { display_name: string; lat: string; lon: string };
function coordinates(value: string) {
  const pair = value.split(',').map((s) => s.trim());
  if (pair.length !== 2 || pair.some((v) => !v || !Number.isFinite(Number(v)))) return;
  const [lat, lng] = pair.map(Number);
  if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return L.latLng(lat, lng);
}
export function LocationPicker({ initial }: { initial: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(initial);
  const [results, setResults] = useState<Result[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lastSearch = useRef(0);
  const move = useRef<(p: L.LatLng) => void>(() => {});
  useEffect(() => {
    if (!host.current) return;
    const point = coordinates(initial);
    const map = L.map(host.current).setView(point ?? [39.47, -6.37], point ? 18 : 13);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    const marker = L.marker(map.getCenter(), {
      draggable: true,
      title: 'Entrada del local',
      icon: L.divIcon({ className: 'business-pin', iconSize: [24, 24], iconAnchor: [12, 12] }),
    });
    if (point) marker.addTo(map);
    function select(p: L.LatLng) {
      const position = p.wrap();
      marker.setLatLng(position).addTo(map);
      setValue(position.lat.toFixed(6) + ', ' + position.lng.toFixed(6));
      setMessage('');
      setResults([]);
    }
    move.current = (p) => {
      select(p);
      map.setView(p, 18);
    };
    map.on('click', (e) => select(e.latlng));
    marker.on('dragend', () => select(marker.getLatLng()));
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(host.current);
    return () => {
      observer.disconnect();
      map.remove();
    };
  }, [initial]);
  async function search() {
    const point = coordinates(value);
    if (point) {
      move.current(point);
      return;
    }
    if (!value.trim() || busy || Date.now() - lastSearch.current < 1100) return;
    lastSearch.current = Date.now();
    setBusy(true);
    setResults([]);
    setMessage('');
    try {
      const response = await fetch(
        'https://nominatim.openstreetmap.org/search?' +
          new URLSearchParams({ q: value, format: 'jsonv2', limit: '4', countrycodes: 'es' }),
      );
      if (!response.ok) throw Error();
      const found: Result[] = await response.json();
      setResults(found);
      if (!found.length)
        setMessage('Sin resultados. Añade la localidad o pulsa directamente en el mapa.');
    } catch {
      setMessage(
        'No se pudo buscar la dirección. Puedes pegar las coordenadas o elegir la entrada en el mapa.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="form-stack">
      <Field
        label="Ubicación en el mapa"
        htmlFor="business-map-location"
        hint="Busca una dirección y selecciona un resultado. Pulsa en el mapa o arrastra el marcador para ajustar la entrada."
      >
        <input
          id="business-map-location"
          name="mapLocation"
          value={value}
          onChange={(e) => {
            setResults([]);
            setValue(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void search();
            }
          }}
          maxLength={300}
          required
        />
      </Field>
      <Button type="button" variant="outline" disabled={busy} onClick={() => void search()}>
        {busy ? 'Buscando…' : 'Buscar en el mapa'}
      </Button>
      {message && <Notice>{message}</Notice>}
      {results.map((r) => (
        <Button
          type="button"
          variant="outline"
          key={r.lat + ',' + r.lon}
          onClick={() => move.current(L.latLng(Number(r.lat), Number(r.lon)))}
        >
          {r.display_name}
        </Button>
      ))}
      <div
        ref={host}
        style={{ height: 260, zIndex: 0 }}
        aria-label="Mapa de la entrada del local"
      />
    </div>
  );
}
