"use client";

import { useState } from "react";
import { EFFORT_SCALE, effectiveReach, IMPACT_SCALE } from "../_lib/rice";
import type { Evolution, EvolutionKind } from "../_lib/types";
import { QUADRANT_META, QUADRANT_STYLE } from "./ui";

interface MatrixViewProps {
  evolutions: Evolution[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Split or merge mode: every bubble is highlighted as selectable. */
  picking?: boolean;
  /** Bubbles already picked (merge: the first one). */
  pickedIds?: string[];
}

const W = 1000;
const H = 540;
const PLOT = { left: 90, right: 980, top: 24, bottom: 470 };
const COLS = EFFORT_SCALE.length;
const ROWS = IMPACT_SCALE.length;
const cellW = (PLOT.right - PLOT.left) / COLS;
const cellH = (PLOT.bottom - PLOT.top) / ROWS;
// Low effort = XS to M, high impact = Fort and above (same rule as quadrantOf).
const splitX = PLOT.left + 3 * cellW;
const splitY = PLOT.bottom - 3 * cellH;

const BUBBLE: Record<EvolutionKind, string> = {
  new_feature:
    "fill-violet-200 stroke-violet-500 dark:fill-violet-900 dark:stroke-violet-400",
  improvement:
    "fill-sky-200 stroke-sky-500 dark:fill-sky-900 dark:stroke-sky-400",
  already_exists:
    "fill-amber-200 stroke-amber-500 dark:fill-amber-900 dark:stroke-amber-400",
};

function truncate(text: string, max = 22): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export default function MatrixView({
  evolutions,
  selectedId,
  onSelect,
  picking = false,
  pickedIds = [],
}: MatrixViewProps) {
  // The bubble under the pointer (or focused): its full title, above everything.
  const [hovered, setHovered] = useState<string | null>(null);
  // Bubbles sharing a cell are spread around its centre.
  const cells = new Map<string, Evolution[]>();
  for (const e of evolutions) {
    const col = Math.max(
      0,
      EFFORT_SCALE.findIndex((s) => s.value === e.rice.effort),
    );
    const row = Math.max(
      0,
      IMPACT_SCALE.findIndex((s) => s.value === e.rice.impact),
    );
    const key = `${col}:${row}`;
    cells.set(key, [...(cells.get(key) ?? []), e]);
  }
  const bubbles = [...cells.entries()].flatMap(([key, items]) => {
    const [col, row] = key.split(":").map(Number);
    const cx = PLOT.left + (col + 0.5) * cellW;
    const cy = PLOT.bottom - (row + 0.5) * cellH;
    return items.map((e, k) => {
      const angle = (2 * Math.PI * k) / items.length - Math.PI / 2;
      const spread = items.length > 1 ? Math.min(cellW, cellH) * 0.28 : 0;
      const reach = effectiveReach(e.rice, e.stats);
      return {
        evolution: e,
        x: cx + spread * Math.cos(angle),
        y: cy + spread * Math.sin(angle),
        r: Math.min(40, 10 + 7 * Math.sqrt(reach)),
        reach,
      };
    });
  });

  const quadrant = (
    x: number,
    y: number,
    w: number,
    h: number,
    className: string,
    key: keyof typeof QUADRANT_META,
    align: "start" | "end",
    top: boolean,
  ) => (
    <g>
      <rect x={x} y={y} width={w} height={h} className={className} />
      <text
        x={align === "start" ? x + 14 : x + w - 14}
        y={top ? y + 24 : y + h - 14}
        textAnchor={align}
        className="fill-zinc-700 text-[15px] font-semibold dark:fill-zinc-300"
      >
        {QUADRANT_META[key].label}
        <tspan className="fill-zinc-500 text-[12px] font-normal" dx={8}>
          {QUADRANT_META[key].hint}
        </tspan>
      </text>
    </g>
  );

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full"
          role="img"
          aria-label="Matrice impact effort des évolutions"
        >
          <title>
            Impact en ordonnée, effort en abscisse ; la taille des bulles est le
            reach
          </title>
          {quadrant(
            PLOT.left,
            PLOT.top,
            splitX - PLOT.left,
            splitY - PLOT.top,
            QUADRANT_STYLE.quick_win.area,
            "quick_win",
            "start",
            true,
          )}
          {quadrant(
            splitX,
            PLOT.top,
            PLOT.right - splitX,
            splitY - PLOT.top,
            QUADRANT_STYLE.big_bet.area,
            "big_bet",
            "end",
            true,
          )}
          {quadrant(
            PLOT.left,
            splitY,
            splitX - PLOT.left,
            PLOT.bottom - splitY,
            QUADRANT_STYLE.fill_in.area,
            "fill_in",
            "start",
            false,
          )}
          {quadrant(
            splitX,
            splitY,
            PLOT.right - splitX,
            PLOT.bottom - splitY,
            QUADRANT_STYLE.money_pit.area,
            "money_pit",
            "end",
            false,
          )}

          <line
            x1={PLOT.left}
            y1={PLOT.bottom}
            x2={PLOT.right}
            y2={PLOT.bottom}
            className="stroke-zinc-400"
          />
          <line
            x1={PLOT.left}
            y1={PLOT.top}
            x2={PLOT.left}
            y2={PLOT.bottom}
            className="stroke-zinc-400"
          />
          {EFFORT_SCALE.map((s, i) => (
            <text
              key={s.label}
              x={PLOT.left + (i + 0.5) * cellW}
              y={PLOT.bottom + 22}
              textAnchor="middle"
              className="fill-zinc-500 text-[13px]"
            >
              {s.label}
            </text>
          ))}
          {IMPACT_SCALE.map((s, i) => (
            <text
              key={s.label}
              x={PLOT.left - 10}
              y={PLOT.bottom - (i + 0.5) * cellH + 4}
              textAnchor="end"
              className="fill-zinc-500 text-[13px]"
            >
              {s.label}
            </text>
          ))}
          <text
            x={(PLOT.left + PLOT.right) / 2}
            y={H - 14}
            textAnchor="middle"
            className="fill-zinc-600 text-[14px] font-medium dark:fill-zinc-400"
          >
            Effort →
          </text>
          <text
            x={18}
            y={(PLOT.top + PLOT.bottom) / 2}
            textAnchor="middle"
            transform={`rotate(-90 18 ${(PLOT.top + PLOT.bottom) / 2})`}
            className="fill-zinc-600 text-[14px] font-medium dark:fill-zinc-400"
          >
            Impact →
          </text>

          {bubbles.map(({ evolution, x, y, r, reach }) => {
            const picked = pickedIds.includes(evolution.id);
            const selected = evolution.id === selectedId || picked;
            return (
              <g
                key={evolution.id}
                role="button"
                tabIndex={0}
                aria-label={`${picking ? (picked ? "Choisie : " : "Choisir ") : ""}${evolution.title}, ${reach} de reach${evolution.poToReview.length ? ", RICE à revoir" : ""}`}
                aria-pressed={picking ? picked : undefined}
                onClick={() => onSelect(evolution.id)}
                onMouseEnter={() => setHovered(evolution.id)}
                onMouseLeave={() =>
                  setHovered((h) => (h === evolution.id ? null : h))
                }
                onFocus={() => setHovered(evolution.id)}
                onBlur={() =>
                  setHovered((h) => (h === evolution.id ? null : h))
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(evolution.id);
                  }
                }}
                className={`cursor-pointer outline-none ${picking && !picked ? "group/pick" : ""}`}
              >
                {picking && (
                  // Selectable: a ring around each bubble, solid once picked.
                  <circle
                    cx={x}
                    cy={y}
                    r={r + 6}
                    className={
                      picked
                        ? "fill-none stroke-zinc-900 stroke-[3] dark:stroke-zinc-100"
                        : "fill-zinc-900/5 stroke-zinc-900 stroke-2 [stroke-dasharray:5_4] group-hover/pick:fill-zinc-900/15 dark:fill-white/5 dark:stroke-zinc-100"
                    }
                  />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={r}
                  className={`${BUBBLE[evolution.kind]} ${selected ? "stroke-[3]" : "stroke-[1.5]"}`}
                />
                {picked && (
                  <g>
                    <circle
                      cx={x - r * 0.72}
                      cy={y - r * 0.72}
                      r={9}
                      className="fill-zinc-900 dark:fill-zinc-100"
                    />
                    <path
                      d={`M ${x - r * 0.72 - 4} ${y - r * 0.72} l 3 3 l 5 -6`}
                      className="fill-none stroke-white stroke-2 dark:stroke-zinc-900"
                    />
                  </g>
                )}
                {evolution.poToReview.length > 0 && (
                  // "RICE à revoir": a correction of the PO the agent no longer agrees with.
                  <circle
                    cx={x + r * 0.72}
                    cy={y - r * 0.72}
                    r={6}
                    className="fill-amber-500 stroke-white stroke-2 dark:stroke-zinc-950"
                  >
                    <title>RICE à revoir</title>
                  </circle>
                )}
                <text
                  x={x}
                  y={y + 5}
                  textAnchor="middle"
                  className="pointer-events-none fill-zinc-900 text-[14px] font-semibold dark:fill-zinc-100"
                >
                  {reach}
                </text>
                <text
                  x={x}
                  y={y + r + 13}
                  textAnchor="middle"
                  className={`pointer-events-none text-[11px] transition-opacity ${hovered === evolution.id ? "opacity-0" : ""} ${selected ? "fill-zinc-900 font-semibold dark:fill-zinc-100" : "fill-zinc-600 dark:fill-zinc-400"}`}
                >
                  {truncate(evolution.title)}
                </text>
              </g>
            );
          })}
        </svg>
        {(() => {
          const b = bubbles.find((x) => x.evolution.id === hovered);
          if (!b) return null;
          // Placed in the same coordinates as the SVG (it scales with the width).
          return (
            <div
              role="tooltip"
              className="pointer-events-none absolute z-10 max-w-72 -translate-x-1/2 rounded-md bg-zinc-900 px-2.5 py-1.5 text-center text-xs font-medium text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900"
              style={{
                left: `${(b.x / W) * 100}%`,
                top: `${((b.y + b.r + 6) / H) * 100}%`,
              }}
            >
              {b.evolution.title}
            </div>
          );
        })()}
      </div>
      <p className="px-2 pb-1 text-xs text-zinc-500">
        Taille et chiffre de la bulle : reach (par défaut, le nombre de
        demandes). Couleur :{" "}
        <span className="text-violet-600">nouveau besoin</span>,{" "}
        <span className="text-sky-600">amélioration</span>,{" "}
        <span className="text-amber-600">existe déjà</span>. Cliquez sur une
        bulle pour la détailler.
      </p>
    </div>
  );
}
