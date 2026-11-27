"use client";

import { FormikProvider, useFormik } from "formik";
import { useCallback, useMemo, useState } from "react";
import { saveConfiguration } from "../actions";
import { runConfigurationAgent } from "../agent-actions";
import type { ConfigurationAgent } from "../_lib/agent";
import { AiHighlightContext } from "../_lib/ai-highlight";
import { todayIso } from "../_lib/dates";
import type { DataSource } from "../_lib/repository";
import type { ConfigurationFormValues, Module } from "../_lib/types";
import { validateConfiguration } from "../_lib/validation";
import ChatPanel from "./ChatPanel";
import ConfigurationForm from "./ConfigurationForm";

/** Runs on the server: Mistral when MISTRAL_API_KEY is set, the rule-based mock otherwise. */
const serverAgent: ConfigurationAgent = (input) => runConfigurationAgent(input);

const MODULE_FIELDS = ["name", "description", "criticity", "lastUpdateDate"] as const;

/**
 * The agent reports whole items (`modules.3`, `modules.1.features.2`) or single
 * fields. Expand items into their leaf fields so each input can drop its own
 * highlight once the product owner edits it.
 */
function expandPaths(paths: string[], modules: Module[]): string[] {
  const leaves: string[] = [];
  for (const path of paths) {
    const parts = path.split(".");
    const moduleIndex = Number(parts[1]);
    if (parts.length === 2) {
      MODULE_FIELDS.forEach((field) => leaves.push(`${path}.${field}`));
      modules[moduleIndex]?.features.forEach((_, i) =>
        MODULE_FIELDS.forEach((field) => leaves.push(`${path}.features.${i}.${field}`)),
      );
    } else if (parts.length === 4 && parts[2] === "features") {
      MODULE_FIELDS.forEach((field) => leaves.push(`${path}.${field}`));
    } else {
      leaves.push(path);
    }
  }
  return leaves;
}

interface ConfigurationWorkspaceProps {
  initialModules: Module[];
  dataSource: DataSource;
  agent?: ConfigurationAgent;
}

export type SaveStatus = { kind: "idle" } | { kind: "saved"; persisted: boolean } | { kind: "error"; message: string };

export default function ConfigurationWorkspace({
  initialModules,
  dataSource,
  agent = serverAgent,
}: ConfigurationWorkspaceProps) {
  const [aiPaths, setAiPaths] = useState<ReadonlySet<string>>(new Set());
  const [status, setStatus] = useState<SaveStatus>({ kind: "idle" });

  const formik = useFormik<ConfigurationFormValues>({
    initialValues: { modules: initialModules },
    validate: validateConfiguration,
    onSubmit: async (values, helpers) => {
      const result = await saveConfiguration(values).catch(() => ({
        ok: false as const,
        error: "Impossible de joindre le serveur. Réessayez.",
      }));
      if (!result.ok) {
        setStatus({ kind: "error", message: result.error });
        return;
      }
      helpers.resetForm({ values });
      setAiPaths(new Set());
      setStatus({ kind: "saved", persisted: result.persisted });
    },
  });

  const { setValues, setTouched } = formik;
  const currentModules = formik.values.modules;

  const handleAgentMessage = useCallback(
    async (transcript: string) => {
      const result = await agent({ transcript, modules: currentModules, today: todayIso() });
      if (result.changedPaths.length > 0) {
        await setValues({ modules: result.modules }, true);
        await setTouched({}, false);
        const leaves = expandPaths(result.changedPaths, result.modules);
        setAiPaths((prev) => new Set([...prev, ...leaves]));
        setStatus({ kind: "idle" });
      }
      return result.reply;
    },
    [agent, currentModules, setValues, setTouched],
  );

  const highlight = useMemo(
    () => ({
      paths: aiPaths,
      clear: (path: string) =>
        setAiPaths((prev) => {
          if (!prev.has(path)) return prev;
          const next = new Set(prev);
          next.delete(path);
          return next;
        }),
      clearAll: () => setAiPaths(new Set()),
    }),
    [aiPaths],
  );

  return (
    <AiHighlightContext.Provider value={highlight}>
      <FormikProvider value={formik}>
        <div className="grid flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="bg-zinc-50 px-6 pb-10 dark:bg-black">
            <ConfigurationForm status={status} dataSource={dataSource} />
          </div>
          <div className="border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950 lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] lg:border-l">
            <ChatPanel onSend={handleAgentMessage} />
          </div>
        </div>
      </FormikProvider>
    </AiHighlightContext.Provider>
  );
}
