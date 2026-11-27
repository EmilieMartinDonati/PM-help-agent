"use client";

import { useField, useFormikContext } from "formik";
import { useId } from "react";
import { useAiHighlight } from "../_lib/ai-highlight";
import { MAX_CRITICITY, MIN_CRITICITY } from "../_lib/types";

type FieldKind = "text" | "textarea" | "criticity" | "date";

interface FieldProps {
  name: string;
  label: string;
  kind?: FieldKind;
  placeholder?: string;
  className?: string;
}

const BASE_INPUT =
  "w-full rounded-md border bg-white px-2.5 py-1.5 text-sm outline-none transition-colors focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 dark:bg-zinc-900 dark:focus:border-zinc-100 dark:focus:ring-zinc-100";

export default function Field({ name, label, kind = "text", placeholder, className = "" }: FieldProps) {
  const id = useId();
  const [field, meta] = useField(name);
  const { submitCount } = useFormikContext();
  const { paths, clear } = useAiHighlight();

  const isAi = paths.has(name);
  const error = (meta.touched || submitCount > 0) && meta.error ? meta.error : undefined;

  const stateClass = error
    ? "border-red-500"
    : isAi
      ? "border-amber-400 bg-amber-50 dark:border-amber-500 dark:bg-amber-950/40"
      : "border-zinc-300 dark:border-zinc-700";

  const onChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (isAi) clear(name);
    field.onChange(event);
  };

  const common = {
    ...field,
    id,
    onChange,
    placeholder,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
    className: `${BASE_INPUT} ${stateClass}`,
  };

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400">
        {label}
        {isAi && (
          <span className="rounded bg-amber-100 px-1 py-px text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-900 dark:text-amber-200">
            IA
          </span>
        )}
      </label>
      {kind === "textarea" ? (
        <textarea {...common} value={field.value ?? ""} rows={2} />
      ) : (
        <input
          {...common}
          value={field.value ?? ""}
          type={kind === "criticity" ? "number" : kind === "date" ? "date" : "text"}
          {...(kind === "criticity" ? { min: MIN_CRITICITY, max: MAX_CRITICITY, step: 1 } : {})}
        />
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
