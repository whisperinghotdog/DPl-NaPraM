"use client";

import { useEffect, useState } from "react";
import { Loader2, MessageSquare, Send } from "lucide-react";

type Note = { id: string; kind: string; body: string; createdAt: string; author: string; target: string | null };

const dtt = (iso: string) =>
  new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Hinweise der Disposition und Rückfragen der Mitarbeitenden zu einem Dienst */
export function NotesThread({ slotId, targetUserId, targetName, onSent }: { slotId: string; targetUserId: string; targetName: string; onSent: () => void }) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch(`/api/notes?slotId=${slotId}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d: Note[]) => alive && setNotes(d));
    return () => {
      alive = false;
    };
  }, [slotId, reload]);

  async function send() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "DISPO_HINWEIS", demandSlotId: slotId, targetUserId, body: text }),
    });
    setBusy(false);
    if (!res.ok) return setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Senden fehlgeschlagen");
    setText("");
    setReload((n) => n + 1);
    onSent();
  }

  return (
    <section className="mt-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
        <MessageSquare className="size-4 text-slate-400" /> Hinweise & Rückfragen
      </h3>
      {!notes ? <Loader2 className="size-4 animate-spin text-slate-400" /> : null}
      {notes && notes.length === 0 ? <p className="text-xs text-slate-500">Noch keine Einträge.</p> : null}
      <ul className="space-y-2">
        {notes?.map((n) => (
          <li
            key={n.id}
            className={`rounded-md px-3 py-2 text-sm ${n.kind === "RUECKFRAGE" ? "border border-sky-200 bg-sky-50 text-sky-950" : "ml-6 border border-amber-200 bg-amber-50 text-amber-950"}`}
          >
            <div>{n.body}</div>
            <div className="mt-0.5 text-xs opacity-70">
              {n.kind === "RUECKFRAGE" ? `Rückfrage von ${n.author}` : `Hinweis von ${n.author}${n.target ? ` an ${n.target}` : ""}`} · {dtt(n.createdAt)}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2">
        <input
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Hinweis an ${targetName} …`}
          aria-label="Hinweis an die eingeteilte Person"
          className="min-w-0 flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
        <button
          onClick={send}
          disabled={busy || text.trim().length < 2}
          className="inline-flex items-center gap-1 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Senden
        </button>
      </div>
      {error ? <p className="mt-1 text-xs text-red-700">{error}</p> : null}
      <p className="mt-1 text-[11px] text-slate-400">Hinweise ändern den Plan nicht. Sichtbar für die Person in „Mein Bereich“.</p>
    </section>
  );
}
