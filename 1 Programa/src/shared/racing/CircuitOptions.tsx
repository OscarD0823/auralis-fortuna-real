import { circuitIds, f1Circuits } from "./f1Circuits";

export function CircuitOptions() {
  return <>
    <optgroup label="F1 2021 y 2026">
      {circuitIds.filter(id => f1Circuits[id].years.length === 2).map(id => <option value={id} key={id}>{f1Circuits[id].name}</option>)}
    </optgroup>
    <optgroup label="F1 2026">
      {circuitIds.filter(id => f1Circuits[id].years.length === 1 && f1Circuits[id].years[0] === 2026)
        .map(id => <option value={id} key={id}>{f1Circuits[id].name}</option>)}
    </optgroup>
    <optgroup label="F1 2021">
      {circuitIds.filter(id => f1Circuits[id].years.length === 1 && f1Circuits[id].years[0] === 2021)
        .map(id => <option value={id} key={id}>{f1Circuits[id].name}</option>)}
    </optgroup>
  </>;
}
