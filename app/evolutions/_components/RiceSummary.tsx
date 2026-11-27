import { CONFIDENCE_SCALE, EFFORT_SCALE, effectiveReach, IMPACT_SCALE } from "../_lib/rice";
import type { Rice } from "../_lib/types";

const labelOf = (scale: readonly { value: number; label: string }[], value: number) => scale.find((s) => s.value === value)?.label ?? String(value);

/** Read-only RICE values, for the cards of the list. */
export default function RiceSummary({ rice, requests }: { rice: Rice; requests: number }) {
  const items = [
    { label: "Reach", value: String(effectiveReach(rice, { requests })) },
    { label: "Impact", value: labelOf(IMPACT_SCALE, rice.impact) },
    { label: "Confiance", value: labelOf(CONFIDENCE_SCALE, rice.confidence) },
    { label: "Effort", value: labelOf(EFFORT_SCALE, rice.effort) },
  ];
  return (
    <dl className="flex flex-wrap gap-2 text-xs">
      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-1 dark:bg-zinc-800">
          <dt className="text-zinc-500">{item.label}</dt>
          <dd className="font-semibold text-zinc-800 dark:text-zinc-200">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
