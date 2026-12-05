import { Flag } from "lucide-react";
import { raceLapCounts, type RaceLaps } from "./raceView";
import "./raceLaps.css";

export function RaceLapSelect({ value, onChange, disabled = false }: { value: RaceLaps; onChange: (laps: RaceLaps) => void; disabled?: boolean }) {
  return <label className="race-lap-select">Vueltas<select aria-label="Vueltas de la carrera" value={value} disabled={disabled}
    onChange={event => onChange(Number(event.target.value) as RaceLaps)}>
    {raceLapCounts.map(laps => <option value={laps} key={laps}>{laps} {laps === 1 ? "vuelta" : "vueltas"}</option>)}
  </select></label>;
}

export function RaceLapIndicator({ lap, laps, finished = false }: { lap: number; laps: RaceLaps; finished?: boolean }) {
  return <span className="race-lap-indicator">
    <Flag size={15} aria-hidden="true" />
    <b>{finished ? "Meta" : `Vuelta ${lap}/${laps}`}</b>
    <span className="race-lap-indicator__marks" aria-hidden="true">
      {raceLapCounts.slice(0, laps).map(value => <i key={value} data-state={finished || value < lap ? "done" : value === lap ? "current" : "next"} />)}
    </span>
  </span>;
}
