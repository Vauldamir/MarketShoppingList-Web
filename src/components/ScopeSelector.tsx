import type { DataCenter, Scope, World } from "../api/universalis";

export function parseScopeValue(value: string): { scope: Scope; name: string } {
  const i = value.indexOf(":");
  return { scope: value.slice(0, i) as Scope, name: value.slice(i + 1) };
}

interface Props {
  dataCenters: DataCenter[];
  worlds: World[];
  value: string;
  onChange: (value: string) => void;
}

export function ScopeSelector({ dataCenters, worlds, value, onChange }: Props) {
  const worldName = new Map(worlds.map((w) => [w.id, w.name]));
  const regions = [...new Set(dataCenters.map((dc) => dc.region))];

  return (
    <select
      className="scope-selector"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Market scope"
    >
      <optgroup label="Regions">
        {regions.map((r) => (
          <option key={r} value={`region:${r}`}>
            {r.replace(/-/g, " ")}
          </option>
        ))}
      </optgroup>
      {dataCenters.map((dc) => (
        <optgroup key={dc.name} label={`${dc.name} (${dc.region.replace(/-/g, " ")})`}>
          <option value={`dc:${dc.name}`}>All of {dc.name}</option>
          {dc.worlds
            .filter((id) => worldName.has(id))
            .map((id) => (
              <option key={id} value={`world:${worldName.get(id)}`}>
                {worldName.get(id)}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}
