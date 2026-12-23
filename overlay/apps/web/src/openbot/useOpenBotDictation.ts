import { useEffect, useRef, useState } from "react";

import { requestMicrophone } from "../speech/requestMicrophone";

/** OpenBot transcribes at most this much in one go. */
const MAX_RECORDING_MS = 10 * 60_000;

/** Records the microphone until stopped, then hands over the text. */
export function useOpenBotDictation(options: {
  readonly transcribe: (recording: Blob) => Promise<string>;
  readonly onText: (text: string) => void;
  readonly onError: (error: unknown) => void;
}) {
  const [phase, setPhase] = useState<"idle" | "recording" | "transcribing">("idle");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const startingRef = useRef<AbortController | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- turns the microphone off when the chat closes
  useEffect(
    () => () => {
      startingRef.current?.abort();
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (!recorder) return;
      recorder.stop();
      for (const track of recorder.stream.getTracks()) track.stop();
    },
    [],
  );

  const finish = async (recorder: MediaRecorder, recording: Blob) => {
    // Unmounted meanwhile: the words belong to a chat that is no longer open.
    if (recorderRef.current !== recorder) return;
    setPhase("transcribing");
    try {
      const text = await options.transcribe(recording);
      if (recorderRef.current === recorder && text) options.onText(text);
    } catch (error) {
      if (recorderRef.current === recorder) options.onError(error);
    }
    if (recorderRef.current !== recorder) return;
    recorderRef.current = null;
    setPhase("idle");
  };

  const start = async () => {
    if (phase !== "idle" || startingRef.current) return;
    const starting = new AbortController();
    startingRef.current = starting;
    try {
      const stream = await requestMicrophone("", starting.signal);
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      });
      const limit = setTimeout(() => recorder.stop(), MAX_RECORDING_MS);
      recorder.addEventListener("stop", () => {
        clearTimeout(limit);
        for (const track of stream.getTracks()) track.stop();
        void finish(recorder, new Blob(chunks, { type: recorder.mimeType }));
      });
      recorderRef.current = recorder;
      recorder.start();
      setPhase("recording");
    } catch (error) {
      if (!starting.signal.aborted) options.onError(error);
    }
    startingRef.current = null;
  };

  return {
    phase,
    toggle: () => {
      if (phase === "recording") recorderRef.current?.stop();
      else void start();
    },
  };
}
