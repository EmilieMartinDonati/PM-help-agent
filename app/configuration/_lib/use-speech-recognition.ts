"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/*
 * Minimal typings for the Web Speech API (not in TypeScript's lib.dom yet).
 * Supported in Chrome, Edge and Safari; not in Firefox.
 */
interface SpeechRecognitionAlternative {
  transcript: string;
}
interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: SpeechRecognitionResult };
}
interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
}
interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getRecognitionConstructor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

const noopSubscribe = () => () => {};

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed": "Accès au micro refusé. Autorisez le micro dans votre navigateur.",
  "service-not-allowed": "La reconnaissance vocale n'est pas autorisée sur cette page.",
  "no-speech": "Aucune voix détectée. Réessayez.",
  "audio-capture": "Aucun micro détecté.",
  network: "Erreur réseau pendant la reconnaissance vocale.",
};

interface UseSpeechRecognitionOptions {
  lang?: string;
  /** Called with each finalised chunk of speech. */
  onFinalTranscript: (text: string) => void;
}

export function useSpeechRecognition({ lang = "fr-FR", onFinalTranscript }: UseSpeechRecognitionOptions) {
  // `false` on the server, real value on the client — no hydration mismatch.
  const isSupported = useSyncExternalStore(
    noopSubscribe,
    () => getRecognitionConstructor() !== undefined,
    () => false,
  );

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const [isListening, setIsListening] = useState(false);
  const onFinalRef = useRef(onFinalTranscript);
  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(() => {
    const Recognition = getRecognitionConstructor();
    if (!Recognition || recognitionRef.current) return;

    const recognition = new Recognition();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) final += result[0].transcript;
        else interim += result[0].transcript;
      }
      if (final.trim()) onFinalRef.current(final.trim());
      setInterimTranscript(interim);
    };
    recognition.onerror = (event) => {
      if (event.error !== "aborted") {
        setError(ERROR_MESSAGES[event.error] ?? `Erreur de reconnaissance vocale (${event.error}).`);
      }
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setIsListening(false);
      setInterimTranscript("");
    };

    setError(null);
    setInterimTranscript("");
    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  }, [lang]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  useEffect(() => () => recognitionRef.current?.abort(), []);

  return { isSupported, isListening, interimTranscript, error, start, stop };
}
