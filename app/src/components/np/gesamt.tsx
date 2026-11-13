// Intuitiv verständliche Gesamtansicht (Leitstand) für Planerinnen und Planer:
// 1. Tages-Tableau: alle aktiven OP-Säle in einer kompakten Übersicht + freie Personal-Reserve rechts daneben
// 2. Wochen-Matrix (Säle Mo bis Fr): das gesamte OP-Programm der Woche auf einem Bildschirm
// 3. Personal-Woche (Team Mo bis Fr): wer arbeitet wann wo, wer ist verfügbar und noch frei, wer ist abwesend
import { useMemo, useState } from "react";
import {
  PROGRAMM_STATUS_TEXT,
  TAETIGKEIT_TEXT,
  TYP_TEXT,
  datumKurz,
  datumLang,
  heuteBerlin,
  istGueltigesDatum,
  tagVerschieben,
  uhrAusMinuten,
  wochentag,
  zeitspanne,
  type Bedarf,
  type Einsatz,
  type Person,
  type PersonTyp,
  type Planungsdaten,
  type Programm,
  type Saal,
} from "../../lib/np/typen";
import { pruefeZeitraum, type Abdeckung, type Befund, type Tagespruefung } from "../../lib/np/pruefungen";
import { AuswahlSchublade, type Auswahl } from "./tag";
import { Chip, Feld, Knopf, Laden, darf, useApp } from "./ui";
import { IconArzt, IconHaken, IconLuecke, IconOffenesEnde, IconPfeil, IconPflege, IconStudent } from "../np-icons";

type Perspektive = "tableau" | "woche_saele" | "woche_personal";
type FokusFilter = "alle" | "offen" | "pruefen";

function zeitKompakt(e: Pick<Einsatz, "start" | "ende">): string {
  return `${e.start} bis ${e.ende ?? "offen"}`;
}

const STANDORT_RANG: Record<string, number> = {
  "st-ocm": 1,
  "st-implaneo": 2,
  "st-lmc": 3,
  "st-artedent": 4,
  "st-derma": 5,
  "st-kleeberger": 6,
  "st-engelschalk": 7,
  "st-bbm": 8,
  "st-schubert": 9,
  "st-zusatz": 10,
  "st-smile": 11,
  "st-gilching": 12,
  "st-true": 13,
  "st-isthetikum": 14,
  "st-einstein": 15,
};

function sortiereSaele(saele: Saal[]): Saal[] {
  return [...saele].sort(
    (a, b) => (STANDORT_RANG[a.standort_id] ?? 99) - (STANDORT_RANG[b.standort_id] ?? 99) || a.name.localeCompare(b.name),
  );
}

function wochenMontag(iso: string): string {
  return tagVerschieben(iso, -((wochentag(iso) + 6) % 7));
}

export function GesamtAnsicht({
  datum,
  setDatum,
  markiert,
  standort,
  setStandort,
}: {
  datum: string;
  setDatum: (d: string) => void;
  markiert: Set<string>;
  standort: string;
  setStandort: (s: string) => void;
}) {
  const { plan, konto } = useApp();
  const [perspektive, setPerspektive] = useState<Perspektive>("tableau");
  const [fokus, setFokus] = useState<FokusFilter>("alle");
  const [suche, setSuche] = useState("");
  const [berufFilter, setBerufFilter] = useState<"" | PersonTyp>("");
  const [auswahl, setAuswahl] = useState<Auswahl | null>(null);

  const montag = useMemo(() => wochenMontag(datum), [datum]);
  const wochentage = useMemo(() => {
    const basis = Array.from({ length: 5 }, (_, i) => tagVerschieben(montag, i));
    if (!plan) return basis;
    const sa = tagVerschieben(montag, 5);
    const so = tagVerschieben(montag, 6);
    const hatTag = (t: string) => plan.programme.some((p) => p.datum === t) || plan.einsaetze.some((e) => e.datum === t);
    return [...basis, ...(hatTag(sa) ? [sa] : []), ...(hatTag(so) ? [so] : [])];
  }, [plan, montag]);

  const pruefStart = perspektive === "tableau" ? datum : montag;
  const pruefEnde = perspektive === "tableau" ? datum : tagVerschieben(montag, 6);
  const pruefung = useMemo(() => (plan ? pruefeZeitraum(plan, pruefStart, pruefEnde) : null), [plan, pruefStart, pruefEnde]);

  if (!plan || !pruefung) return <Laden />;
  const darfPlanen = darf(konto, "dispo");
  const suchText = suche.trim().toLowerCase();

  return (
    <div className="np-view np-gesamt">
      {/* Obere Steuerleiste: Perspektive, Tag/Woche, Schnellsuche, Aktionen */}
      <section className="np-gesamt__bar" aria-label="Gesamtansicht steuern">
        <div className="np-perspektiven" role="tablist" aria-label="Darstellungsart der Gesamtansicht">
          {(
            [
              ["tableau", "Tages-Tableau (Säle & Reserve)"],
              ["woche_saele", "Wochen-Matrix (Säle Mo bis Fr)"],
              ["woche_personal", "Personal-Woche (Team Mo bis Fr)"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={perspektive === id}
              className="np-perspektive"
              onClick={() => setPerspektive(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="np-gesamt__controls">
          <div className="np-datefield">
            <label htmlFor="np-gesamt-datum" className="np-label">
              {perspektive === "tableau" ? "Gewählter Tag" : `Woche ab ${datumKurz(montag)}`}
            </label>
            <div className="np-datefield__row">
              <button
                type="button"
                className="np-stepper"
                aria-label={perspektive === "tableau" ? "Vorheriger Tag" : "Vorherige Woche"}
                onClick={() => setDatum(tagVerschieben(datum, perspektive === "tableau" ? -1 : -7))}
              >
                <IconPfeil richtung="links" />
              </button>
              <input
                id="np-gesamt-datum"
                type="date"
                className="np-dateinput"
                value={datum}
                onChange={(e) => {
                  if (istGueltigesDatum(e.target.value)) setDatum(e.target.value);
                }}
              />
              <button
                type="button"
                className="np-stepper"
                aria-label={perspektive === "tableau" ? "Nächster Tag" : "Nächste Woche"}
                onClick={() => setDatum(tagVerschieben(datum, perspektive === "tableau" ? 1 : 7))}
              >
                <IconPfeil richtung="rechts" />
              </button>
              <button type="button" className="np-dayjump" onClick={() => setDatum(heuteBerlin())}>
                Heute
              </button>
            </div>
          </div>

          <Feld label="Standort">
            <select value={standort} onChange={(e) => setStandort(e.target.value)}>
              <option value="alle">Alle Standorte</option>
              {plan.standorte.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Feld>

          <Feld label="Schnellfilter (Kürzel / Ort / Operateur)">
            <input
              type="search"
              placeholder="z. B. LaWei, LMC, Wachtel …"
              value={suche}
              onChange={(e) => setSuche(e.target.value)}
            />
          </Feld>

          {darfPlanen ? (
            <div className="np-controls__actions">
              <Knopf art="haupt" onClick={() => setAuswahl({ typ: "neuerEinsatz", vorgabe: { datum } })}>
                + Einsatz
              </Knopf>
              <Knopf onClick={() => setAuswahl({ typ: "neuesProgramm" })}>+ OP-Programm</Knopf>
              <Knopf art="leise" onClick={() => window.print()}>
                Drucken
              </Knopf>
            </div>
          ) : null}
        </div>

        {perspektive === "tableau" ? (
          <div className="np-weekstrip" role="group" aria-label="Schnellwahl Wochentag">
            <span className="np-weekstrip__label">Wochentag:</span>
            {Array.from({ length: 5 }, (_, i) => tagVerschieben(montag, i)).map((t) => (
              <button
                key={t}
                type="button"
                className="np-weekstrip__btn"
                aria-pressed={t === datum}
                onClick={() => setDatum(t)}
              >
                {datumKurz(t)}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {perspektive === "tableau" ? (
        <TagesTableau
          plan={plan}
          pruefung={pruefung}
          datum={datum}
          standort={standort}
          suchText={suchText}
          fokus={fokus}
          setFokus={setFokus}
          markiert={markiert}
          darfPlanen={darfPlanen}
          setAuswahl={setAuswahl}
        />
      ) : null}

      {perspektive === "woche_saele" ? (
        <WochenMatrixSaele
          plan={plan}
          pruefung={pruefung}
          tage={wochentage}
          aktDatum={datum}
          standort={standort}
          suchText={suchText}
          markiert={markiert}
          darfPlanen={darfPlanen}
          onTagWaehlen={(t) => {
            setDatum(t);
            setPerspektive("tableau");
          }}
          setAuswahl={setAuswahl}
        />
      ) : null}

      {perspektive === "woche_personal" ? (
        <PersonalWoche
          plan={plan}
          pruefung={pruefung}
          tage={wochentage}
          suchText={suchText}
          berufFilter={berufFilter}
          setBerufFilter={setBerufFilter}
          darfPlanen={darfPlanen}
          setAuswahl={setAuswahl}
        />
      ) : null}

      <AuswahlSchublade auswahl={auswahl} setAuswahl={setAuswahl} datum={datum} />
    </div>
  );
}

// ============================================================================
// 1. TAGES-TABLEAU: Alle Säle einzeilig + Personal-Reserve rechts daneben
// ============================================================================
function TagesTableau({
  plan,
  pruefung,
  datum,
  standort,
  suchText,
  fokus,
  setFokus,
  markiert,
  darfPlanen,
  setAuswahl,
}: {
  plan: Planungsdaten;
  pruefung: Tagespruefung;
  datum: string;
  standort: string;
  suchText: string;
  fokus: FokusFilter;
  setFokus: (f: FokusFilter) => void;
  markiert: Set<string>;
  darfPlanen: boolean;
  setAuswahl: (a: Auswahl) => void;
}) {
  const tagesProgramme = plan.programme.filter((p) => p.datum === datum && (standort === "alle" || p.standort_id === standort));
  const tagesBedarfe = plan.bedarfe.filter((b) => b.datum === datum && (standort === "alle" || b.standort_id === standort));
  const tagesEinsaetze = plan.einsaetze.filter((e) => e.datum === datum && (standort === "alle" || e.standort_id === standort));

  // OP-Zeilen bilden (alle Säle außer Einsteinstraße, die rechts kompakt als Praxisblock steht, sofern nicht explizit gefiltert)
  const opSaele = sortiereSaele(
    plan.saele.filter((sa) => {
      if (standort !== "alle" && sa.standort_id !== standort) return false;
      if (sa.id === "sa-einstein" && standort === "alle") return false;
      return (
        tagesProgramme.some((p) => p.saal_id === sa.id) ||
        tagesBedarfe.some((b) => b.saal_id === sa.id) ||
        tagesEinsaetze.some((e) => e.saal_id === sa.id)
      );
    }),
  );

  const zeilen = opSaele.map((sa) => {
    const st = plan.standorte.find((x) => x.id === sa.standort_id);
    const prog = tagesProgramme.find((p) => p.saal_id === sa.id) ?? null;
    const rb = tagesBedarfe.filter((b) => b.saal_id === sa.id);
    const re = tagesEinsaetze.filter((e) => e.saal_id === sa.id);
    const arztBedarf = rb.find((b) => b.rolle === "arzt") ?? null;
    const pflegeBedarf = rb.find((b) => b.rolle === "pflege") ?? null;
    const sonstigeBedarfe = rb.filter((b) => b.rolle !== "arzt" && b.rolle !== "pflege");
    const abArzt = arztBedarf ? pruefung.bedarf.get(arztBedarf.id) : undefined;
    const abPflege = pflegeBedarf ? pruefung.bedarf.get(pflegeBedarf.id) : undefined;

    const arztEinsaetze = re.filter((e) => (arztBedarf && e.bedarf_id === arztBedarf.id) || (!e.bedarf_id && plan.personen.find((p) => p.id === e.person_id)?.typ === "arzt"));
    const pflegeEinsaetze = re.filter((e) => !arztEinsaetze.includes(e));

    const offen = rb.reduce((n, b) => n + (pruefung.bedarf.get(b.id)?.unbesetzt ?? 0), 0);
    const befunde = [
      ...re.flatMap((e) => pruefung.einsatz.get(e.id) ?? []),
      ...rb.flatMap((b) => pruefung.bedarf.get(b.id)?.befunde ?? []),
    ];
    const hatWarnung = befunde.some((f) => f.schwere === "sperre" || f.schwere === "hinweis") || re.some((e) => e.status === "pruefen");
    const hatOffenesEnde = re.some((e) => e.ende === null) || (prog !== null && prog.status !== "abgesagt" && prog.op_ende === null);
    const istAbgesagt = prog?.status === "abgesagt";

    const suchbar = [
      st?.name,
      sa.name,
      prog?.meldung,
      ...re.map((e) => `${plan.personen.find((p) => p.id === e.person_id)?.name ?? ""} ${e.notiz}`),
    ]
      .join(" ")
      .toLowerCase();

    return {
      sa,
      st,
      prog,
      arztBedarf,
      pflegeBedarf,
      sonstigeBedarfe,
      abArzt,
      abPflege,
      arztEinsaetze,
      pflegeEinsaetze,
      offen,
      befunde,
      hatWarnung,
      hatOffenesEnde,
      istAbgesagt,
      suchbar,
    };
  });

  // Kennzahlen für die 4 Ampel-Kacheln oben
  const aktiveZeilen = zeilen.filter((z) => !z.istAbgesagt);
  const abgesagtZahl = zeilen.filter((z) => z.istAbgesagt).length;
  const offenGesamt = zeilen.reduce((n, z) => n + z.offen, 0);
  const pruefZeilenZahl = zeilen.filter((z) => z.hatWarnung || z.hatOffenesEnde).length;

  // Personal-Reserve & Tagesstatus für den gewählten Tag (über den ganzen Plan dieses Tages)
  const alleTagesEinsaetze = plan.einsaetze.filter((e) => e.datum === datum);
  const eingeteiltHeute = new Set(alleTagesEinsaetze.map((e) => e.person_id));
  const abwesendHeute = plan.abwesenheiten.filter((a) => a.von <= datum && a.bis >= datum && a.status !== "abgelehnt");
  const abwesendIds = new Set(abwesendHeute.map((a) => a.person_id));
  const verfHeute = plan.verfuegbarkeiten.filter((v) => v.datum === datum && v.art !== "nicht_verfuegbar");

  const freieReserve = verfHeute
    .filter((v) => !eingeteiltHeute.has(v.person_id) && !abwesendIds.has(v.person_id))
    .map((v) => ({ v, person: plan.personen.find((p) => p.id === v.person_id) }))
    .filter((x): x is { v: (typeof verfHeute)[number]; person: Person } => !!x.person && x.person.aktiv);

  const reserveArzt = freieReserve.filter((x) => x.person.typ === "arzt");
  const reservePflege = freieReserve.filter((x) => x.person.typ === "pflege");
  const reserveStud = freieReserve.filter((x) => x.person.typ === "studierend");

  const praxisEinsaetze = alleTagesEinsaetze.filter((e) => e.saal_id === "sa-einstein" || !e.saal_id);

  const gefilterteZeilen = zeilen.filter((z) => {
    if (suchText && !z.suchbar.includes(suchText)) return false;
    if (fokus === "offen") return z.offen > 0;
    if (fokus === "pruefen") return z.hatWarnung || z.hatOffenesEnde || z.prog?.status === "ungeklaert";
    return true;
  });

  return (
    <>
      {/* 4 klickbare Ampel-Kennzahlen */}
      <div className="np-kpi-strip" role="region" aria-label="Tagesüberblick in Zahlen">
        <button
          type="button"
          className={`np-kpi${fokus === "alle" ? " is-active" : ""}`}
          onClick={() => setFokus("alle")}
        >
          <span className="np-kpi__num">{aktiveZeilen.length}</span>
          <span className="np-kpi__label">
            Aktive OP-Säle am {datumKurz(datum)}
            {abgesagtZahl ? ` (${abgesagtZahl} abgesagt)` : ""}
          </span>
          <span className="np-kpi__sub">Alle Säle anzeigen</span>
        </button>

        <button
          type="button"
          className={`np-kpi ${offenGesamt > 0 ? "np-kpi--gap" : "np-kpi--ok"}${fokus === "offen" ? " is-active" : ""}`}
          onClick={() => setFokus(fokus === "offen" ? "alle" : "offen")}
        >
          <span className="np-kpi__num">{offenGesamt}</span>
          <span className="np-kpi__label">{offenGesamt === 1 ? "Offener Platz / Zeitlücke" : "Offene Plätze / Zeitlücken"}</span>
          <span className="np-kpi__sub">{fokus === "offen" ? "Filter aktiv (klicken für alle)" : "Klick zeigt nur Lücken"}</span>
        </button>

        <button
          type="button"
          className={`np-kpi ${pruefZeilenZahl > 0 ? "np-kpi--warn" : ""}${fokus === "pruefen" ? " is-active" : ""}`}
          onClick={() => setFokus(fokus === "pruefen" ? "alle" : "pruefen")}
        >
          <span className="np-kpi__num">{pruefZeilenZahl}</span>
          <span className="np-kpi__label">Säle mit Hinweis / offenem Ende</span>
          <span className="np-kpi__sub">{fokus === "pruefen" ? "Filter aktiv (klicken für alle)" : "Klick filtert Prüfpunkte"}</span>
        </button>

        <div className="np-kpi np-kpi--reserve">
          <span className="np-kpi__num">{freieReserve.length}</span>
          <span className="np-kpi__label">Verfügbar & noch frei im OP</span>
          <span className="np-kpi__sub">
            {reserveArzt.length} Ärztl. · {reservePflege.length} Pflege · {reserveStud.length} Stud.
          </span>
        </div>
      </div>

      <div className="np-tableau-layout">
        {/* Haupttabelle: 1 Zeile je OP-Saal */}
        <section className="np-card np-tableau-card" aria-label={`OP-Tableau für ${datumLang(datum)}`}>
          <div className="np-card__head">
            <h2 className="np-card__title">{datumLang(datum)} · OP-Gesamtübersicht</h2>
            {fokus !== "alle" ? (
              <Knopf art="leise" onClick={() => setFokus("alle")}>
                Alle {zeilen.length} Säle zeigen
              </Knopf>
            ) : (
              <span className="np-muted">Jeder Baustein ist direkt anklickbar</span>
            )}
          </div>

          {!gefilterteZeilen.length ? (
            <div className="np-empty">
              <p className="np-empty__title">
                {zeilen.length === 0 ? `Für ${datumLang(datum)} sind keine OP-Säle eingetragen.` : "Kein Saal passt zum gewählten Filter."}
              </p>
              {zeilen.length > 0 ? (
                <Knopf onClick={() => { setFokus("alle"); }}>Alle Säle einblenden</Knopf>
              ) : null}
            </div>
          ) : (
            <div className="np-table-wrap">
              <table className="np-tableau">
                <thead>
                  <tr>
                    <th>Standort & Saal</th>
                    <th>OP-Programm & Zeit</th>
                    <th>Arztplatz</th>
                    <th>Pflegeplatz (+ Stud. / Einarb.)</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {gefilterteZeilen.map((z) => (
                    <tr
                      key={z.sa.id}
                      className={
                        z.istAbgesagt
                          ? "np-tableau__row is-abgesagt"
                          : z.offen > 0
                            ? "np-tableau__row is-gap"
                            : "np-tableau__row"
                      }
                    >
                      <td>
                        <strong className="np-tableau__saal">{z.sa.name}</strong>
                        <span className="np-tableau__standort">{z.st?.name}</span>
                      </td>

                      <td>
                        {z.prog ? (
                          <button
                            type="button"
                            className="np-prog-pill"
                            onClick={() => setAuswahl({ typ: "programm", id: z.prog!.id })}
                          >
                            <span className="np-time np-prog-pill__time">
                              {z.prog.op_start ? zeitspanne(z.prog.op_start, z.prog.op_ende) : "OP-Zeit eintragen …"}
                            </span>
                            {z.prog.meldung && !z.prog.meldung.includes("OP-Ende im Blatt offen") ? (
                              <span className="np-prog-pill__sub">{z.prog.meldung}</span>
                            ) : null}
                            {z.istAbgesagt ? (
                              <span className="np-prog-pill__cancel">Abgesagt: {z.prog.absage_grund || "laut Plan"}</span>
                            ) : z.prog.status !== "bestaetigt" ? (
                              <Chip ton="info">{PROGRAMM_STATUS_TEXT[z.prog.status]}</Chip>
                            ) : null}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="np-prog-pill"
                            onClick={() => setAuswahl({ typ: "neuesProgramm", vorgabe: { datum, standort_id: z.sa.standort_id, saal_id: z.sa.id } })}
                          >
                            + Programm anlegen
                          </button>
                        )}
                      </td>

                      <td>
                        <RollenZelle
                          plan={plan}
                          pruefung={pruefung}
                          bedarf={z.arztBedarf}
                          abdeckung={z.abArzt}
                          einsaetze={z.arztEinsaetze}
                          istAbgesagt={z.istAbgesagt}
                          markiert={markiert}
                          darfPlanen={darfPlanen}
                          leerLabel="+ Arzt einteilen"
                          setAuswahl={setAuswahl}
                        />
                      </td>

                      <td>
                        <RollenZelle
                          plan={plan}
                          pruefung={pruefung}
                          bedarf={z.pflegeBedarf}
                          abdeckung={z.abPflege}
                          einsaetze={z.pflegeEinsaetze}
                          istAbgesagt={z.istAbgesagt}
                          markiert={markiert}
                          darfPlanen={darfPlanen}
                          leerLabel="+ Pflege einteilen"
                          setAuswahl={setAuswahl}
                        />
                        {z.sonstigeBedarfe.map((sb) => (
                          <button
                            key={sb.id}
                            type="button"
                            className="np-mini-chip np-mini-chip--info"
                            onClick={() => setAuswahl({ typ: "bedarf", id: sb.id })}
                          >
                            Zusatzbedarf: {zeitspanne(sb.start, sb.ende)}
                          </button>
                        ))}
                      </td>

                      <td>
                        {z.istAbgesagt ? (
                          <Chip ton="neutral">Abgesagt</Chip>
                        ) : z.offen > 0 ? (
                          <Chip ton="gap">{z.offen === 1 ? "1 Platz offen" : `${z.offen} offen`}</Chip>
                        ) : z.hatWarnung ? (
                          <Chip ton="warn">Prüfhinweis</Chip>
                        ) : z.hatOffenesEnde ? (
                          <Chip ton="info">Bis OP-Ende</Chip>
                        ) : (
                          <Chip ton="ok">Voll besetzt</Chip>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Rechte Seitenspalte: Freie Reserve, Praxis/Einsteinstraße, Abwesenheiten */}
        <aside className="np-reserve" aria-label="Personal-Übersicht des Tages">
          <section className="np-card np-reserve__box">
            <h3 className="np-card__title">Frei & verfügbar ({freieReserve.length})</h3>
            <p className="np-muted">Heute verfügbar gemeldet und noch keinem OP-Saal zugeteilt. Klick plant direkt ein:</p>
            <ReserveGruppe titel="Ärztlicher Dienst" liste={reserveArzt} datum={datum} darfPlanen={darfPlanen} setAuswahl={setAuswahl} />
            <ReserveGruppe titel="Anästhesiepflege" liste={reservePflege} datum={datum} darfPlanen={darfPlanen} setAuswahl={setAuswahl} />
            <ReserveGruppe titel="Studierende" liste={reserveStud} datum={datum} darfPlanen={darfPlanen} setAuswahl={setAuswahl} />
            {!freieReserve.length ? <p className="np-muted">Keine ungeteilten Verfügbarkeiten an diesem Tag.</p> : null}
          </section>

          {praxisEinsaetze.length ? (
            <section className="np-card np-reserve__box">
              <h3 className="np-card__title">Einsteinstraße / Team ({praxisEinsaetze.length})</h3>
              <p className="np-muted">Praxis, Koordination, Besprechung & Teamtag:</p>
              <div className="np-pill-wrap">
                {praxisEinsaetze.map((e) => {
                  const p = plan.personen.find((x) => x.id === e.person_id);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      className={`np-person-pill${e.status === "ungeklaert" ? " is-unclear" : ""}`}
                      onClick={() => setAuswahl({ typ: "einsatz", id: e.id })}
                    >
                      <strong>{p?.name ?? e.person_id}</strong>
                      <span>
                        {e.taetigkeit !== "sonstiges" ? `${TAETIGKEIT_TEXT[e.taetigkeit]} · ` : ""}
                        {e.ende ? `${e.start}-${e.ende}` : `ab ${e.start}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section className="np-card np-reserve__box">
            <h3 className="np-card__title">Nicht verfügbar ({abwesendIds.size})</h3>
            <p className="np-muted">Abwesenheit im Plan hinterlegt (neutral ohne vertraulichen Grund):</p>
            {abwesendIds.size ? (
              <div className="np-pill-wrap">
                {[...abwesendIds].map((pid) => {
                  const p = plan.personen.find((x) => x.id === pid);
                  return (
                    <span key={pid} className="np-absent-pill">
                      {p?.name ?? pid}
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="np-muted">Keine Abwesenheiten eingetragen.</p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}

function ReserveGruppe({
  titel,
  liste,
  datum,
  darfPlanen,
  setAuswahl,
}: {
  titel: string;
  liste: { person: Person; v: { ende: string | null; art: string } }[];
  datum: string;
  darfPlanen: boolean;
  setAuswahl: (a: Auswahl) => void;
}) {
  if (!liste.length) return null;
  return (
    <div className="np-reserve__group">
      <h4 className="np-reserve__sub">{titel}</h4>
      <div className="np-pill-wrap">
        {liste.map(({ person, v }) => (
          <button
            key={person.id}
            type="button"
            disabled={!darfPlanen}
            className={`np-person-pill np-person-pill--free${v.art === "ungeklaert" ? " is-unclear" : ""}`}
            onClick={() =>
              setAuswahl({
                typ: "neuerEinsatz",
                vorgabe: {
                  person_id: person.id,
                  datum,
                  ende: v.ende,
                  ende_art: v.ende ? "fest" : "offen_bis_op_ende",
                },
              })
            }
            title={darfPlanen ? `${person.name} am ${datumKurz(datum)} einplanen` : person.name}
          >
            <strong>{person.name}</strong>
            {v.ende ? <span>bis {v.ende}</span> : v.art === "ungeklaert" ? <span>ungeklärt</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

function RollenZelle({
  plan,
  pruefung,
  bedarf,
  abdeckung,
  einsaetze,
  istAbgesagt,
  markiert,
  darfPlanen,
  leerLabel,
  setAuswahl,
}: {
  plan: Planungsdaten;
  pruefung: Tagespruefung;
  bedarf: Bedarf | null;
  abdeckung: Abdeckung | undefined;
  einsaetze: Einsatz[];
  istAbgesagt: boolean;
  markiert: Set<string>;
  darfPlanen: boolean;
  leerLabel: string;
  setAuswahl: (a: Auswahl) => void;
}) {
  const luecken = abdeckung?.segmente.filter((s) => s.status === "luecke") ?? [];
  return (
    <div className="np-cell-stack">
      {einsaetze.map((e) => {
        const p = plan.personen.find((x) => x.id === e.person_id);
        const bef = pruefung.einsatz.get(e.id) ?? [];
        const warn = bef.some((b) => b.schwere === "sperre" || b.schwere === "hinweis") || e.status === "pruefen";
        const neu = markiert.has(e.id);
        return (
          <button
            key={e.id}
            type="button"
            className={`np-assign-chip${warn ? " is-warn" : ""}${neu ? " is-neu" : ""}`}
            onClick={() => setAuswahl({ typ: "einsatz", id: e.id })}
          >
            <span className="np-assign-chip__top">
              {p?.typ === "arzt" ? <IconArzt /> : p?.typ === "studierend" ? <IconStudent /> : <IconPflege />}
              <strong>{p?.name ?? "?"}</strong>
              {p?.typ === "studierend" ? <span className="np-mini-tag">Stud.</span> : null}
              {e.einarbeitung ? <span className="np-mini-tag">Einarb.</span> : null}
              {e.taetigkeit === "awr" ? <span className="np-mini-tag">AWR</span> : null}
              {warn ? <span className="np-mini-tag np-mini-tag--warn">!</span> : null}
            </span>
            <span className="np-assign-chip__time np-time">
              {e.ende ? (
                `${e.start} bis ${e.ende}`
              ) : (
                <>
                  ab {e.start} · <IconOffenesEnde /> OP-Ende
                </>
              )}
            </span>
          </button>
        );
      })}

      {!istAbgesagt && bedarf && (abdeckung?.offenePlaetze ?? 0) > 0 ? (
        <button
          type="button"
          className="np-assign-gap"
          onClick={() => setAuswahl({ typ: "bedarf", id: bedarf.id })}
        >
          <IconLuecke />
          <span>{darfPlanen ? leerLabel : "Unbesetzt"}</span>
        </button>
      ) : null}

      {!istAbgesagt && bedarf && (abdeckung?.offenePlaetze ?? 0) === 0
        ? luecken.map((lu, i) => (
            <button
              key={i}
              type="button"
              className="np-assign-gap"
              onClick={() => setAuswahl({ typ: "bedarf", id: bedarf.id })}
            >
              <IconLuecke />
              <span>
                Lücke {uhrAusMinuten(lu.von)}-{uhrAusMinuten(lu.bis)}
              </span>
            </button>
          ))
        : null}
    </div>
  );
}

// ============================================================================
// 2. WOCHEN-MATRIX (Säle × Wochentage Mo bis Fr): Das gesamte OP-Tableau
// ============================================================================
function WochenMatrixSaele({
  plan,
  pruefung,
  tage,
  aktDatum,
  standort,
  suchText,
  markiert,
  darfPlanen,
  onTagWaehlen,
  setAuswahl,
}: {
  plan: Planungsdaten;
  pruefung: Tagespruefung;
  tage: string[];
  aktDatum: string;
  standort: string;
  suchText: string;
  markiert: Set<string>;
  darfPlanen: boolean;
  onTagWaehlen: (t: string) => void;
  setAuswahl: (a: Auswahl) => void;
}) {
  const von = tage[0];
  const bis = tage[tage.length - 1];
  const saele = sortiereSaele(
    plan.saele.filter((sa) => {
    if (standort !== "alle" && sa.standort_id !== standort) return false;
    if (sa.id === "sa-einstein" && standort === "alle") return false;
    const aktivInWoche =
      plan.programme.some((p) => p.saal_id === sa.id && p.datum >= von && p.datum <= bis) ||
      plan.einsaetze.some((e) => e.saal_id === sa.id && e.datum >= von && e.datum <= bis);
    if (!aktivInWoche) return false;
    if (!suchText) return true;
    const st = plan.standorte.find((x) => x.id === sa.standort_id);
    if (`${st?.name} ${sa.name}`.toLowerCase().includes(suchText)) return true;
    return (
      plan.programme.some((p) => p.saal_id === sa.id && p.datum >= von && p.datum <= bis && p.meldung.toLowerCase().includes(suchText)) ||
          plan.einsaetze.some(
            (e) =>
              e.saal_id === sa.id &&
              e.datum >= von &&
              e.datum <= bis &&
              (plan.personen.find((p) => p.id === e.person_id)?.name.toLowerCase().includes(suchText) ?? false),
          )
        );
      }),
    );

  return (
    <section className="np-card" aria-label="Wochen-Matrix der OP-Säle">
      <div className="np-card__head">
        <h2 className="np-card__title">Wochen-Matrix der OP-Säle ({datumKurz(von)} bis {datumKurz(bis)})</h2>
        <div className="np-legende">
          <span><i className="np-dot np-dot--ok" /> Voll besetzt</span>
          <span><i className="np-dot np-dot--info" /> Bis OP-Ende</span>
          <span><i className="np-dot np-dot--gap" /> Platz offen</span>
          <span><i className="np-dot np-dot--cancel" /> Abgesagt</span>
        </div>
      </div>

      <div className="np-table-wrap">
        <table className="np-wmatrix">
          <thead>
            <tr>
              <th>Saal / Standort</th>
              {tage.map((t) => (
                <th key={t} className={t === aktDatum ? "is-today" : ""}>
                  <button type="button" className="np-wmatrix__daybtn" onClick={() => onTagWaehlen(t)} title="Im Tages-Tableau öffnen">
                    {datumKurz(t)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {saele.map((sa) => {
              const st = plan.standorte.find((x) => x.id === sa.standort_id);
              return (
                <tr key={sa.id}>
                  <th scope="row" className="np-wmatrix__saal">
                    <strong>{sa.name}</strong>
                    <span>{st?.name}</span>
                  </th>
                  {tage.map((t) => (
                    <WochenZelle
                      key={t}
                      plan={plan}
                      pruefung={pruefung}
                      saal={sa}
                      datum={t}
                      suchText={suchText}
                      markiert={markiert}
                      darfPlanen={darfPlanen}
                      setAuswahl={setAuswahl}
                    />
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function WochenZelle({
  plan,
  pruefung,
  saal,
  datum,
  suchText,
  markiert,
  darfPlanen,
  setAuswahl,
}: {
  plan: Planungsdaten;
  pruefung: Tagespruefung;
  saal: Saal;
  datum: string;
  suchText: string;
  markiert: Set<string>;
  darfPlanen: boolean;
  setAuswahl: (a: Auswahl) => void;
}) {
  const prog = plan.programme.find((p) => p.datum === datum && p.saal_id === saal.id) ?? null;
  const rb = plan.bedarfe.filter((b) => b.datum === datum && b.saal_id === saal.id);
  const re = plan.einsaetze.filter((e) => e.datum === datum && e.saal_id === saal.id);

  if (!prog && !rb.length && !re.length) {
    return (
      <td className="np-wcell np-wcell--empty">
        {darfPlanen ? (
          <button
            type="button"
            className="np-wcell__add"
            onClick={() => setAuswahl({ typ: "neuesProgramm", vorgabe: { datum, standort_id: saal.standort_id, saal_id: saal.id } })}
            aria-label={`OP-Programm für ${saal.name} am ${datumKurz(datum)} anlegen`}
          >
            +
          </button>
        ) : (
          <span className="np-muted">-</span>
        )}
      </td>
    );
  }

  const istAbgesagt = prog?.status === "abgesagt";
  const offen = rb.reduce((n, b) => n + (pruefung.bedarf.get(b.id)?.unbesetzt ?? 0), 0);
  const offenesEnde = re.some((e) => e.ende === null);
  const zustand = istAbgesagt ? "cancel" : offen > 0 ? "gap" : offenesEnde ? "info" : "ok";

  const arztBd = rb.find((b) => b.rolle === "arzt") ?? null;
  const pflegeBd = rb.find((b) => b.rolle === "pflege") ?? null;
  const aerzte = re.filter((e) => (arztBd && e.bedarf_id === arztBd.id) || (!e.bedarf_id && plan.personen.find((p) => p.id === e.person_id)?.typ === "arzt"));
  const pflege = re.filter((e) => !aerzte.includes(e));
  const arztOffen = !istAbgesagt && arztBd ? (pruefung.bedarf.get(arztBd.id)?.unbesetzt ?? 0) > 0 : false;
  const pflegeOffen = !istAbgesagt && pflegeBd ? (pruefung.bedarf.get(pflegeBd.id)?.unbesetzt ?? 0) > 0 : false;

  const treffer =
    !!suchText &&
    re.some((e) => (plan.personen.find((p) => p.id === e.person_id)?.name.toLowerCase().includes(suchText) ?? false));

  return (
    <td className={`np-wcell np-wcell--${zustand}${treffer ? " is-match" : ""}`}>
      {prog ? (
        <button type="button" className="np-wcell__prog" onClick={() => setAuswahl({ typ: "programm", id: prog.id })}>
          <span className="np-time">{istAbgesagt ? "Abgesagt" : prog.op_start ? `${prog.op_start}-${prog.op_ende ?? "offen"}` : "OP offen"}</span>
          {prog.meldung && !prog.meldung.includes("OP-Ende im Blatt offen") ? (
            <span className="np-wcell__partner">{prog.meldung.slice(0, 26)}</span>
          ) : null}
        </button>
      ) : null}

      {!istAbgesagt || aerzte.length > 0 || pflege.length > 0 ? (
        <div className="np-wcell__roles">
          <div className="np-wcell__line">
            <span className="np-wcell__rk">A</span>
            {aerzte.map((e) => {
              const p = plan.personen.find((x) => x.id === e.person_id);
              return (
                <button
                  key={e.id}
                  type="button"
                  className={`np-wtag${markiert.has(e.id) ? " is-neu" : ""}`}
                  onClick={() => setAuswahl({ typ: "einsatz", id: e.id })}
                  title={`${p?.name}: ${zeitKompakt(e)}`}
                >
                  {p?.name}
                </button>
              );
            })}
            {arztOffen && arztBd ? (
              <button type="button" className="np-wtag np-wtag--gap" onClick={() => setAuswahl({ typ: "bedarf", id: arztBd.id })}>
                OFFEN
              </button>
            ) : null}
          </div>

          <div className="np-wcell__line">
            <span className="np-wcell__rk">P</span>
            {pflege.map((e) => {
              const p = plan.personen.find((x) => x.id === e.person_id);
              return (
                <button
                  key={e.id}
                  type="button"
                  className={`np-wtag${p?.typ === "studierend" ? " is-stud" : ""}${e.einarbeitung ? " is-einarb" : ""}${markiert.has(e.id) ? " is-neu" : ""}`}
                  onClick={() => setAuswahl({ typ: "einsatz", id: e.id })}
                  title={`${p?.name}: ${zeitKompakt(e)}${e.einarbeitung ? " (Einarbeitung)" : ""}`}
                >
                  {p?.name}
                  {e.einarbeitung ? "*" : ""}
                </button>
              );
            })}
            {pflegeOffen && pflegeBd ? (
              <button type="button" className="np-wtag np-wtag--gap" onClick={() => setAuswahl({ typ: "bedarf", id: pflegeBd.id })}>
                OFFEN
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </td>
  );
}

// ============================================================================
// 3. PERSONAL-WOCHE (Personen × Wochentage Mo bis Fr)
// ============================================================================
function PersonalWoche({
  plan,
  pruefung,
  tage,
  suchText,
  berufFilter,
  setBerufFilter,
  darfPlanen,
  setAuswahl,
}: {
  plan: Planungsdaten;
  pruefung: Tagespruefung;
  tage: string[];
  suchText: string;
  berufFilter: "" | PersonTyp;
  setBerufFilter: (b: "" | PersonTyp) => void;
  darfPlanen: boolean;
  setAuswahl: (a: Auswahl) => void;
}) {
  const personen = plan.personen.filter((p) => {
    if (!p.aktiv) return false;
    if (berufFilter && p.typ !== berufFilter) return false;
    if (suchText && !`${p.name} ${p.bezeichnung}`.toLowerCase().includes(suchText)) return false;
    return true;
  });

  return (
    <section className="np-card" aria-label="Personal-Wochenübersicht">
      <div className="np-card__head">
        <h2 className="np-card__title">Personal-Woche ({personen.length} Personen)</h2>
        <div className="np-card__actions">
          {(
            [
              ["", "Alle Gruppen"],
              ["arzt", "Ärztlicher Dienst"],
              ["pflege", "Pflege"],
              ["studierend", "Studierende"],
            ] as const
          ).map(([id, txt]) => (
            <Knopf key={id} art={berufFilter === id ? "haupt" : "zweit"} onClick={() => setBerufFilter(id)}>
              {txt}
            </Knopf>
          ))}
        </div>
      </div>

      <div className="np-table-wrap">
        <table className="np-wmatrix">
          <thead>
            <tr>
              <th>Kürzel & Gruppe</th>
              {tage.map((t) => (
                <th key={t}>{datumKurz(t)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {personen.map((p) => (
              <tr key={p.id}>
                <th scope="row" className="np-wmatrix__saal">
                  <strong>{p.name}</strong>
                  <span>{TYP_TEXT[p.typ]}</span>
                </th>
                {tage.map((t) => {
                  const es = plan.einsaetze.filter((e) => e.person_id === p.id && e.datum === t);
                  const abw = plan.abwesenheiten.some((a) => a.person_id === p.id && a.von <= t && a.bis >= t && a.status !== "abgelehnt");
                  const vf = plan.verfuegbarkeiten.find((v) => v.person_id === p.id && v.datum === t);
                  if (es.length > 0) {
                    const hatKonflikt = es.some((e) => (pruefung.einsatz.get(e.id) ?? []).some((b) => b.schwere !== "ungeklaert"));
                    return (
                      <td key={t} className={`np-wcell ${hatKonflikt ? "np-wcell--gap" : "np-wcell--ok"}`}>
                        <div className="np-cell-stack">
                          {es.map((e) => {
                            const sa = plan.saele.find((s) => s.id === e.saal_id)?.name ?? TAETIGKEIT_TEXT[e.taetigkeit];
                            return (
                              <button key={e.id} type="button" className="np-wtag" onClick={() => setAuswahl({ typ: "einsatz", id: e.id })}>
                                <strong>{sa}</strong> · {e.ende ? `${e.start}-${e.ende}` : `ab ${e.start}`}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    );
                  }
                  if (abw) {
                    return (
                      <td key={t} className="np-wcell np-wcell--cancel">
                        <span className="np-absent-pill">Nicht verfügbar</span>
                      </td>
                    );
                  }
                  if (vf && vf.art === "verfuegbar") {
                    return (
                      <td key={t} className="np-wcell np-wcell--free">
                        {darfPlanen ? (
                          <button
                            type="button"
                            className="np-person-pill np-person-pill--free"
                            onClick={() => setAuswahl({ typ: "neuerEinsatz", vorgabe: { person_id: p.id, datum: t, ende: vf.ende, ende_art: vf.ende ? "fest" : "offen_bis_op_ende" } })}
                          >
                            <IconHaken /> Frei{vf.ende ? ` bis ${vf.ende}` : ""}
                          </button>
                        ) : (
                          <span>Frei</span>
                        )}
                      </td>
                    );
                  }
                  return (
                    <td key={t} className="np-wcell np-wcell--empty">
                      {darfPlanen ? (
                        <button
                          type="button"
                          className="np-wcell__add"
                          onClick={() => setAuswahl({ typ: "neuerEinsatz", vorgabe: { person_id: p.id, datum: t } })}
                          aria-label={`${p.name} am ${datumKurz(t)} einplanen`}
                        >
                          +
                        </button>
                      ) : (
                        <span className="np-muted">-</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
