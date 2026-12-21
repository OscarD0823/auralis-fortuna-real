import { useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

const roomyLayout = "(min-width: 64rem) and (min-height: 48rem)";
const hasRoom = () => window.matchMedia(roomyLayout).matches;

function subscribeToLayout(listener: () => void) {
  const query = window.matchMedia(roomyLayout);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

export function ResponsiveRaceSettings({ label, detail, children }: {
  label: string;
  detail?: string;
  children: ReactNode;
}) {
  const roomy = useSyncExternalStore(subscribeToLayout, hasRoom);
  const [preference, setPreference] = useState<boolean | null>(null);
  const expanded = preference ?? roomy;

  return (
    <details className="content-disclosure race-settings" open={expanded} onToggle={(event) => {
      const open = event.currentTarget.open;
      if (open !== expanded) setPreference(open);
    }}>
      <summary>
        <SlidersHorizontal size={17} />
        <span>{label}</span>
        {detail && <small>{detail}</small>}
        <ChevronDown size={16} />
      </summary>
      <div className="race-settings__fields">{children}</div>
    </details>
  );
}
