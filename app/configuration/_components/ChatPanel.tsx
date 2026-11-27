"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSpeechRecognition } from "../_lib/use-speech-recognition";
import RobotIcon from "./RobotIcon";

interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
}

interface ChatPanelProps {
  /** Sends the product owner's message to the agent and resolves with its reply. */
  onSend: (text: string) => Promise<string>;
}

const WELCOME: Message = {
  id: "welcome",
  role: "assistant",
  text:
    "Bonjour ! Dites-moi ce que vous avez livré récemment et je pré-remplis le formulaire.\n\n" +
    "Par exemple : « On a sorti un nouveau module Automatisations avec les fonctionnalités règles automatiques et déclencheurs, criticité 7 ».",
};

export default function ChatPanel({ onSend }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [draft, setDraft] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const appendToDraft = useCallback((text: string) => {
    setDraft((prev) => (prev ? `${prev} ${text}` : text));
  }, []);

  const speech = useSpeechRecognition({ lang: "fr-FR", onFinalTranscript: appendToDraft });

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, isThinking]);

  async function send() {
    const text = draft.trim();
    if (!text || isThinking) return;
    if (speech.isListening) speech.stop();

    setDraft("");
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "user", text }]);
    setIsThinking(true);
    try {
      const reply = await onSend(text);
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "assistant", text: reply }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", text: "Désolé, une erreur est survenue. Réessayez." },
      ]);
    } finally {
      setIsThinking(false);
    }
  }

  const liveText = speech.interimTranscript ? `${draft} ${speech.interimTranscript}`.trim() : draft;

  return (
    <aside className="flex h-full min-h-[28rem] flex-col" aria-label="Assistant IA">
      <div className="flex items-center gap-3 border-b border-zinc-200 bg-gradient-to-r from-sky-500 to-violet-600 px-4 py-3 text-white dark:border-zinc-800">
        <RobotIcon className="h-10 w-10 shrink-0 text-zinc-900" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Assistant IA</h2>
          <p className="text-xs text-white/80">Dictez vos nouveautés en français, l&apos;agent pré-remplit le formulaire.</p>
        </div>
      </div>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`max-w-[90%] whitespace-pre-line rounded-2xl px-3 py-2 text-sm ${
              message.role === "user"
                ? "ml-auto bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
            }`}
          >
            {message.text}
          </div>
        ))}
        {isThinking && <div className="w-fit rounded-2xl bg-zinc-100 px-3 py-2 text-sm text-zinc-500 dark:bg-zinc-800">L&apos;agent analyse…</div>}
      </div>

      <div className="border-t border-zinc-200 p-3 dark:border-zinc-800">
        {!speech.isSupported && (
          <p className="mb-2 text-xs text-zinc-500">
            La dictée vocale n&apos;est pas disponible dans ce navigateur (utilisez Chrome, Edge ou Safari). Vous pouvez taper votre message.
          </p>
        )}
        {speech.error && <p className="mb-2 text-xs text-red-600">{speech.error}</p>}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
          className="flex flex-col gap-2"
        >
          <textarea
            value={liveText}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            readOnly={speech.isListening}
            rows={3}
            placeholder={speech.isListening ? "Je vous écoute…" : "Dictez ou tapez ce que vous avez livré…"}
            aria-label="Message pour l'assistant"
            className="w-full resize-none rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={!speech.isSupported}
              onClick={speech.isListening ? speech.stop : speech.start}
              aria-pressed={speech.isListening}
              aria-label={speech.isListening ? "Arrêter la dictée" : "Démarrer la dictée"}
              className={`flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium transition-colors disabled:opacity-40 ${
                speech.isListening
                  ? "bg-red-600 text-white hover:bg-red-700"
                  : "bg-zinc-100 text-zinc-800 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              }`}
            >
              {speech.isListening && <span className="h-2 w-2 animate-pulse rounded-full bg-white" aria-hidden="true" />}
              <MicIcon />
              {speech.isListening ? "Arrêter" : "Dicter"}
            </button>
            <button
              type="submit"
              disabled={!draft.trim() || isThinking}
              className="rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Envoyer
            </button>
          </div>
        </form>
      </div>
    </aside>
  );
}

function MicIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
      <line x1="12" y1="18" x2="12" y2="22" />
    </svg>
  );
}
