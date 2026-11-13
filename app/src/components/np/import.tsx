// Excel-Import: Vorschau mit Zellbelegen, Zuordnung, Prüfbericht, kontrollierte Übernahme, Rücknahme.
import { useEffect, useMemo, useState } from "react";
import { datumKurz, zeitpunktText } from "../../lib/np/typen";
import { kurzHash, mappeLesen, sha256, spaltenVorschlag, vorschauErstellen, type Kandidat, type Mappe, type Vorschau } from "../../lib/np/excel";
import { fehlerText, rpc } from "../../lib/np/api";
import { Bestaetigen, Chip, Feld, Karte, Knopf, Laden, Leer, useApp, useToast } from "./ui";

interface Lauf {
  id: string;
  dateiname: string;
  blatt: string;
  zeit: string;
  konto_name: string;
  status: string;
  hash: string;
  bericht: { uebernommen?: string[]; uebersprungen?: string[]; quellzellen?: number; ungeklaert?: number; ausgeschlossen?: number };
}

const KLASSE_TEXT: Record<Kandidat["klasse"], string> = {
  kopf: "Kopf",
  datum: "Datum",
  einsatz: "Personaleinsatz",
  programm: "Programm/Bedarf",
  verfuegbarkeit: "Verfügbarkeit",
  hinweis: "Hinweis",
  ungeklaert: "Ungeklärt",
};

export function ImportAnsicht() {
  const { plan, ausfuehren, neuLaden } = useApp();
  const toast = useToast();
  const [datei, setDatei] = useState<{ name: string; groesse: number; hash: string } | null>(null);
  const [mappe, setMappe] = useState<Mappe | null>(null);
  const [blatt, setBlatt] = useState("");
  const [vorschau, setVorschau] = useState<Vorschau | null>(null);
  const [aliase, setAliase] = useState<Record<string, string>>({});
  const [spalten, setSpalten] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<"" | Kandidat["status"]>("");
  const [laeufe, setLaeufe] = useState<Lauf[]>([]);
  const [fehler, setFehler] = useState("");
  const [blattDaten, setBlattDaten] = useState<Awaited<ReturnType<Mappe["lesen"]>> | null>(null);

  const ladeLaeufe = async () => {
    try {
      setLaeufe(await rpc<Lauf[]>("importListe"));
      const z = await rpc<{ aliase: Record<string, string>; spalten: Record<string, string> }>("importZuordnung");
      setAliase(z.aliase);
      setSpalten(z.spalten);
    } catch (e) {
      setFehler(fehlerText(e).text);
    }
  };
  useEffect(() => {
    void ladeLaeufe();
  }, []);
  useEffect(() => {
    if (blattDaten) setVorschau(vorschauErstellen(blattDaten, aliase, spalten));
  }, [blattDaten, aliase, spalten]);

  const mappingVersion = useMemo(() => kurzHash(JSON.stringify({ aliase, spalten })), [aliase, spalten]);
  if (!plan) return <Laden />;

  const dateiGewaehlt = async (f: File | undefined) => {
    setFehler("");
    setVorschau(null);
    setBlattDaten(null);
    if (!f) return;
    try {
      const buf = await f.arrayBuffer();
      const m = await mappeLesen(buf);
      setDatei({ name: f.name, groesse: f.size, hash: await sha256(buf) });
      setMappe(m);
      const start = m.blaetter.find((b) => b.sichtbar) ?? m.blaetter[0];
      if (start) {
        setBlatt(start.name);
        setBlattDaten(await m.lesen(start.name));
      }
    } catch (e) {
      setFehler(`Die Datei konnte nicht gelesen werden: ${fehlerText(e).text} Es wurde nichts verändert.`);
    }
  };
  const blattWechseln = async (name: string) => {
    if (!mappe) return;
    setBlatt(name);
    setBlattDaten(await mappe.lesen(name));
  };

  const kuerzelGefunden = new Set<string>();
  for (const k of vorschau?.kandidaten ?? []) if (k.kuerzel) kuerzelGefunden.add(k.kuerzel);
  for (const k of Object.keys(aliase)) kuerzelGefunden.add(k);

  const uebernehmbar = (vorschau?.kandidaten ?? []).filter((k) => k.status === "zugeordnet" && (k.klasse === "einsatz" || k.klasse === "programm"));
  const zaehl = (s: Kandidat["status"]) => (vorschau?.kandidaten ?? []).filter((k) => k.status === s && k.klasse !== "kopf" && k.klasse !== "datum").length;

  const uebernehmen = async () => {
    if (!vorschau || !datei) return;
    const r = await ausfuehren<{ lauf: string; bericht: { uebernommen: string[]; uebersprungen: string[] } }>("importUebernehmen", {
      hash: datei.hash,
      dateiname: datei.name,
      blatt,
      mapping_version: mappingVersion,
      quellzellen: vorschau.quellzellen,
      kandidatenGesamt: vorschau.kandidaten.length,
      ungeklaert: zaehl("ungeklaert"),
      ausgeschlossen: zaehl("ausgeschlossen"),
      kandidaten: uebernehmbar.map((k) => ({
        zelle: k.bereich,
        text: k.text,
        typ: k.klasse,
        datum: k.datum,
        saal_id: k.saal_id,
        person_id: k.person_id,
        start: k.start,
        ende: k.ende,
        ende_art: k.ende_art,
        op_start: k.op_start,
        op_ende: k.op_ende,
        abgesagt: k.abgesagt,
        einarbeitung: k.einarbeitung,
      })),
    });
    if (r) {
      toast("ok", `In den Entwurf übernommen: ${r.bericht.uebernommen.length}. Übersprungen (schon vorhanden): ${r.bericht.uebersprungen.length}. Ungeklärtes bleibt außen vor.`);
      void ladeLaeufe();
    }
  };

  const zeigen = (vorschau?.kandidaten ?? []).filter((k) => !filter || k.status === filter);
  const saalName = (id: string | null) => plan.saele.find((s) => s.id === id)?.name ?? "";
  const personName = (id: string | null) => plan.personen.find((p) => p.id === id)?.name ?? "";

  return (
    <div className="np-view">
      <Karte titel="1. Excel-Datei wählen">
        <div className="np-note np-note--gap">
          <p className="np-note__title">Nur Testdateien</p>
          <p>
            Echte Dienstpläne mit Personaldaten erst nach den Pilotvoraussetzungen verwenden (Zugriff, Betrieb, Datenschutz). Die Datei wird nur in Ihrem Browser gelesen und nicht verändert. An den Server gehen nur die Einträge, die Sie übernehmen.
          </p>
        </div>
        <p>
          <a className="np-link" href="/demo/NaPraM-Demo-Excel.xlsx" download>
            Erfundene Beispiel-Excel herunterladen
          </a>{" "}
          (Aufbau wie der Dienstplan: Datum in Spalte A, verbundene Zellen, Verfügbarkeiten, Programmspalten).
        </p>
        <Feld label="Datei (.xlsx)">
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => void dateiGewaehlt(e.target.files?.[0])} />
        </Feld>
        {fehler ? <p className="np-gap">{fehler}</p> : null}
        {datei && mappe ? (
          <>
            <p className="np-muted">
              {datei.name}, {Math.round(datei.groesse / 1024)} KB, SHA-256 {datei.hash.slice(0, 16)}…
            </p>
            <Feld label="Monatsblatt">
              <select value={blatt} onChange={(e) => void blattWechseln(e.target.value)}>
                {mappe.blaetter.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name} {b.sichtbar ? "" : "(ausgeblendet)"}
                  </option>
                ))}
              </select>
            </Feld>
            <p className="np-muted">Es wird nur das gewählte Blatt gelesen. Ausgeblendet heißt nicht „veraltet“, aber historische Blätter werden nicht automatisch übernommen.</p>
          </>
        ) : null}
      </Karte>

      {vorschau ? (
        <Karte
          titel="2. Zuordnung prüfen"
          aktionen={
            <Knopf onClick={() => void ausfuehren("importZuordnung", { speichern: true, aliase, spalten }, "Zuordnung gespeichert.")}>Zuordnung speichern</Knopf>
          }
        >
          <p className="np-muted">Spalten werden nie fest an Säle gebunden. Jede Spalte und jedes Kürzel ordnen Sie hier ausdrücklich zu. Zuordnungsversion {mappingVersion}.</p>
          <div className="np-zuordnung">
            <div>
              <h3 className="np-h3">Spalten</h3>
              {vorschau.spaltenKoepfe.map((s) => {
                const key = `${s.spalte}: ${s.kopf}`;
                const aktWert = spalten[key] ?? spalten[s.kopf] ?? spaltenVorschlag(s.kopf);
                return (
                <Feld key={s.spalte} label={key}>
                  <select value={aktWert} onChange={(e) => setSpalten({ ...spalten, [key]: e.target.value })}>
                    <option value="ungeklaert:">Ungeklärt (nicht übernehmen)</option>
                    <option value="ignorieren:">Ignorieren</option>
                    <option value="hinweis:">Hinweis (kein Dienst)</option>
                    <option value="verfuegbarkeit:">Verfügbarkeit (erzeugt keinen Dienst)</option>
                    {plan.saele.map((sa) => (
                      <option key={`e${sa.id}`} value={`einsatz:${sa.id}`}>
                        Personaleinsätze in {sa.name}, {plan.standorte.find((x) => x.id === sa.standort_id)?.name}
                      </option>
                    ))}
                    {plan.saele.map((sa) => (
                      <option key={`p${sa.id}`} value={`programm:${sa.id}`}>
                        OP-Programm in {sa.name}, {plan.standorte.find((x) => x.id === sa.standort_id)?.name}
                      </option>
                    ))}
                  </select>
                </Feld>
                );
              })}
            </div>
            <div>
              <h3 className="np-h3">Kürzel</h3>
              {[...kuerzelGefunden].sort().map((k) => (
                <Feld key={k} label={k}>
                  <select value={aliase[k] ?? ""} onChange={(e) => setAliase({ ...aliase, [k]: e.target.value })}>
                    <option value="">Nicht zugeordnet</option>
                    {plan.personen.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Feld>
              ))}
            </div>
          </div>
        </Karte>
      ) : null}

      {vorschau ? (
        <Karte titel="3. Prüfbericht">
          <ul className="np-kennzahlen">
            <li>
              <strong>{vorschau.quellzellen}</strong> befüllte Quellzellen
            </li>
            <li>
              <strong>{vorschau.kandidaten.length}</strong> Kandidaten (eine Zelle kann mehrere erzeugen)
            </li>
            <li>
              <strong>{uebernehmbar.length}</strong> übernehmbar
            </li>
            <li>
              <strong>{zaehl("ungeklaert")}</strong> ungeklärt (werden nicht übernommen)
            </li>
            <li>
              <strong>{zaehl("ausgeschlossen")}</strong> ausgeschlossen mit Begründung
            </li>
          </ul>
          <Feld label="Anzeigen">
            <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
              <option value="">Alle</option>
              <option value="zugeordnet">Übernehmbar</option>
              <option value="ungeklaert">Ungeklärt</option>
              <option value="ausgeschlossen">Ausgeschlossen</option>
            </select>
          </Feld>
          <div className="np-table-wrap">
            <table className="np-table">
              <thead>
                <tr>
                  <th>Zelle</th>
                  <th>Text</th>
                  <th>Einstufung</th>
                  <th>Ziel</th>
                  <th>Status und Begründung</th>
                </tr>
              </thead>
              <tbody>
                {zeigen.map((k, i) => (
                  <tr key={`${k.zelle}-${i}`}>
                    <td>{k.bereich}</td>
                    <td>{k.text}</td>
                    <td>{KLASSE_TEXT[k.klasse]}</td>
                    <td>
                      {k.datum ? datumKurz(k.datum) : ""} {saalName(k.saal_id)} {personName(k.person_id)}
                      {k.klasse === "einsatz" && k.start ? ` ${k.start} bis ${k.ende ?? (k.ende_art === "offen_bis_op_ende" ? "OP-Ende (offen)" : "offen")}` : ""}
                      {k.klasse === "programm" && k.op_start ? ` OP ${k.op_start} bis ${k.op_ende ?? "offen"}` : ""}
                    </td>
                    <td>
                      <Chip ton={k.status === "zugeordnet" ? "ok" : k.status === "ungeklaert" ? "info" : "neutral"}>
                        {k.status === "zugeordnet" ? "Übernehmbar" : k.status === "ungeklaert" ? "Ungeklärt" : "Ausgeschlossen"}
                      </Chip>
                      {k.gruende.map((g, j) => (
                        <span key={j} className="np-facts__sub">
                          {g}
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="np-form__actions">
            <Knopf art="haupt" disabled={!uebernehmbar.length} onClick={() => void uebernehmen()}>
              {uebernehmbar.length} Einträge in den Entwurf übernehmen
            </Knopf>
          </div>
          <p className="np-muted">
            Übernommen wird in den Entwurf, nicht in den veröffentlichten Plan. Programme aus Excel erhalten den Status „ungeklärt“. Dieselbe Datei mit derselben Zuordnung wird kein zweites Mal übernommen.
          </p>
        </Karte>
      ) : null}

      <Karte titel="Importläufe">
        {laeufe.length ? (
          <ul className="np-karten-liste">
            {laeufe.map((l) => (
              <li key={l.id}>
                <p>
                  <strong>{l.dateiname}</strong>, Blatt {l.blatt} · {zeitpunktText(l.zeit)} · {l.konto_name} ·{" "}
                  <Chip ton={l.status === "uebernommen" ? "ok" : "neutral"}>{l.status === "uebernommen" ? "Übernommen" : "Zurückgenommen"}</Chip>
                </p>
                <p className="np-muted">
                  Übernommen {l.bericht.uebernommen?.length ?? 0}, übersprungen {l.bericht.uebersprungen?.length ?? 0}, ungeklärt {l.bericht.ungeklaert ?? 0}, ausgeschlossen {l.bericht.ausgeschlossen ?? 0}. Hash {l.hash.slice(0, 12)}…
                </p>
                {l.status === "uebernommen" ? (
                  <Bestaetigen
                    text="Import zurücknehmen"
                    frage="Nur unveränderte Importeinträge werden entfernt. Später bearbeitete bleiben erhalten. Fortfahren?"
                    onJa={async () => {
                      const r = await ausfuehren<{ behalten: number }>("importZuruecknehmen", { id: l.id }, "Import zurückgenommen.");
                      if (r) {
                        if (r.behalten) toast("info", `${r.behalten} später bearbeitete Einsätze bleiben erhalten.`);
                        void ladeLaeufe();
                        void neuLaden();
                      }
                    }}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <Leer>Noch keine Importe.</Leer>
        )}
      </Karte>
    </div>
  );
}
