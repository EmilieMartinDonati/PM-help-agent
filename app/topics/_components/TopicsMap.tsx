"use client";

import { hierarchy, pack, type HierarchyCircularNode } from "d3-hierarchy";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildTopicTree, type MapNode } from "../_lib/topics-map";
import { NATURE_LABELS, type Topic, type TopicNature } from "../_lib/types";

/*
 * Sujets as a map: one circle per module, one per feature inside, one bubble
 * per topic (size = number of feedbacks, color = nature). Shows where bugs,
 * questions and requests pile up on the same feature. d3-hierarchy computes
 * the circles; React draws them, like MatrixView.
 */

export const NATURE_FILL: Record<TopicNature, { fill: string; dot: string }> = {
  request: { fill: "fill-blue-500", dot: "bg-blue-500" },
  bug: { fill: "fill-orange-500", dot: "bg-orange-500" },
  usage: { fill: "fill-violet-500", dot: "bg-violet-500" },
  opinion: { fill: "fill-emerald-500", dot: "bg-emerald-500" },
};

/** A packing is round: drawn in a centered square, as large as the width allows. */
const MIN_SIDE = 480;
const MAX_SIDE = 900;

type Circle = HierarchyCircularNode<MapNode>;

interface TopicsMapProps {
  topics: Topic[];
  names: Record<string, string>;
  /** Topics that don't match are dimmed, not removed: the map keeps its shape. */
  matches: (topic: Topic) => boolean;
  onSelect: (id: string) => void;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export default function TopicsMap({ topics, names, matches, onSelect }: TopicsMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<{ circle: Circle; x: number; y: number } | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const side = Math.max(MIN_SIDE, Math.min(MAX_SIDE, width));
  const offsetX = Math.max(0, (width - side) / 2);

  const circles = useMemo(() => {
    if (width === 0 || topics.length === 0) return [];
    const root = hierarchy<MapNode>(buildTopicTree(topics, names), (n) => (n.kind === "topic" ? undefined : n.children))
      .sum((n) => (n.kind === "topic" ? n.value : 0))
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    return pack<MapNode>()
      .size([side, side])
      // Room between circles for the labels, written just above each circle.
      .padding((n) => (n.depth === 0 ? 26 : n.depth === 1 ? 16 : 3))(root)
      .descendants()
      .slice(1);
  }, [topics, names, width, side]);

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-xs text-zinc-500">
        {(Object.keys(NATURE_FILL) as TopicNature[]).map((nature) => (
          <span key={nature} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${NATURE_FILL[nature].dot}`} aria-hidden="true" />
            {NATURE_LABELS[nature]}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-red-600" aria-hidden="true" />
          Bug critique
        </span>
        <span className="ml-auto">Taille : nombre de feedbacks · un clic ouvre le sujet</span>
      </div>

      <div ref={box} className="relative" onMouseLeave={() => setHover(null)}>
        {width > 0 && (
          <svg width={width} height={side} role="group" aria-label="Carte des sujets par module et fonctionnalité">
            <g transform={`translate(${offsetX},0)`}>
            {circles.map((c) => {
              const node = c.data;
              if (node.kind === "module" || node.kind === "feature") {
                const isModule = node.kind === "module";
                return (
                  <g key={node.id} transform={`translate(${c.x},${c.y})`}>
                    <circle
                      r={c.r}
                      className={isModule ? "fill-zinc-50 stroke-zinc-300 dark:fill-zinc-900 dark:stroke-zinc-700" : "fill-white stroke-zinc-200 dark:fill-zinc-950 dark:stroke-zinc-800"}
                      strokeWidth={isModule ? 1 : 0.75}
                    >
                      <title>{node.name || "Sans fonctionnalité"}</title>
                    </circle>
                    {isModule ? (
                      <text y={-c.r - 7} textAnchor="middle" className="pointer-events-none fill-zinc-800 text-[13px] font-semibold dark:fill-zinc-200">
                        {truncate(node.name, Math.max(8, Math.floor(c.r / 3)))}
                      </text>
                    ) : (
                      node.name &&
                      c.r > 26 && (
                        <text y={-c.r - 4} textAnchor="middle" className="pointer-events-none fill-zinc-500 text-[11px] dark:fill-zinc-400">
                          {truncate(node.name, Math.max(6, Math.floor(c.r / 3)))}
                        </text>
                      )
                    )}
                  </g>
                );
              }
              if (node.kind !== "topic") return null;
              const { topic } = node;
              const lit = matches(topic);
              return (
                <g
                  key={node.id}
                  transform={`translate(${c.x},${c.y})`}
                  role="button"
                  tabIndex={lit ? 0 : -1}
                  aria-label={`${topic.title}, ${NATURE_LABELS[topic.nature]}, ${topic.stats.requests} feedback${topic.stats.requests > 1 ? "s" : ""}${topic.critical ? ", critique" : ""}`}
                  onClick={() => onSelect(topic.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelect(topic.id);
                    }
                  }}
                  onMouseMove={(event) => {
                    const rect = box.current?.getBoundingClientRect();
                    if (rect) setHover({ circle: c, x: event.clientX - rect.left, y: event.clientY - rect.top });
                  }}
                  className={`cursor-pointer outline-none transition-opacity focus-visible:[&>circle]:stroke-zinc-900 dark:focus-visible:[&>circle]:stroke-zinc-100 ${lit ? "opacity-90 hover:opacity-100" : "opacity-15"}`}
                >
                  <circle
                    r={c.r}
                    className={`${NATURE_FILL[topic.nature].fill} ${topic.critical ? "stroke-red-600" : "stroke-transparent"}`}
                    strokeWidth={topic.critical ? 3 : 2}
                  />
                  {c.r > 13 && (
                    <text dy="0.35em" textAnchor="middle" className="pointer-events-none fill-white text-[12px] font-semibold">
                      {topic.stats.requests}
                    </text>
                  )}
                </g>
              );
            })}
            </g>
          </svg>
        )}

        {hover && hover.circle.data.kind === "topic" && (
          <div
            className="pointer-events-none absolute z-10 max-w-72 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
            style={{ left: Math.min(hover.x + 14, width - 290), top: hover.y + 14 }}
          >
            <div className="font-semibold">{hover.circle.data.topic.title}</div>
            <div className="mt-0.5 text-xs text-zinc-500">
              {NATURE_LABELS[hover.circle.data.topic.nature]} · {hover.circle.data.topic.stats.requests} feedback{hover.circle.data.topic.stats.requests > 1 ? "s" : ""} ·{" "}
              {hover.circle.data.topic.companies} client{hover.circle.data.topic.companies > 1 ? "s" : ""}
              {hover.circle.data.topic.critical && <span className="font-semibold text-red-600"> · critique</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
