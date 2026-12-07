"use client";

// ---------------------------------------------------------------------------------------------------------------------
// Owner-only listening and speech tests on the parent settings page (Dec 7, 2026). Owner session only; no child page imports
// this file.
// - `AuditionSets`: plays the stored clips of the fixed voice audition sets (e.g. the candidates for Herr Baumann). Read-only:
//   nothing is recorded or paid for here, and none of these voices speaks in a visit until the owner sets a slot to it.
// - `SttCompare`: an ADULT records one sentence and sees what today's recognizer understood with the German hint (as in the visits) and with the scene's language as the hint.
//   The recording goes to the owner-only comparison route and is not stored. Not for children's voices.
// ---------------------------------------------------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";

const btn = "inline-flex min-h-9 items-center rounded-lg border border-primary px-3 text-sm font-medium text-primary disabled:opacity-50";
const AUDITION_URL = "/api/family/learning/parent/narration/audition";

type SetClip = { voiceKey: string; label: string; line: number; text: string; recorded: boolean };
type AuditionSet = { id: string; title: string; clips: SetClip[] };

export function AuditionSets() {
  const [sets, setSets] = useState<AuditionSet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    let alive = true;
    void fetch(AUDITION_URL, { cache: "no-store" }).then(async (r) => {
      if (!alive) return;
      if (!r.ok) return setError(`Nicht verfügbar (${r.status})`);
      setSets(((await r.json()) as { sets: AuditionSet[] }).sets);
    }).catch(() => alive && setError("Nicht verfügbar"));
    return () => {
      alive = false;
      audio.current?.pause();
    };
  }, []);
  const play = (set: AuditionSet, c: SetClip) => {
    audio.current?.pause();
    const key = `${set.id}|${c.voiceKey}|${c.line}`;
    const el = new Audio(`${AUDITION_URL}?${new URLSearchParams({ set: set.id, voice: c.voiceKey, line: String(c.line) })}`);
    audio.current = el;
    el.onended = el.onerror = () => setPlaying((p) => (p === key ? null : p));
    setPlaying(key);
    void el.play().catch(() => setPlaying(null));
  };
  if (error) return <p className="text-sm text-tertiary" data-testid="audition-sets-error">{error}</p>;
  if (!sets) return null;
  // Newest set first; a set with nothing recorded is not shown.
  const shown = [...sets].reverse().filter((s) => s.clips.some((c) => c.recorded));
  return (
    <section className="rounded-2xl border border-primary bg-primary p-4" data-testid="audition-sets">
      <h3 className="text-base font-semibold text-primary">Stimmen zur Auswahl (Probehören)</h3>
      <p className="mt-1 text-sm text-tertiary">Feste Probeaufnahmen in normalem Tempo. Diese Stimmen sprechen in keinem Besuch, bis eine davon ausgewählt und eingestellt ist.</p>
      <div className="mt-3 grid gap-3">
        {shown.map((set, i) => (
          <details key={set.id} className="rounded-xl border border-secondary p-2" open={i === 0} data-testid={`audition-set-${set.id}`}>
            <summary className="cursor-pointer text-sm font-medium text-primary">{set.title} · {set.clips.filter((c) => c.recorded).length} Aufnahmen</summary>
            <ul className="mt-2 grid gap-1">
              {set.clips.map((c) => (
                <li key={`${c.voiceKey}-${c.line}`} className="flex flex-wrap items-center gap-2 text-sm" data-testid={`audition-clip-${set.id}-${c.voiceKey}-${c.line}`} data-recorded={c.recorded ? "true" : "false"}>
                  <button type="button" className={btn} disabled={!c.recorded} onClick={() => play(set, c)} aria-label={`Anhören: ${c.label}, Satz ${c.line}`}>{playing === `${set.id}|${c.voiceKey}|${c.line}` ? "♪" : "▶"}</button>
                  <strong className="text-primary">{c.label}</strong>
                  <span className="text-primary">{c.text}</span>
                  {c.recorded ? null : <span className="text-tertiary">· keine Aufnahme</span>}
                </li>
              ))}
            </ul>
          </details>
        ))}
        {shown.length === 0 ? <p className="text-sm text-tertiary">Noch keine Probeaufnahmen.</p> : null}
      </div>
      <button type="button" className={`${btn} mt-3`} onClick={() => { audio.current?.pause(); setPlaying(null); }} data-testid="audition-sets-stop">■ Stopp</button>
    </section>
  );
}

type SceneLanguage = "de" | "es" | "en";
type SttOutcome = { system: "today" | "scene-language"; model: string; hint: SceneLanguage; ok: boolean; status: number; ms: number; transcript: string };
const LANGUAGE_DE: Record<SceneLanguage, string> = { de: "Deutsch (Herr Baumann)", es: "Spanisch (Rosa, Dr. Mateo)", en: "Englisch (June)" };
const HINT_DE: Record<SceneLanguage, string> = { de: "Deutsch", es: "Spanisch", en: "Englisch" };
const systemLabel = (r: SttOutcome) => (r.system === "today" ? "Heute: Hinweis Deutsch" : `Sprache der Szene: Hinweis ${HINT_DE[r.hint]}`);
const MAX_MS = 20_000;

export function SttCompare() {
  const [state, setState] = useState<"idle" | "recording" | "sending" | "trouble">("idle");
  const [rounds, setRounds] = useState<{ at: string; results: SttOutcome[] }[]>([]);
  const [language, setLanguage] = useState<SceneLanguage>("de");
  const languageRef = useRef<SceneLanguage>("de");
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const release = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    recorder.current?.stream.getTracks().forEach((t) => t.stop());
    recorder.current = null;
  };
  useEffect(() => () => { try { recorder.current?.stop(); } catch { /* already stopped */ } release(); }, []);
  const start = async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices || typeof MediaRecorder === "undefined") return setState("trouble");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        const type = rec.mimeType || "audio/webm";
        release();
        if (!chunks.length) return setState("trouble");
        setState("sending");
        const form = new FormData();
        form.append("language", languageRef.current);
        form.append("audio", new File(chunks, type.includes("mp4") ? "adult.m4a" : "adult.webm", { type: type.split(";")[0] }));
        try {
          const r = await fetch("/api/family/learning/parent/stt-compare", { method: "POST", body: form });
          if (!r.ok) return setState("trouble");
          const j = (await r.json()) as { clips: { results: SttOutcome[] }[] };
          setRounds((all) => [{ at: new Date().toLocaleTimeString("de-CH"), results: j.clips[0]?.results ?? [] }, ...all].slice(0, 10));
          setState("idle");
        } catch {
          setState("trouble");
        }
      };
      recorder.current = rec;
      rec.start();
      timer.current = setTimeout(() => rec.state === "recording" && rec.stop(), MAX_MS);
      setState("recording");
    } catch {
      release();
      setState("trouble");
    }
  };
  const stop = () => { if (recorder.current?.state === "recording") recorder.current.stop(); };
  return (
    <section className="rounded-2xl border border-primary bg-primary p-4" data-testid="stt-compare">
      <h3 className="text-base font-semibold text-primary">Spracherkennung testen</h3>
      <p className="mt-2 rounded-xl border-2 border-amber-400 bg-amber-50 p-2 text-sm font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-100" data-testid="stt-compare-adult-only">Nur für Erwachsene: Bitte nur die eigene Stimme aufnehmen, keine Kinderstimmen.</p>
      <p className="mt-1 text-sm text-tertiary">Einen Satz sprechen (höchstens 20 Sekunden). Sie sehen nebeneinander, was die Erkennung mit dem heutigen Hinweis «Deutsch» und mit der Sprache der Szene als Hinweis verstanden hat (gleiches Modell, keine Hinweiswörter). Die Aufnahme wird nicht gespeichert. An den Besuchen der Kinder ändert das nichts.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-primary">Sprache der Szene
          <select className="min-h-9 rounded-lg border border-primary bg-primary px-2 text-sm text-primary" value={language} disabled={state === "recording" || state === "sending"} onChange={(e) => { const v = e.target.value as SceneLanguage; languageRef.current = v; setLanguage(v); }} data-testid="stt-compare-language">
            {(Object.keys(LANGUAGE_DE) as SceneLanguage[]).map((l) => <option key={l} value={l}>{LANGUAGE_DE[l]}</option>)}
          </select>
        </label>
        {state === "recording" ? <button type="button" className={btn} onClick={stop} data-testid="stt-compare-stop">■ Fertig</button> : <button type="button" className={btn} onClick={() => void start()} disabled={state === "sending"} data-testid="stt-compare-start">● Aufnehmen</button>}
        <span className="text-sm text-tertiary" data-testid="stt-compare-state" data-state={state}>{state === "recording" ? "Aufnahme läuft … jetzt sprechen" : state === "sending" ? "wird verglichen …" : state === "trouble" ? "Hat nicht geklappt (Mikrofon erlaubt?)" : ""}</span>
      </div>
      {rounds.map((round, i) => (
        <table key={`${round.at}-${i}`} className="mt-3 w-full text-left text-sm" data-testid="stt-compare-round">
          <caption className="text-left text-tertiary">{round.at}</caption>
          <tbody>
            {round.results.map((r) => (
              <tr key={r.system} className="border-t border-secondary align-top" data-system={r.system}>
                <th className="py-1 pr-3 font-medium text-primary">{systemLabel(r)}</th>
                <td className="py-1 pr-3 text-primary">{r.ok ? (r.transcript ? `«${r.transcript}»` : "(nichts verstanden)") : `nicht verfügbar (${r.status})`}</td>
                <td className="whitespace-nowrap py-1 text-tertiary">{r.ok ? `${(r.ms / 1000).toFixed(1)} s` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </section>
  );
}
