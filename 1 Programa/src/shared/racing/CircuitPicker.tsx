import { Shuffle } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { circuitGroups, seasonYears, type CircuitYear } from "./circuitGroups";
import { circuitIds, isCircuitId, raceCircuits, type CircuitId } from "./circuits";
import { nextCircuitInTour } from "./circuitTour";
import "./circuitPicker.css";

interface CircuitPickerProps<T extends string> {
  game: "karts" | "patos" | "canicas";
  value: CircuitId | T;
  variant?: string;
  label: ReactNode;
  accessibleLabel: string;
  originalMaps: Readonly<Record<T, string>>;
  disabled: boolean;
  onSelect: (id: CircuitId | T, generateVariant: boolean) => void;
}

const groupForCircuit = (id: string) => circuitGroups.find(group => group.ids.some(circuit => circuit === id))?.id ?? "original";
const mapCredits = new URL("./data/creditos.md?no-inline", import.meta.url).href;
const osmData = new URL("./data/circuitos-osm.json", import.meta.url).href;
const historicalData = new URL("./data/circuitos-historicos.json", import.meta.url).href;

function readVisited(key: string) {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(value)) return new Set(value.filter((id): id is CircuitId => typeof id === "string" && isCircuitId(id)));
  } catch {
    // Browsing also works with storage disabled.
  }
  return new Set<CircuitId>();
}

export function CircuitPicker<T extends string>({ game, value, variant, label, accessibleLabel, originalMaps, disabled, onSelect }: CircuitPickerProps<T>) {
  const visitedKey = `fortuna:circuit-tour:${game}`;
  const summaryId = useId();
  const [group, setGroup] = useState(() => groupForCircuit(value));
  const [season, setSeason] = useState<CircuitYear | "all">("all");
  const [visited, setVisited] = useState(() => readVisited(visitedKey));
  const realLayout = isCircuitId(value);
  const selectedCourse = realLayout ? raceCircuits[value] : undefined;
  const exhausted = visited.size >= circuitIds.length;

  useEffect(() => {
    if (!isCircuitId(value) || variant) return;
    setVisited(previous => previous.has(value) ? previous : new Set([...previous, value]));
  }, [value, variant]);

  useEffect(() => {
    try { localStorage.setItem(visitedKey, JSON.stringify([...visited])); }
    catch { /* The current session keeps its progress. */ }
  }, [visited, visitedKey]);

  const championship = circuitGroups.find(item => item.id === group);
  const groupIds = season !== "all" && championship?.seasons ? championship.seasons[season] : championship?.ids ?? [];
  const routes = group === "original" ? Object.entries(originalMaps) as [T, string][]
    : groupIds.map(id => [id, raceCircuits[id].name] as const);
  const hasSelection = routes.some(([id]) => id === value);

  const pickAnother = () => {
    const next = nextCircuitInTour(circuitIds, visited, value);
    if (!next) return;
    if (!groupIds.includes(next.id)) {
      if (!championship?.ids.includes(next.id)) setGroup(groupForCircuit(next.id));
      setSeason("all");
    }
    onSelect(next.id, next.variant);
  };

  return <div className="circuit-picker" data-seasons={Boolean(championship?.seasons) || undefined}>
    <label>Campeonato
      <select value={group} onChange={event => {
        setGroup(event.target.value);
        setSeason("all");
      }} disabled={disabled}>
        {circuitGroups.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        <option value="original">Fortuna Real</option>
      </select>
    </label>
    {championship?.seasons && <label>Temporada
      <select value={season} disabled={disabled} onChange={event => {
        setSeason(seasonYears.find(year => String(year) === event.target.value) ?? "all");
      }}>
        <option value="all">Todas</option>
        {seasonYears.map(year => <option value={year} key={year}>{group === "fe" ? `${year - 1}/${String(year).slice(-2)}` : year}</option>)}
      </select>
    </label>}
    <label className="circuit-picker__route">{label}
      <select aria-label={accessibleLabel} value={hasSelection ? value : ""} disabled={disabled}
        onChange={event => {
          const route = routes.find(([id]) => id === event.target.value);
          if (route) onSelect(route[0], false);
        }}>
        {!hasSelection && <option value="" disabled>Elige un trazado</option>}
        {routes.map(([id, name]) => <option key={id} value={id}>
          {championship?.id === "nurburgring" ? name.replace("Nürburgring · ", "") : name}
        </option>)}
      </select>
    </label>
    <button type="button" className="text-button circuit-picker__random" aria-describedby={summaryId} disabled={disabled} onClick={pickAnother}>
      <Shuffle size={15} aria-hidden="true" /> {exhausted ? "Generar otro mapa" : "Otro circuito"}
    </button>
    <small className="circuit-picker__note" id={summaryId} aria-live="polite">
      {exhausted ? "Catálogo recorrido · El siguiente mapa será una variante" : `${visited.size} de ${circuitIds.length} vistos en el catálogo`}
      {selectedCourse?.note && ` · ${selectedCourse.note}`}
      {selectedCourse?.source === "osm" && <> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
        {" · "}<a href={osmData} download="circuitos-osm.json">Datos ODbL</a></>}
      {selectedCourse?.source === "historical" && <> · <a href={mapCredits} target="_blank" rel="noreferrer">Créditos del mapa</a>
        {" · "}<a href={historicalData} download="circuitos-historicos.json">Datos históricos</a></>}
    </small>
  </div>;
}
