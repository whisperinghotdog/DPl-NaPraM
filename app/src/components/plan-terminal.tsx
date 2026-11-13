// Helles Planungsterminal: einfache Textbefehle, klickbare Beispiele und Vorschläge.
import { useEffect, useRef, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import type { Zeile } from "../lib/np/terminal";
import { IconTerminal } from "./np-icons";

export const BEISPIELE: { label: string; text: string }[] = [
  { label: "Einplanen (Zeit automatisch)", text: "IrLue am 17.nov in OCM OP 1 einplanen" },
  { label: "Austragen", text: "StuWei am 17.nov in OCM OP 3 austragen" },
  { label: "Dienstende eintragen", text: "Ende für LeLin am 17.nov in OCM OP 2 um 15:00" },
  { label: "Neuer Bedarf", text: "Neuer Bedarf am 28.nov in Gilching von 8 bis 14 Uhr" },
  { label: "Wer ist wo?", text: "Wo ist LaWei" },
];

interface Props {
  offen: boolean;
  zeilen: Zeile[];
  eingabe: string;
  setEingabe: (v: string) => void;
  onAbsenden: (text: string) => void;
  onSchliessen: () => void;
  rueckfrage: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
}

export function PlanTerminal({
  offen,
  zeilen,
  eingabe,
  setEingabe,
  onAbsenden,
  onSchliessen,
  rueckfrage,
  inputRef,
}: Props) {
  const logRef = useRef<HTMLDivElement>(null);
  const verlauf = useRef<string[]>([]);
  const pos = useRef<number>(0);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [zeilen, offen]);

  const einfuegen = (text: string) => {
    setEingabe(text);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  };

  const senden = (text: string) => {
    const t = text.trim();
    if (!t) return;
    verlauf.current.push(t);
    pos.current = verlauf.current.length;
    onAbsenden(t);
    setEingabe("");
  };

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    senden(eingabe);
  };

  const onKeyDown = (ev: KeyboardEvent<HTMLInputElement>) => {
    const liste = verlauf.current;
    if (ev.key === "ArrowUp" && liste.length) {
      ev.preventDefault();
      pos.current = Math.max(0, pos.current - 1);
      setEingabe(liste[pos.current] ?? "");
    } else if (ev.key === "ArrowDown" && liste.length) {
      ev.preventDefault();
      pos.current = Math.min(liste.length, pos.current + 1);
      setEingabe(liste[pos.current] ?? "");
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      onSchliessen();
    }
  };

  return (
    <section id="np-terminal" className="np-term" aria-label="Planungsterminal" hidden={!offen}>
      <div className="np-term__head">
        <p className="np-term__title">
          <IconTerminal />
          Planungsterminal
          <span className="np-demotag">DEMO</span>
        </p>
        <p className="np-term__meta">
          Änderungen gelten nur in diesem Fenster, bis die Seite neu geladen wird. Ausblenden: Shift + P P, Escape
          oder Terminal-Symbol.
        </p>
      </div>

      <div className="np-term__log" ref={logRef} role="log" aria-live="polite" aria-label="Ausgabe">
        {zeilen.map((z, i) => (
          <TerminalZeile key={i} zeile={z} onEinfuegen={einfuegen} />
        ))}
      </div>

      <div className="np-term__dock">
        {rueckfrage ? (
          <div className="np-term__confirm" role="group" aria-label="Rückfrage">
            <span>Wirklich alle Änderungen verwerfen?</span>
            <button type="button" className="np-term__yes" onClick={() => senden("ja")}>
              Ja, zurücksetzen
            </button>
            <button type="button" className="np-term__no" onClick={() => senden("nein")}>
              Nein, abbrechen
            </button>
          </div>
        ) : null}

        <form className="np-term__form" onSubmit={onSubmit}>
          <span className="np-term__prompt" aria-hidden="true">
            plan&gt;
          </span>
          <input
            ref={inputRef}
            className="np-term__input"
            value={eingabe}
            onChange={(ev) => setEingabe(ev.target.value)}
            onKeyDown={onKeyDown}
            aria-label="Was soll passieren? Eingabe für das Planungsterminal"
            aria-describedby="np-term-tipp"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Zum Beispiel: Lea am 17.nov austragen"
          />
          <button type="submit" className="np-term__run">
            Ausführen
          </button>
        </form>

        <div className="np-term__chips">
          <span id="np-term-tipp" className="np-term__chipslabel">
            Beispiel anklicken, anpassen, dann „Ausführen“:
          </span>
          {BEISPIELE.map((b) => (
            <button key={b.label} type="button" className="np-term__chip" onClick={() => einfuegen(b.text)}>
              {b.label}
            </button>
          ))}
          <span className="np-term__chipsgap" aria-hidden="true" />
          <button type="button" className="np-term__action" onClick={() => senden("hilfe")}>
            Hilfe
          </button>
          <button type="button" className="np-term__action" onClick={() => senden("rückgängig")}>
            Letzte Änderung rückgängig
          </button>
        </div>
      </div>
    </section>
  );
}

function TerminalZeile({ zeile, onEinfuegen }: { zeile: Zeile; onEinfuegen: (t: string) => void }) {
  switch (zeile.art) {
    case "eingabe":
      return (
        <p className="np-term__line np-term__line--in">
          <span aria-hidden="true">plan&gt; </span>
          {zeile.text}
        </p>
      );
    case "ok":
      return (
        <p className="np-term__line np-term__line--ok">
          <span className="np-term__tag">Erledigt</span>
          <span>{zeile.text}</span>
        </p>
      );
    case "fehler":
      return (
        <p className="np-term__line np-term__line--err">
          <span className="np-term__tag">Rückfrage</span>
          <span>{zeile.text}</span>
        </p>
      );
    case "hinweis":
      return (
        <p className="np-term__line np-term__line--warn">
          <span className="np-term__tag">Hinweis</span>
          <span>{zeile.text}</span>
        </p>
      );
    case "vorschlag":
      return (
        <p className="np-term__line np-term__line--sug">
          <button type="button" className="np-term__sug" onClick={() => onEinfuegen(zeile.code ?? "")}>
            <span className="np-term__suglabel">{zeile.text}</span>
            <code>{zeile.code}</code>
          </button>
        </p>
      );
    case "hilfe":
      return (
        <p className="np-term__line np-term__line--help">
          <span className="np-term__helplabel">{zeile.text}</span>
          <button
            type="button"
            className="np-term__helpcode"
            onClick={() => onEinfuegen(zeile.code ?? "")}
            title="In das Eingabefeld übernehmen"
          >
            {zeile.code}
          </button>
        </p>
      );
    default:
      return <p className="np-term__line np-term__line--info">{zeile.text}</p>;
  }
}
