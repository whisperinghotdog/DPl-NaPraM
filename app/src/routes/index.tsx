import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiFehler, fehlerText, rpc } from "../lib/np/api";
import { KONTO_ROLLE_TEXT, heuteBerlin, type Einsatz, type KontoInfo, type KontoRolle, type Planungsdaten, type Sitzung } from "../lib/np/typen";
import { DATUMSFORMAT_HINWEIS, fuehreAus, normalisiere, type TerminalAktion, type Zeile } from "../lib/np/terminal";
import type { Befund } from "../lib/np/pruefungen";
import { PlanTerminal } from "../components/plan-terminal";
import { AppCtx, DemoLeiste, Feld, Knopf, Laden, ToastBereich, darf, useToast } from "../components/np/ui";
import { GesamtAnsicht } from "../components/np/gesamt";
import { TagAnsicht } from "../components/np/tag";
import { AnweisungenAnsicht, AuswertungAnsicht, BedarfAnsicht, MonatAnsicht, PruefAnsicht, TauschAnsicht, VeroeffentlichungAnsicht } from "../components/np/ansichten";
import { PersonalAnsicht } from "../components/np/personal";
import { ImportAnsicht } from "../components/np/import";
import { ZeitAnsicht } from "../components/np/zeiten";
import { VerwaltungAnsicht } from "../components/np/verwaltung";
import { MitarbeiterPortal } from "../components/np/mitarbeiter";
import { IconTerminal } from "../components/np-icons";

export const Route = createFileRoute("/")({
  component: Startseite,
});

const LOGO_SRC = "/assets/napram-logo.png";

function Startseite() {
  return (
    <ToastBereich>
      <Start />
    </ToastBereich>
  );
}

function Kopf({
  konto,
  onAbmelden,
  terminalOffen,
  onTerminalToggle,
}: {
  konto: KontoInfo | null;
  onAbmelden?: () => void;
  terminalOffen?: boolean;
  onTerminalToggle?: () => void;
}) {
  return (
    <header className="np-header np-shell">
      <img src={LOGO_SRC} alt="NaPraM Narkosepraxis München" className="np-header__logo" width={640} height={177} />
      <div className="np-header__text">
        <h1 className="np-header__title">Dienst- und Personaleinsatzplanung</h1>
        <p className="np-header__sub">Vorschau mit Planungsdaten Nov/Dez 2026 & Anfangszeiten Pflege (Ende = OP-Tag Ende)</p>
      </div>
      {konto ? (
        <div className="np-header__konto">
          {onTerminalToggle ? (
            <button
              type="button"
              className={terminalOffen ? "np-headterm is-open" : "np-headterm"}
              aria-expanded={terminalOffen}
              aria-controls="np-terminal"
              onClick={onTerminalToggle}
            >
              <IconTerminal />
              <span>{terminalOffen ? "Terminal schließen" : "Terminal"}</span>
              <kbd className="np-termtoggle__kbd">Shift P P</kbd>
            </button>
          ) : null}
          <span>
            <strong>{konto.name}</strong>
            <span className="np-facts__sub">{konto.rollen.map((r) => KONTO_ROLLE_TEXT[r]).join(", ")}</span>
          </span>
          <Knopf art="leise" onClick={onAbmelden}>
            Abmelden
          </Knopf>
        </div>
      ) : null}
    </header>
  );
}

function Start() {
  const [sitzung, setSitzung] = useState<Sitzung | null>(null);
  const [fehler, setFehler] = useState("");
  const laden = useCallback(async () => {
    try {
      setFehler("");
      setSitzung(await rpc<Sitzung>("sitzung"));
    } catch (e) {
      setFehler(fehlerText(e).text);
    }
  }, []);
  useEffect(() => {
    void laden();
  }, [laden]);
  const abmelden = async () => {
    try {
      await rpc("abmelden");
    } catch {
      /* auch ohne Antwort lokal abmelden */
    }
    await laden();
  };
  if (!sitzung) {
    return (
      <div className="np-app">
        <DemoLeiste />
        <Kopf konto={null} />
        <main className="np-shell">
          {fehler ? (
            <div className="np-empty">
              <p className="np-empty__title">{fehler}</p>
              <Knopf art="haupt" onClick={() => void laden()}>
                Erneut versuchen
              </Knopf>
            </div>
          ) : (
            <Laden text="Anmeldung wird geprüft …" />
          )}
        </main>
      </div>
    );
  }
  if (!sitzung.konto) return <Anmeldung sitzung={sitzung} onAngemeldet={laden} />;
  return <App key={sitzung.konto.id} konto={sitzung.konto} onAbmelden={abmelden} />;
}

function Anmeldung({ sitzung, onAngemeldet }: { sitzung: Sitzung; onAngemeldet: () => Promise<void> }) {
  const [login, setLogin] = useState("");
  const [passwort, setPasswort] = useState("");
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const demo = async (id: string) => {
    setLaeuft(true);
    try {
      await rpc("demoAnmelden", { konto_id: id });
      await onAngemeldet();
    } catch (e) {
      setFehler(fehlerText(e).text);
    } finally {
      setLaeuft(false);
    }
  };
  const anmelden = async (ev: FormEvent) => {
    ev.preventDefault();
    setLaeuft(true);
    try {
      await rpc("anmelden", { login, passwort });
      await onAngemeldet();
    } catch (e) {
      setFehler(fehlerText(e).text);
    } finally {
      setLaeuft(false);
    }
  };
  const verwaltung = sitzung.demoKonten.filter((k) => !k.rollen.includes("mitarbeit"));
  const mitarbeitende = sitzung.demoKonten.filter((k) => k.rollen.includes("mitarbeit"));
  const gruppenMap = new Map<string, typeof mitarbeitende>();
  for (const k of mitarbeitende) {
    const gruppe = k.beschreibung || "Mitarbeitende";
    const liste = gruppenMap.get(gruppe) ?? [];
    liste.push(k);
    gruppenMap.set(gruppe, liste);
  }
  return (
    <div className="np-app">
      <DemoLeiste />
      <Kopf konto={null} />
      <main className="np-shell np-login">
        {sitzung.demoModus ? (
          <section className="np-card" aria-labelledby="np-demo-titel">
            <h2 className="np-card__title" id="np-demo-titel">
              Rollen-Ansicht für die Vorschau wählen
            </h2>
            <p className="np-muted">
              Wählen Sie die gewünschte Rolle oder ein Mitarbeiter-Kürzel im Auswahlmenü aus, um die Ansicht mit den Planungsdaten für November und Dezember 2026 direkt zu öffnen. Die Rechte prüft der Server bei jeder Aktion; vor einem Echtbetrieb wird der Direktzugang in der Verwaltung abgeschaltet.
            </p>
            <div className="np-form__row" style={{ marginTop: "14px" }}>
              <Feld label="Disposition, Zeitprüfung und Verwaltung">
                <select
                  value=""
                  disabled={laeuft}
                  onChange={(e) => {
                    if (e.target.value) void demo(e.target.value);
                  }}
                >
                  <option value="">Rolle auswählen …</option>
                  {verwaltung.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name} ({k.rollen.map((r) => KONTO_ROLLE_TEXT[r as KontoRolle]).join(", ")})
                    </option>
                  ))}
                </select>
              </Feld>
              <Feld label={`Mitarbeitende (${mitarbeitende.length} Kürzel: persönlicher Plan & Stempeluhr)`}>
                <select
                  value=""
                  disabled={laeuft}
                  onChange={(e) => {
                    if (e.target.value) void demo(e.target.value);
                  }}
                >
                  <option value="">Kürzel auswählen …</option>
                  {[...gruppenMap.entries()].map(([gruppe, liste]) => (
                    <optgroup key={gruppe} label={`${gruppe} (${liste.length})`}>
                      {liste.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.name} ({k.beschreibung})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </Feld>
            </div>
          </section>
        ) : null}
        <section className="np-card" aria-labelledby="np-login-titel">
          <h2 className="np-card__title" id="np-login-titel">
            Mit Benutzername und Passwort
          </h2>
          <p className="np-muted">Funktioniert für Konten, denen die Administration ein Passwort gesetzt hat.</p>
          <form className="np-form" onSubmit={anmelden}>
            <div className="np-form__row">
              <Feld label="Benutzername">
                <input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" required />
              </Feld>
              <Feld label="Passwort">
                <input type="password" value={passwort} onChange={(e) => setPasswort(e.target.value)} autoComplete="current-password" required />
              </Feld>
            </div>
            <Knopf art="haupt" type="submit" disabled={laeuft}>
              Anmelden
            </Knopf>
          </form>
        </section>
        {fehler ? (
          <p className="np-gap" role="alert">
            {fehler}
          </p>
        ) : null}
      </main>
    </div>
  );
}

type AnsichtId =
  | "gesamt"
  | "tag"
  | "monat"
  | "bedarf"
  | "personal"
  | "pruefungen"
  | "anweisungen"
  | "tausch"
  | "veroeffentlichung"
  | "import"
  | "auswertung"
  | "zeiten"
  | "verwaltung"
  | "portal";

const REITER: { id: AnsichtId; text: string; rollen: KontoRolle[] }[] = [
  { id: "gesamt", text: "Gesamtansicht", rollen: ["dispo"] },
  { id: "tag", text: "Tag (Karten)", rollen: ["dispo"] },
  { id: "monat", text: "Monat", rollen: ["dispo"] },
  { id: "bedarf", text: "Programme & Vorlagen", rollen: ["dispo"] },
  { id: "personal", text: "Personal", rollen: ["dispo", "personal"] },
  { id: "pruefungen", text: "Prüfungen", rollen: ["dispo"] },
  { id: "anweisungen", text: "Anweisungen", rollen: ["dispo"] },
  { id: "tausch", text: "Tausch", rollen: ["dispo"] },
  { id: "veroeffentlichung", text: "Veröffentlichen", rollen: ["dispo"] },
  { id: "import", text: "Excel-Import", rollen: ["dispo"] },
  { id: "auswertung", text: "Auswertung", rollen: ["dispo"] },
  { id: "zeiten", text: "Zeitprüfung", rollen: ["zeit"] },
  { id: "verwaltung", text: "Verwaltung", rollen: ["admin"] },
  { id: "portal", text: "Mein Bereich", rollen: ["mitarbeit"] },
];

const BEGRUESSUNG: Zeile[] = [
  { art: "info", text: "Willkommen im Planungsterminal. Schreiben Sie einfach, was passieren soll. Ohne Uhrzeit gilt automatisch der Pflegebeginn laut Dokument und als Ende das OP-Tagesende, z. B.: IrLue am 17.nov in OCM OP 1 einplanen" },
  { art: "info", text: DATUMSFORMAT_HINWEIS },
  { art: "info", text: "Änderungen werden sofort gespeichert und geprüft. „rückgängig“ nimmt die letzte Terminal-Änderung zurück." },
];
const JA = new Set(["ja", "j", "jawohl", "ok", "okay", "yes"]);

interface Rueckgaengig {
  aktion: string;
  daten: object;
  text: string;
}

function App({ konto, onAbmelden }: { konto: KontoInfo; onAbmelden: () => void }) {
  const toast = useToast();
  const [plan, setPlan] = useState<Planungsdaten | null>(null);
  const reiter = REITER.filter((r) => r.rollen.some((x) => konto.rollen.includes(x)));
  const [ansicht, setAnsicht] = useState<AnsichtId>(reiter[0]?.id ?? "portal");
  const [datum, setDatum] = useState("2026-11-17");
  const [standort, setStandort] = useState("alle");
  const [markiert, setMarkiert] = useState<Set<string>>(() => new Set());
  const markTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const brauchtPlan = darf(konto, "dispo", "personal");
  const istDispo = darf(konto, "dispo");

  const neuLaden = useCallback(async () => {
    if (!brauchtPlan) return;
    try {
      setPlan(await rpc<Planungsdaten>("plan"));
    } catch (e) {
      toast("fehler", fehlerText(e).text);
      if (e instanceof ApiFehler && e.status === 401) onAbmelden();
    }
  }, [brauchtPlan, toast, onAbmelden]);
  useEffect(() => {
    void neuLaden();
  }, [neuLaden]);

  const ausfuehren = useCallback(
    async <T,>(aktion: string, daten: object = {}, okText?: string): Promise<T | null> => {
      try {
        const r = await rpc<T>(aktion, daten);
        if (okText) toast("ok", okText);
        await neuLaden();
        return r;
      } catch (e) {
        const f = fehlerText(e);
        toast("fehler", f.text, f.details);
        if (e instanceof ApiFehler && e.status === 401) onAbmelden();
        if (e instanceof ApiFehler && e.status === 409) await neuLaden();
        return null;
      }
    },
    [neuLaden, toast, onAbmelden],
  );
  const zeigeTag = useCallback((d: string) => {
    setDatum(d);
    setAnsicht("gesamt");
  }, []);
  const markiere = (ids: string[]) => {
    setMarkiert(new Set(ids));
    if (markTimer.current) clearTimeout(markTimer.current);
    markTimer.current = setTimeout(() => setMarkiert(new Set()), 8000);
  };

  // ---------- Planungsterminal (nur Disposition) ----------
  const [terminalOffen, setTerminalOffen] = useState(false);
  const [zeilen, setZeilen] = useState<Zeile[]>(BEGRUESSUNG);
  const [eingabe, setEingabe] = useState("");
  const [rueckfrage, setRueckfrage] = useState(false);
  const [stapel, setStapel] = useState<Rueckgaengig[]>([]);
  const terminalInput = useRef<HTMLInputElement>(null);
  const vorFokus = useRef<HTMLElement | null>(null);
  const letztesP = useRef(0);

  useEffect(() => {
    if (!istDispo) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Shift") return;
      const istP = (ev.key === "P" || ev.key === "p") && ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
      if (!istP) {
        letztesP.current = 0;
        return;
      }
      if (ev.repeat || document.querySelector("dialog[open]")) return;
      const jetzt = performance.now();
      if (jetzt - letztesP.current < 500) {
        ev.preventDefault();
        letztesP.current = 0;
        if (ev.target === terminalInput.current) setEingabe((v) => (v.endsWith("P") ? v.slice(0, -1) : v));
        setTerminalOffen((o) => !o);
      } else letztesP.current = jetzt;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [istDispo]);

  useEffect(() => {
    if (terminalOffen) {
      const aktiv = document.activeElement;
      if (aktiv instanceof HTMLElement && aktiv !== terminalInput.current) vorFokus.current = aktiv;
      requestAnimationFrame(() => terminalInput.current?.focus());
    } else if (vorFokus.current) {
      const el = vorFokus.current;
      vorFokus.current = null;
      const aktiv = document.activeElement;
      if (!aktiv || aktiv === document.body || aktiv === terminalInput.current) el.focus();
    }
  }, [terminalOffen]);

  const anhaengen = (neu: Zeile[]) => setZeilen((z) => [...z, ...neu].slice(-300));

  const aktionAusfuehren = async (a: TerminalAktion): Promise<{ ids: string[]; hinweise: string[]; rueck: Rueckgaengig }> => {
    if (a.typ === "einsatzSpeichern") {
      const daten = a.alt ? { ...a.einsatz, id: a.alt.id, version: a.alt.version } : a.einsatz;
      const r = await rpc<{ einsatz: Einsatz; befunde: Befund[] }>("einsatzSpeichern", { einsatz: daten });
      const rueck: Rueckgaengig = a.alt
        ? { aktion: "einsatzSpeichern", daten: { einsatz: { ...a.alt, version: r.einsatz.version } }, text: a.beschreibung }
        : { aktion: "einsatzEntfernen", daten: { id: r.einsatz.id, version: r.einsatz.version }, text: a.beschreibung };
      return { ids: [r.einsatz.id], hinweise: r.befunde.map((b) => b.text), rueck };
    }
    if (a.typ === "einsatzEntfernen") {
      const r = await rpc<{ vorher: Einsatz }>("einsatzEntfernen", { id: a.id, version: a.version });
      return { ids: [], hinweise: [], rueck: { aktion: "einsatzWiederherstellen", daten: { einsatz: r.vorher }, text: a.beschreibung } };
    }
    const r = await rpc<{ id: string; bedarfIds: string[] }>("programmSpeichern", { programm: a.programm, mitGrundbedarf: true });
    return { ids: r.bedarfIds ?? [], hinweise: [], rueck: { aktion: "programmEntfernen", daten: { id: r.id }, text: a.beschreibung } };
  };

  const terminalAbsenden = async (roh: string) => {
    const text = roh.trim();
    if (!text) return;
    const neu: Zeile[] = [{ art: "eingabe", text }];
    if (rueckfrage) {
      setRueckfrage(false);
      if (JA.has(normalisiere(text))) {
        try {
          await rpc("demoZuruecksetzen");
          setStapel([]);
          await neuLaden();
          neu.push({ art: "ok", text: "Demodaten wurden auf den Ausgangsstand zurückgesetzt." });
        } catch (e) {
          neu.push({ art: "fehler", text: fehlerText(e).text });
        }
      } else neu.push({ art: "info", text: "Abgebrochen. Es wurde nichts zurückgesetzt." });
      anhaengen(neu);
      return;
    }
    if (!plan) {
      anhaengen([...neu, { art: "fehler", text: "Der Plan wird noch geladen. Bitte gleich noch einmal." }]);
      return;
    }
    const erg = fuehreAus(text, plan, heuteBerlin());
    if (erg.steuerung === "leeren") {
      setZeilen([]);
      return;
    }
    if (erg.steuerung === "rueckgaengig") {
      const letzter = stapel[stapel.length - 1];
      if (!letzter) neu.push({ art: "info", text: "Es gibt keine Terminal-Änderung, die man zurücknehmen könnte." });
      else {
        try {
          await rpc(letzter.aktion, letzter.daten);
          setStapel((s) => s.slice(0, -1));
          await neuLaden();
          neu.push({ art: "ok", text: `Zurückgenommen: ${letzter.text}.` });
        } catch (e) {
          const f = fehlerText(e);
          neu.push({ art: "fehler", text: `Zurücknehmen nicht möglich: ${f.text}` }, ...f.details.map((t): Zeile => ({ art: "hinweis", text: t })));
        }
      }
      anhaengen(neu);
      return;
    }
    if (erg.steuerung === "zuruecksetzen") {
      setRueckfrage(true);
      anhaengen([...neu, { art: "hinweis", text: "Wirklich alle Demodaten zurücksetzen? Bitte „ja“ oder „nein“ schreiben oder die Knöpfe unten nutzen." }]);
      return;
    }
    neu.push(...erg.zeilen);
    if (erg.aktion) {
      try {
        const r = await aktionAusfuehren(erg.aktion);
        setStapel((s) => [...s.slice(-19), r.rueck]);
        await neuLaden();
        neu.push({ art: "ok", text: "Gespeichert. Die Ansicht ist aktualisiert." });
        neu.push(...r.hinweise.map((h): Zeile => ({ art: "hinweis", text: h })));
        if (r.ids.length) markiere(r.ids);
      } catch (e) {
        const f = fehlerText(e);
        neu.push({ art: "fehler", text: `Nicht gespeichert: ${f.text}` }, ...f.details.map((t): Zeile => ({ art: "hinweis", text: t })));
        if (e instanceof ApiFehler && e.status === 409) await neuLaden();
      }
    }
    if (erg.ansicht) {
      if (erg.ansicht.datum) setDatum(erg.ansicht.datum);
      if (erg.ansicht.filter) setStandort(erg.ansicht.filter);
      else if (erg.ansicht.standortId && standort !== "alle" && standort !== erg.ansicht.standortId) setStandort("alle");
      setAnsicht((akt) => (akt === "tag" ? "tag" : "gesamt"));
    }
    if (erg.markiert) markiere(erg.markiert);
    anhaengen(neu);
  };

  const zahl = (id: AnsichtId) => {
    if (!plan) return 0;
    if (id === "tausch") return plan.antraege.filter((a) => a.status === "zur_freigabe").length;
    if (id === "personal") return plan.wuensche.filter((w) => w.status === "offen").length + plan.abwesenheiten.filter((a) => a.status === "beantragt").length;
    if (id === "veroeffentlichung") return plan.aenderungenSeitVersion;
    return 0;
  };

  return (
    <AppCtx.Provider value={{ konto, plan, neuLaden, ausfuehren, zeigeTag }}>
      <div className={terminalOffen ? "np-app np-app--term" : "np-app"}>
        <DemoLeiste />
        <Kopf
          konto={konto}
          onAbmelden={onAbmelden}
          terminalOffen={terminalOffen}
          onTerminalToggle={istDispo ? () => setTerminalOffen((o) => !o) : undefined}
        />
        <nav className="np-nav np-shell" aria-label="Bereiche">
          {reiter.map((r) => (
            <button key={r.id} type="button" className="np-nav__item" aria-current={ansicht === r.id ? "page" : undefined} onClick={() => setAnsicht(r.id)}>
              {r.text}
              {zahl(r.id) ? <span className="np-badge">{zahl(r.id)}</span> : null}
            </button>
          ))}
        </nav>
        <main className="np-shell np-main">
          {ansicht === "gesamt" ? <GesamtAnsicht datum={datum} setDatum={setDatum} markiert={markiert} standort={standort} setStandort={setStandort} /> : null}
          {ansicht === "tag" ? <TagAnsicht datum={datum} setDatum={setDatum} markiert={markiert} standort={standort} setStandort={setStandort} /> : null}
          {ansicht === "monat" ? <MonatAnsicht datum={datum} zuTag={zeigeTag} /> : null}
          {ansicht === "bedarf" ? <BedarfAnsicht datum={datum} zuTag={zeigeTag} /> : null}
          {ansicht === "personal" ? <PersonalAnsicht /> : null}
          {ansicht === "pruefungen" ? <PruefAnsicht datum={datum} zuTag={zeigeTag} /> : null}
          {ansicht === "anweisungen" ? <AnweisungenAnsicht datum={datum} /> : null}
          {ansicht === "tausch" ? <TauschAnsicht /> : null}
          {ansicht === "veroeffentlichung" ? <VeroeffentlichungAnsicht datum={datum} /> : null}
          {ansicht === "import" ? <ImportAnsicht /> : null}
          {ansicht === "auswertung" ? <AuswertungAnsicht datum={datum} /> : null}
          {ansicht === "zeiten" ? <ZeitAnsicht /> : null}
          {ansicht === "verwaltung" ? <VerwaltungAnsicht /> : null}
          {ansicht === "portal" ? <MitarbeiterPortal /> : null}
        </main>
        <footer className="np-footer np-shell">
          Unveröffentlichte Vorschau. Befüllt mit den Planungsdaten November & Dezember 2026 sowie „Anfangszeiten Pflege · NaPraM“ (Dienstende = OP-Tag Ende).
        </footer>
        {istDispo ? (
          <PlanTerminal
            offen={terminalOffen}
            zeilen={zeilen}
            eingabe={eingabe}
            setEingabe={setEingabe}
            onAbsenden={(t) => void terminalAbsenden(t)}
            onSchliessen={() => setTerminalOffen(false)}
            rueckfrage={rueckfrage}
            inputRef={terminalInput}
          />
        ) : null}
      </div>
    </AppCtx.Provider>
  );
}
