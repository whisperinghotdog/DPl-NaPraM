// Technische Administration: Konten, Demo-Anmeldung, Funktionen, Sicherung, offene Entscheidungen.
import { useEffect, useState } from "react";
import { KONTO_ROLLE_TEXT, zeitpunktText, type KontoInfo, type KontoRolle } from "../../lib/np/typen";
import { fehlerText, herunterladen, rpc } from "../../lib/np/api";
import { Bestaetigen, Chip, Feld, Karte, Knopf, Laden, useApp, useToast } from "./ui";

interface KontoZeile extends KontoInfo {
  beschreibung: string;
  aktiv: boolean;
  hat_passwort: boolean;
}
interface KontenDaten {
  konten: KontoZeile[];
  demoModus: boolean;
  funktionen: Record<string, boolean>;
  personen: { id: string; name: string }[];
}

const OFFENE_ENTSCHEIDUNGEN: [string, string][] = [
  ["O01", "Bevorzugte Tages- und Monatsdarstellung, Reihenfolge"],
  ["O02", "Verbindliche Kürzel, Berufsgruppen, Farben, Standorte und Räume"],
  ["O03", "Meldeweg, genaue Zeitabdeckung, Zusatzbedarf und Qualifikationen"],
  ["O04", "Standardzeiten, offene Enden, Vor- und Nachbereitung, Wegezeiten"],
  ["O05", "Sperre oder Warnung, Umgang mit Einarbeitung, wer darf abweichen"],
  ["O06", "Veröffentlichung, Änderungsfrist, Verantwortliche, Benachrichtigungskanäle"],
  ["O07", "Rollen, Vertretungen, Sichtbarkeit fremder Dienste und Abwesenheitsgründe"],
  ["O08", "Arbeitszeit-, Ruhe-, Pausen-, Vertrags- und Aufbewahrungsregeln"],
  ["O09", "Hosting, Zugang, Verantwortlichkeiten, Sicherung und Datenschutz"],
  ["O10", "Tausch, Übernahme und Dienstbörse: Bedingungen, Beteiligte, Fristen"],
  ["O11", "Ersetzt die App Excel oder läuft sie parallel? Stichtag?"],
  ["O12", "Zeitkonten, Auswertungen, Fairness, Exporte"],
];

export function VerwaltungAnsicht() {
  const { ausfuehren, konto } = useApp();
  const toast = useToast();
  const [d, setD] = useState<KontenDaten | null>(null);
  const [bearbeite, setBearbeite] = useState<Partial<KontoZeile> | null>(null);
  const [pw, setPw] = useState<{ id: string; wert: string } | null>(null);
  const [protokoll, setProtokoll] = useState<{ id: number; zeit: string; konto_name: string; aktion: string; objekt: string }[]>([]);
  const laden = async () => {
    try {
      setD(await rpc<KontenDaten>("konten"));
      setProtokoll(await rpc("protokollListe", { limit: 60 }));
    } catch (e) {
      toast("fehler", fehlerText(e).text);
    }
  };
  useEffect(() => {
    void laden();
  }, []);
  if (!d) return <Laden />;
  const mit = async <T,>(aktion: string, daten: object, ok: string) => {
    const r = await ausfuehren<T>(aktion, daten, ok);
    if (r) void laden();
    return r;
  };
  return (
    <div className="np-view">
      <Karte titel="Anmeldung">
        <p>
          Demo-Anmeldung per Klick ist <strong>{d.demoModus ? "eingeschaltet" : "ausgeschaltet"}</strong>. Sie ersetzt keine echte Zugangskontrolle. Vor einem Pilot mit echten Daten: Demo-Anmeldung ausschalten, für jedes Konto ein Passwort setzen und Zuständigkeiten klären.
        </p>
        <p className="np-muted">Die Rechte selbst werden immer auf dem Server geprüft, auch im Demo-Betrieb. Deaktivierte Konten verlieren sofort auch bestehende Sitzungen.</p>
        <Knopf onClick={() => void mit("demoModusSetzen", { an: !d.demoModus }, "Einstellung gespeichert.")}>{d.demoModus ? "Demo-Anmeldung ausschalten" : "Demo-Anmeldung einschalten"}</Knopf>
      </Karte>

      <Karte titel="Konten" aktionen={<Knopf art="haupt" onClick={() => setBearbeite({ rollen: ["mitarbeit"], bereich: "alle", aktiv: true })}>Konto anlegen</Knopf>}>
        {bearbeite ? (
          <form
            className="np-form"
            onSubmit={async (ev) => {
              ev.preventDefault();
              const r = await mit("kontoSpeichern", { konto: bearbeite }, "Konto gespeichert.");
              if (r) setBearbeite(null);
            }}
          >
            <div className="np-form__row">
              <Feld label="Name">
                <input required value={bearbeite.name ?? ""} onChange={(e) => setBearbeite({ ...bearbeite, name: e.target.value })} />
              </Feld>
              <Feld label="Benutzername">
                <input required value={bearbeite.login ?? ""} onChange={(e) => setBearbeite({ ...bearbeite, login: e.target.value })} />
              </Feld>
              <Feld label="Planungsbereich (nur Disposition)">
                <select value={bearbeite.bereich ?? "alle"} onChange={(e) => setBearbeite({ ...bearbeite, bereich: e.target.value })}>
                  <option value="alle">Alle Berufsgruppen</option>
                  <option value="arzt">Nur Ärztinnen und Ärzte</option>
                  <option value="pflege">Nur Pflege und Studierende</option>
                </select>
              </Feld>
              <Feld label="Person (für Mitarbeitende)">
                <select value={bearbeite.person_id ?? ""} onChange={(e) => setBearbeite({ ...bearbeite, person_id: e.target.value || null })}>
                  <option value="">Keine</option>
                  {d.personen.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Feld>
            </div>
            <fieldset className="np-fieldset">
              <legend>Rollen (eine Berufsbezeichnung verleiht keine App-Rechte)</legend>
              {(Object.keys(KONTO_ROLLE_TEXT) as KontoRolle[]).map((r) => (
                <label key={r} className="np-check">
                  <input
                    type="checkbox"
                    checked={(bearbeite.rollen ?? []).includes(r)}
                    onChange={(e) =>
                      setBearbeite({ ...bearbeite, rollen: e.target.checked ? [...(bearbeite.rollen ?? []), r] : (bearbeite.rollen ?? []).filter((x) => x !== r) })
                    }
                  />
                  {KONTO_ROLLE_TEXT[r]}
                </label>
              ))}
            </fieldset>
            <label className="np-check">
              <input type="checkbox" checked={bearbeite.aktiv !== false} onChange={(e) => setBearbeite({ ...bearbeite, aktiv: e.target.checked })} />
              Aktiv
            </label>
            <div className="np-form__actions">
              <Knopf art="haupt" type="submit">
                Speichern
              </Knopf>
              <Knopf art="leise" onClick={() => setBearbeite(null)}>
                Abbrechen
              </Knopf>
            </div>
          </form>
        ) : null}
        <div className="np-table-wrap">
          <table className="np-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Benutzername</th>
                <th>Rollen</th>
                <th>Status</th>
                <th>Passwort</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.konten.map((k) => (
                <tr key={k.id}>
                  <td>
                    {k.name}
                    {k.bereich !== "alle" ? <span className="np-facts__sub">Bereich: {k.bereich}</span> : null}
                  </td>
                  <td>{k.login}</td>
                  <td>{k.rollen.map((r) => KONTO_ROLLE_TEXT[r]).join(", ")}</td>
                  <td>{k.aktiv ? <Chip ton="ok">Aktiv</Chip> : <Chip ton="neutral">Deaktiviert</Chip>}</td>
                  <td>
                    {pw?.id === k.id ? (
                      <form
                        className="np-inline-form"
                        onSubmit={async (ev) => {
                          ev.preventDefault();
                          const r = await mit("kontoPasswort", { id: k.id, passwort: pw.wert }, "Passwort gesetzt. Bestehende Sitzungen wurden beendet.");
                          if (r) setPw(null);
                        }}
                      >
                        <input type="password" aria-label="Neues Passwort" minLength={10} required value={pw.wert} onChange={(e) => setPw({ id: k.id, wert: e.target.value })} autoComplete="new-password" />
                        <Knopf type="submit">Setzen</Knopf>
                      </form>
                    ) : (
                      <>
                        {k.hat_passwort ? "gesetzt" : "keins"}{" "}
                        <Knopf art="leise" onClick={() => setPw({ id: k.id, wert: "" })}>
                          Passwort setzen
                        </Knopf>
                      </>
                    )}
                  </td>
                  <td>
                    <Knopf art="leise" onClick={() => setBearbeite(k)} disabled={k.id === konto.id}>
                      Bearbeiten
                    </Knopf>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Karte>

      <Karte titel="Funktionen">
        {(["tausch", "uebernahme", "boerse", "lesebestaetigung"] as const).map((f) => (
          <label key={f} className="np-check">
            <input type="checkbox" checked={!!d.funktionen[f]} onChange={(e) => void mit("funktionSetzen", { schluessel: f, an: e.target.checked }, "Funktion geändert.")} />
            {f === "tausch" ? "Diensttausch (bestätigt)" : f === "uebernahme" ? "Übernahme ohne Gegendienst (Vorschlag)" : f === "boerse" ? "Dienstbörse für offene Plätze (Vorschlag)" : "Lesebestätigung für Anweisungen (Vorschlag)"}
          </label>
        ))}
      </Karte>

      <Karte titel="Sicherung und Wiederherstellung">
        <p className="np-muted">Die Sicherung enthält alle Plan-, Kommunikations- und Zeitdaten der Demo, aber keine Passwörter. Eine fehlerhafte Datei verändert nichts: Der letzte gültige Stand bleibt.</p>
        <div className="np-form__actions">
          <Knopf
            onClick={async () => {
              try {
                const s = await rpc("backupExport");
                herunterladen(`NaPraM-Demo-Sicherung-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(s, null, 1), "application/json");
                toast("ok", "Sicherung heruntergeladen.");
              } catch (e) {
                toast("fehler", fehlerText(e).text);
              }
            }}
          >
            Sicherung herunterladen
          </Knopf>
          <label className="np-btn np-btn--zweit np-datei">
            Sicherung wiederherstellen …
            <input
              type="file"
              accept="application/json,.json"
              className="np-sr"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  const s = JSON.parse(await f.text());
                  await mit("backupImport", { sicherung: s }, "Sicherung wiederhergestellt.");
                } catch {
                  toast("fehler", "Die Datei ist kein gültiges JSON. Es wurde nichts verändert.");
                }
                e.target.value = "";
              }}
            />
          </label>
          <Bestaetigen text="Demodaten zurücksetzen" frage="Alle Plan- und Zeitdaten auf die Ausgangsdaten zurücksetzen? Konten bleiben." onJa={() => void mit("demoZuruecksetzen", {}, "Demodaten zurückgesetzt.")} />
        </div>
      </Karte>

      <Karte titel="Vor einem echten Pilot zu entscheiden">
        <p className="np-muted">Diese Punkte kann die Software nicht entscheiden. Sie stammen aus Ihrem Lastenheft und bleiben offen, bis NaPraM sie festlegt.</p>
        <ul className="np-liste">
          {OFFENE_ENTSCHEIDUNGEN.map(([id, t]) => (
            <li key={id}>
              <strong>{id}</strong> {t}
            </li>
          ))}
        </ul>
      </Karte>

      <Karte titel="Technisches Protokoll">
        <ul className="np-protokoll">
          {protokoll.map((p) => (
            <li key={p.id}>
              <span className="np-muted">{zeitpunktText(p.zeit)}</span> {p.aktion} ({p.objekt}) · {p.konto_name}
            </li>
          ))}
        </ul>
      </Karte>
    </div>
  );
}
