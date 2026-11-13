// Gemeinsame Bausteine der NaPraM-Oberfläche: Kontext, Meldungen, Schublade, Felder, Chips.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import type { KontoInfo, Planungsdaten } from "../../lib/np/typen";
import { SCHWERE_TEXT, type Befund, type Schwere } from "../../lib/np/pruefungen";
import { IconHaken, IconLuecke, IconSchliessen } from "../np-icons";

// ---------- Kurzmeldungen ----------

type ToastArt = "ok" | "fehler" | "info";
interface Toast {
  id: number;
  art: ToastArt;
  text: string;
  details: string[];
}
type ToastFn = (art: ToastArt, text: string, details?: string[]) => void;
const ToastKontext = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastKontext);

export function ToastBereich({ children }: { children: ReactNode }) {
  const [liste, setListe] = useState<Toast[]>([]);
  const zaehler = useRef(0);
  const zeige = useCallback<ToastFn>((art, text, details = []) => {
    const id = ++zaehler.current;
    setListe((l) => [...l.slice(-3), { id, art, text, details }]);
    setTimeout(() => setListe((l) => l.filter((t) => t.id !== id)), art === "fehler" ? 12000 : 6000);
  }, []);
  return (
    <ToastKontext.Provider value={zeige}>
      {children}
      <div className="np-toasts" role="status" aria-live="polite">
        {liste.map((t) => (
          <div key={t.id} className={`np-toast np-toast--${t.art}`}>
            <strong>{t.art === "fehler" ? "Nicht gespeichert" : t.art === "ok" ? "Erledigt" : "Hinweis"}</strong>
            <span>{t.text}</span>
            {t.details.length ? (
              <ul>
                {t.details.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            ) : null}
            <button type="button" className="np-toast__zu" onClick={() => setListe((l) => l.filter((x) => x.id !== t.id))} aria-label="Meldung schließen">
              <IconSchliessen />
            </button>
          </div>
        ))}
      </div>
    </ToastKontext.Provider>
  );
}

// ---------- App-Kontext ----------

export interface AppKontext {
  konto: KontoInfo;
  plan: Planungsdaten | null;
  neuLaden: () => Promise<void>;
  ausfuehren: <T = unknown>(aktion: string, daten?: object, okText?: string) => Promise<T | null>;
  zeigeTag: (datum: string) => void;
}
export const AppCtx = createContext<AppKontext | null>(null);
export function useApp(): AppKontext {
  const c = useContext(AppCtx);
  if (!c) throw new Error("App-Kontext fehlt");
  return c;
}
export const darf = (k: KontoInfo, ...r: KontoInfo["rollen"]) => r.some((x) => k.rollen.includes(x));

// ---------- Bausteine ----------

type KnopfArt = "haupt" | "zweit" | "gefahr" | "leise";
export function Knopf({ art = "zweit", className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { art?: KnopfArt }) {
  return (
    <button type="button" {...rest} className={`np-btn np-btn--${art}${className ? ` ${className}` : ""}`}>
      {children}
    </button>
  );
}

export function Feld({ label, hinweis, children, breit }: { label: string; hinweis?: string; children: ReactNode; breit?: boolean }) {
  return (
    <label className={breit ? "np-field np-field--breit" : "np-field"}>
      <span className="np-field__label">{label}</span>
      {children}
      {hinweis ? <span className="np-field__hint">{hinweis}</span> : null}
    </label>
  );
}

export type Ton = "ok" | "gap" | "warn" | "info" | "neutral";
export function Chip({ ton, children }: { ton: Ton; children: ReactNode }) {
  return <span className={`np-chip np-chip--${ton}`}>{children}</span>;
}
export const SCHWERE_TON: Record<Schwere, Ton> = { sperre: "gap", hinweis: "warn", ungeklaert: "info" };
export function SchwereChip({ s }: { s: Schwere }) {
  return <Chip ton={SCHWERE_TON[s]}>{SCHWERE_TEXT[s]}</Chip>;
}

export function Befunde({ liste, leer }: { liste: Befund[]; leer?: string }) {
  if (!liste.length) return leer ? <p className="np-muted">{leer}</p> : null;
  return (
    <ul className="np-befunde">
      {liste.map((b, i) => (
        <li key={i} className={`np-befund np-befund--${b.schwere}`}>
          <SchwereChip s={b.schwere} />
          <span>{b.text}</span>
        </li>
      ))}
    </ul>
  );
}

export function BesetztChip({ besetzt }: { besetzt: boolean }) {
  return besetzt ? (
    <span className="np-status np-status--ok">
      <IconHaken />
      Besetzt
    </span>
  ) : (
    <span className="np-status np-status--gap">
      <IconLuecke />
      Unbesetzt
    </span>
  );
}

export function Karte({ titel, aktionen, children, id }: { titel?: ReactNode; aktionen?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="np-card" aria-labelledby={id}>
      {titel || aktionen ? (
        <div className="np-card__head">
          {titel ? (
            <h2 className="np-card__title" id={id}>
              {titel}
            </h2>
          ) : (
            <span />
          )}
          {aktionen ? <div className="np-card__actions">{aktionen}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Laden({ text = "Wird geladen …" }: { text?: string }) {
  return (
    <p className="np-laden" role="status">
      {text}
    </p>
  );
}

export function Leer({ children }: { children: ReactNode }) {
  return <p className="np-leer">{children}</p>;
}

export function Reiter<T extends string>({
  liste,
  aktiv,
  onWahl,
  label,
}: {
  liste: { id: T; text: string; zahl?: number }[];
  aktiv: T;
  onWahl: (id: T) => void;
  label: string;
}) {
  return (
    <div className="np-subtabs" role="tablist" aria-label={label}>
      {liste.map((r) => (
        <button
          key={r.id}
          type="button"
          role="tab"
          aria-selected={r.id === aktiv}
          className="np-subtab"
          onClick={() => onWahl(r.id)}
        >
          {r.text}
          {r.zahl ? <span className="np-badge">{r.zahl}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Zweistufige Bestätigung ohne Browser-Dialog. */
export function Bestaetigen({ text, frage, onJa, art = "gefahr", deaktiviert }: { text: string; frage: string; onJa: () => void; art?: KnopfArt; deaktiviert?: boolean }) {
  const [offen, setOffen] = useState(false);
  if (!offen) {
    return (
      <Knopf art={art} onClick={() => setOffen(true)} disabled={deaktiviert}>
        {text}
      </Knopf>
    );
  }
  return (
    <span className="np-confirm" role="group" aria-label={frage}>
      <span>{frage}</span>
      <Knopf
        art={art}
        onClick={() => {
          setOffen(false);
          onJa();
        }}
      >
        Ja
      </Knopf>
      <Knopf art="leise" onClick={() => setOffen(false)}>
        Abbrechen
      </Knopf>
    </span>
  );
}

/** Seitenschublade auf Basis des nativen Dialogs (Tastatur, Escape, Fokus). */
export function Schublade({
  offen,
  titel,
  untertitel,
  onClose,
  children,
}: {
  offen: boolean;
  titel: string;
  untertitel?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const zurueck = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (offen && !d.open) {
      zurueck.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      d.showModal();
    } else if (!offen && d.open) d.close();
  }, [offen]);
  return (
    <dialog
      ref={ref}
      className="np-drawer"
      aria-label={titel}
      onClose={() => {
        onClose();
        const el = zurueck.current;
        zurueck.current = null;
        if (el) requestAnimationFrame(() => el.focus());
      }}
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) ref.current?.close();
      }}
    >
      {offen ? (
        <div className="np-drawer__inner">
          <div className="np-drawer__head">
            <div>
              {untertitel ? <p className="np-drawer__kicker">{untertitel}</p> : null}
              <h2 className="np-drawer__title">{titel}</h2>
            </div>
            <button type="button" className="np-close" onClick={() => ref.current?.close()}>
              <IconSchliessen />
              <span>Schließen</span>
            </button>
          </div>
          <div className="np-drawer__body">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}

export function Fakt({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="np-facts__row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function DemoLeiste() {
  return null;
}

export function csvZeile(werte: (string | number | null | undefined)[]): string {
  return werte.map((w) => `"${String(w ?? "").replace(/"/g, '""')}"`).join(";");
}
