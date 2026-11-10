// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanActions } from "@/lib/action-types";
import type { Dashboard } from "@/lib/server/me";
import { EmployeeAdmin } from "../employee-admin";
import { LoginForm } from "../login-form";
import { AvailabilityForm } from "../me/availability-form";
import { DashboardView } from "../me/dashboard-view";
import { RequestForms } from "../me/request-forms";
import { SwapPanel } from "../me/swap-panel";
import { NotificationBell } from "../notification-bell";
import { Inbox } from "../plan/inbox";
import { PlanBoard } from "../plan/plan-board";
import { cellView, entry, makePlan, request } from "./fixtures";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), usePathname: () => "/me" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

beforeEach(() => refresh.mockClear());
const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data });
const fail = (error: string) => Promise.resolve({ ok: false as const, error });

describe("Antrags-Inbox", () => {
  it("listet offene Urlaubs-, FZA-, Wunschdienst- und Tausch-Anträge", () => {
    render(
      <Inbox
        onDecide={vi.fn()}
        requests={[
          request({ id: "1", type: "URLAUB", note: "Familie" }),
          request({ id: "2", type: "FZA", kuerzel: "MoKol", dateTo: "2026-11-16" }),
          request({ id: "3", type: "WUNSCH", kuerzel: "ElRot", dateTo: "2026-11-16", locationCode: "OCM" }),
          request({ id: "4", type: "TAUSCH", kuerzel: "JaGei", dateTo: "2026-11-16", locationCode: "LMC", swapWithKuerzel: "NiHay" }),
        ]}
      />,
    );
    const items = within(screen.getByRole("region", { name: "Antrags-Inbox" })).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent("Urlaub16.11.2026 – 20.11.2026„Familie“");
    expect(items[1]).toHaveTextContent("FZA16.11.2026");
    expect(items[2]).toHaveTextContent("Wunschdienst16.11.2026 · OCM");
    expect(items[3]).toHaveTextContent("Schichttausch16.11.2026 · LMC → NiHay");
  });

  it("genehmigt oder lehnt mit genau einem Klick ab", async () => {
    const onDecide = vi.fn();
    render(<Inbox onDecide={onDecide} requests={[request()]} />);
    await userEvent.click(screen.getByRole("button", { name: "Antrag von RaNus genehmigen" }));
    expect(onDecide).toHaveBeenLastCalledWith("r1", true);
    await userEvent.click(screen.getByRole("button", { name: "Antrag von RaNus ablehnen" }));
    expect(onDecide).toHaveBeenLastCalledWith("r1", false);
  });

  it("zeigt einen Leerzustand und sperrt Buttons während laufender Aktionen", () => {
    const { rerender } = render(<Inbox onDecide={vi.fn()} requests={[]} />);
    expect(screen.getByText("Keine offenen Anträge.")).toBeInTheDocument();
    rerender(<Inbox onDecide={vi.fn()} requests={[request()]} disabled />);
    expect(screen.getByRole("button", { name: /genehmigen/ })).toBeDisabled();
  });
});

describe("Planungs-Board", () => {
  const plan = makePlan({ "2026-11-09|ocm|ARZT": cellView("JaGei", [entry({ kuerzel: "JaGei" })]) });
  const published = { ...plan, published: true };
  function setup(overrides: Partial<PlanActions> = {}) {
    const actions: PlanActions = {
      saveCells: vi.fn(() => ok(makePlan({ "2026-11-09|ocm|ARZT": cellView("RaNus", [entry({ kuerzel: "RaNus" })]) }))),
      publishWeek: vi.fn(() => ok({ plan: published, notified: 3 })),
      decideRequest: vi.fn(() => ok({ plan, requests: [] })),
      saveTemplate: vi.fn(() => ok([{ id: "t2", name: "Neu", cellCount: 1 }])),
      deleteTemplate: vi.fn(() => ok([])),
      rolloutTemplate: vi.fn(() => ok({ plan, written: 5 })),
      ...overrides,
    };
    render(<PlanBoard initialPlan={plan} initialRequests={[request()]} initialTemplates={[{ id: "t1", name: "Standardwoche", cellCount: 4 }]} actions={actions} />);
    return actions;
  }

  it("zeigt Woche, Status, Wochen-Navigation und Stundenkonten", () => {
    setup();
    expect(screen.getByText("KW 46 · 09.11.2026 – 10.11.2026")).toBeInTheDocument();
    expect(screen.getByText("Entwurf")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vorherige Woche" })).toHaveAttribute("href", "/plan?week=2026-11-02");
    expect(screen.getByRole("link", { name: "Nächste Woche" })).toHaveAttribute("href", "/plan?week=2026-11-16");
    const accounts = screen.getByRole("region", { name: "Stundenkonten" });
    expect(within(accounts).getByText("7:30 / 40:00")).toBeInTheDocument();
    expect(within(accounts).getByText("-32:30")).toBeInTheDocument();
    expect(within(accounts).getByText("5:00")).toBeInTheDocument();
  });

  it("schaltet zwischen Einzelstandorten und Sammelspalten um", async () => {
    setup();
    const headers = () => within(screen.getByRole("grid")).getAllByRole("columnheader");
    expect(headers()).toHaveLength(5);
    await userEvent.click(screen.getByRole("button", { name: "Sammelspalten" }));
    expect(headers().map((h) => h.textContent)).toEqual(["OCM", "Buchberger / Desmyttére / Engelschalk", "Abwesend"]);
    await userEvent.click(screen.getByRole("button", { name: "Einzelstandorte" }));
    expect(headers()).toHaveLength(5);
  });

  it("speichert Zellen über die Server-Action und zeigt den neuen Plan", async () => {
    const actions = setup();
    screen.getByRole("grid").focus();
    await userEvent.keyboard("RaNus{Enter}");
    expect(actions.saveCells).toHaveBeenCalledWith("2026-11-09", [{ date: "2026-11-09", locationKey: "ocm", row: "ARZT", text: "RaNus" }]);
    await waitFor(() => expect(screen.getByRole("gridcell", { name: "Mo 09.11. OCM Ärzte" })).toHaveTextContent("RaNus"));
  });

  it("zeigt Fehler der Server-Action an", async () => {
    setup({ saveCells: vi.fn(() => fail("Keine Berechtigung: plan:write")) });
    screen.getByRole("grid").focus();
    await userEvent.keyboard("x{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Keine Berechtigung: plan:write");
  });

  it("veröffentlicht die Woche", async () => {
    const actions = setup();
    await userEvent.click(screen.getByRole("button", { name: "Veröffentlichen" }));
    expect(actions.publishWeek).toHaveBeenCalledWith("2026-11-09");
    expect(await screen.findByRole("status")).toHaveTextContent("Woche veröffentlicht – 3 Mitarbeiter benachrichtigt.");
    expect(screen.getByText("veröffentlicht")).toBeInTheDocument();
  });

  it("speichert Wochenvorlagen und rollt sie mit einem Klick aus", async () => {
    const actions = setup();
    expect(screen.getByRole("button", { name: "Als Vorlage speichern" })).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Vorlagenname" }), "Neu");
    await userEvent.click(screen.getByRole("button", { name: "Als Vorlage speichern" }));
    expect(actions.saveTemplate).toHaveBeenCalledWith("Neu", "2026-11-09");
    expect(await screen.findByRole("status")).toHaveTextContent("Vorlage gespeichert.");
    expect(screen.getByRole("combobox", { name: "Vorlage" })).toHaveValue("t2");

    const weeks = screen.getByRole("spinbutton", { name: "Anzahl Wochen" });
    await userEvent.clear(weeks);
    await userEvent.type(weeks, "6");
    await userEvent.click(screen.getByRole("button", { name: "Ausrollen ab dieser Woche" }));
    expect(actions.rolloutTemplate).toHaveBeenCalledWith("t2", "2026-11-09", 6);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Vorlage auf 6 Woche(n) ab 09.11.2026 übertragen."));
  });

  it("entscheidet Anträge aus der Inbox und aktualisiert Liste und Plan", async () => {
    const actions = setup();
    await userEvent.click(screen.getByRole("button", { name: "Antrag von RaNus genehmigen" }));
    expect(actions.decideRequest).toHaveBeenCalledWith("r1", true, "2026-11-09");
    expect(await screen.findByText("Keine offenen Anträge.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Antrag genehmigt.");
  });

  it("meldet Ablehnungen", async () => {
    const actions = setup();
    await userEvent.click(screen.getByRole("button", { name: "Antrag von RaNus ablehnen" }));
    expect(actions.decideRequest).toHaveBeenCalledWith("r1", false, "2026-11-09");
    expect(await screen.findByRole("status")).toHaveTextContent("Antrag abgelehnt.");
  });
});

describe("Persönliches Dashboard", () => {
  const dashboard: Dashboard = {
    employee: { id: "e", kuerzel: "JaGei", name: "Jan Geisler", qualificationLabel: "Facharzt", weeklyTargetHours: 40, vacationDaysPerYear: 30 },
    account: { targetMinutes: 960, workedMinutes: 780, creditedMinutes: 480, balanceMinutes: 300, vacationTaken: 4, vacationRemaining: 26 },
    shifts: [
      { date: "2026-11-11", locationId: "ocm", locationCode: "OCM", locationName: "OCM", startMinutes: 450, endMinutes: 930, netMinutes: 450, tags: ["HO"], cancelledOn: null },
      { date: "2026-11-13", locationId: "bbm", locationCode: "BBM", locationName: "BBM", startMinutes: 450, endMinutes: 780, netMinutes: 330, tags: [], cancelledOn: "10.11." },
    ],
    absences: [{ date: "2026-11-12", type: "U" }],
    locations: [],
  };

  it("zeigt aktuellen Dienstplan, Echtzeit-Stundenkonto und verbleibende Urlaubstage", () => {
    render(<DashboardView dashboard={dashboard} today="2026-11-11" />);
    expect(screen.getByTestId("balance")).toHaveTextContent("+5:00 Std.");
    expect(screen.getByText("Ist 21:00 / Soll 16:00")).toBeInTheDocument();
    expect(screen.getByTestId("vacation")).toHaveTextContent("26 Tage");
    expect(screen.getByText("4 von 30 verplant")).toBeInTheDocument();
    const items = screen.getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual(["HeuteOCM07:30–15:30Home Office7:30 Std.", "Do 12.11.Urlaub", "Fr 13.11.BBM07:30–13:00"]);
  });

  it("zeigt negative Salden und den Leerzustand", () => {
    render(<DashboardView dashboard={{ ...dashboard, shifts: [], absences: [], account: { ...dashboard.account, balanceMinutes: -90 } }} today="2026-11-11" />);
    expect(screen.getByTestId("balance")).toHaveTextContent("-1:30 Std.");
    expect(screen.getByText("Noch keine veröffentlichten Dienste.")).toBeInTheDocument();
  });
});

describe("Selbstbestimmungs-Workflows", () => {
  const locations = [{ id: "ocm", code: "OCM", name: "OCM" }];

  it("Urlaubsantrag in 2 Klicks: Antragsart wählen, senden", async () => {
    const actions = { createAbsenceRequest: vi.fn(() => ok(null)), createWishRequest: vi.fn(() => ok(null)) };
    render(<RequestForms today="2026-11-11" locations={locations} actions={actions} />);
    expect(screen.queryByRole("button", { name: "Antrag senden" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Urlaub" }));
    await userEvent.click(screen.getByRole("button", { name: "Antrag senden" }));
    expect(actions.createAbsenceRequest).toHaveBeenCalledWith({ type: "URLAUB", dateFrom: "2026-11-12", dateTo: "2026-11-12", note: "" });
    expect(await screen.findByRole("status")).toHaveTextContent("Antrag gesendet");
    expect(refresh).toHaveBeenCalled();
  });

  it("FZA-Antrag mit Zeitraum und Bemerkung", async () => {
    const actions = { createAbsenceRequest: vi.fn(() => ok(null)), createWishRequest: vi.fn(() => ok(null)) };
    render(<RequestForms today="2026-11-11" locations={locations} actions={actions} />);
    await userEvent.click(screen.getByRole("button", { name: "Freizeitausgleich" }));
    const from = screen.getByLabelText("Von");
    await userEvent.clear(from);
    await userEvent.type(from, "2026-11-20");
    expect(screen.getByLabelText("Bis")).toHaveValue("2026-11-20");
    const to = screen.getByLabelText("Bis");
    await userEvent.clear(to);
    await userEvent.type(to, "2026-11-23");
    await userEvent.type(screen.getByRole("textbox", { name: "Bemerkung" }), "Überstunden abbauen");
    await userEvent.click(screen.getByRole("button", { name: "Antrag senden" }));
    expect(actions.createAbsenceRequest).toHaveBeenCalledWith({ type: "FZA", dateFrom: "2026-11-20", dateTo: "2026-11-23", note: "Überstunden abbauen" });
  });

  it("Wunschschicht mit Standort; Fehler werden angezeigt", async () => {
    const actions = { createAbsenceRequest: vi.fn(() => ok(null)), createWishRequest: vi.fn(() => fail("Unbekannter Standort")) };
    render(<RequestForms today="2026-11-11" locations={locations} actions={actions} />);
    await userEvent.click(screen.getByRole("button", { name: "Wunschdienst" }));
    await userEvent.click(screen.getByRole("button", { name: "Antrag senden" }));
    expect(actions.createWishRequest).toHaveBeenLastCalledWith({ date: "2026-11-12", locationId: null, note: "" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Unbekannter Standort");
    await userEvent.selectOptions(screen.getByLabelText("Standort"), "ocm");
    await userEvent.click(screen.getByRole("button", { name: "Antrag senden" }));
    expect(actions.createWishRequest).toHaveBeenLastCalledWith({ date: "2026-11-12", locationId: "ocm", note: "" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("Allgemeine Verfügbarkeit: ein Tipp je Wochentag, Rücknahme bei Fehler", async () => {
    const initial = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, available: weekday <= 5, note: "" }));
    const setAvailability = vi.fn().mockReturnValueOnce(ok(null)).mockReturnValueOnce(fail("Ungültiger Wochentag"));
    render(<AvailabilityForm initial={initial} setAvailability={setAvailability} />);
    await userEvent.click(screen.getByRole("button", { name: "Mi: verfügbar" }));
    expect(setAvailability).toHaveBeenCalledWith({ weekday: 3, available: false });
    expect(await screen.findByRole("button", { name: "Mi: nicht verfügbar" })).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(screen.getByRole("button", { name: "Sa: nicht verfügbar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ungültiger Wochentag");
    expect(screen.getByRole("button", { name: "Sa: nicht verfügbar" })).toBeInTheDocument();
  });
});

describe("Digitaler Schichttausch", () => {
  const shifts = [
    { date: "2026-11-12", locationId: "ocm", locationCode: "OCM", locationName: "OCM", startMinutes: 450, endMinutes: 930, netMinutes: 450, tags: [], cancelledOn: null },
    { date: "2026-11-13", locationId: "lmc", locationCode: "LMC", locationName: "LMC", startMinutes: 450, endMinutes: 780, netMinutes: 330, tags: [], cancelledOn: null },
  ];

  it("eigene Schicht wählen, qualifizierten Kollegen antippen, Anfrage senden", async () => {
    const actions = {
      listSwapCandidates: vi.fn(() => ok([{ id: "n", kuerzel: "NiHay", name: "Nico Hayek" }])),
      createSwapRequest: vi.fn(() => ok(null)),
      respondToSwap: vi.fn(() => ok(null)),
    };
    render(<SwapPanel shifts={shifts} incoming={[]} actions={actions} />);
    await userEvent.click(screen.getByRole("button", { name: /Do 12\.11\./ }));
    expect(actions.listSwapCandidates).toHaveBeenCalledWith("2026-11-12", "ocm");
    await userEvent.click(await screen.findByRole("button", { name: "Tausch mit NiHay anfragen" }));
    expect(actions.createSwapRequest).toHaveBeenCalledWith({ date: "2026-11-12", locationId: "ocm", swapWithId: "n" });
    expect(await screen.findByRole("status")).toHaveTextContent("Tauschanfrage an NiHay gesendet.");
    expect(refresh).toHaveBeenCalled();
  });

  it("meldet fehlende Kandidaten und Fehler", async () => {
    const actions = {
      listSwapCandidates: vi.fn().mockReturnValueOnce(ok([])).mockReturnValueOnce(fail("Nicht angemeldet")).mockReturnValue(ok([{ id: "n", kuerzel: "NiHay", name: "Nico Hayek" }])),
      createSwapRequest: vi.fn(() => fail("Der Kollege ist für diese Schicht nicht qualifiziert oder nicht verfügbar")),
      respondToSwap: vi.fn(() => ok(null)),
    };
    render(<SwapPanel shifts={shifts} incoming={[]} actions={actions} />);
    await userEvent.click(screen.getByRole("button", { name: /Do 12\.11\./ }));
    expect(await screen.findByText("Kein qualifizierter Kollege ist an diesem Tag frei.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Fr 13\.11\./ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nicht angemeldet");
    await userEvent.click(screen.getByRole("button", { name: /Do 12\.11\./ }));
    await userEvent.click(await screen.findByRole("button", { name: "Tausch mit NiHay anfragen" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("nicht qualifiziert");
  });

  it("angefragter Kollege kann übernehmen oder ablehnen", async () => {
    const actions = { listSwapCandidates: vi.fn(), createSwapRequest: vi.fn(), respondToSwap: vi.fn().mockReturnValueOnce(ok(null)).mockReturnValueOnce(ok(null)).mockReturnValue(fail("Tauschanfrage nicht gefunden")) };
    render(<SwapPanel shifts={[]} incoming={[request({ id: "s1", type: "TAUSCH", kuerzel: "JaGei", dateFrom: "2026-11-12", dateTo: "2026-11-12", locationCode: "OCM" })]} actions={actions} />);
    expect(screen.getByText("Keine anstehenden Schichten.")).toBeInTheDocument();
    expect(screen.getByText(/möchte die Schicht am Do 12\.11\. in OCM an dich abgeben/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Übernehmen" }));
    expect(actions.respondToSwap).toHaveBeenLastCalledWith("s1", true);
    expect(await screen.findByRole("status")).toHaveTextContent("Zugesagt – der Planer gibt den Tausch noch frei.");
    await userEvent.click(screen.getByRole("button", { name: "Ablehnen" }));
    expect(actions.respondToSwap).toHaveBeenLastCalledWith("s1", false);
    expect(await screen.findByRole("status")).toHaveTextContent("Anfrage abgelehnt.");
    await userEvent.click(screen.getByRole("button", { name: "Ablehnen" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tauschanfrage nicht gefunden");
  });
});

describe("Echtzeit-Benachrichtigungen", () => {
  const item = (id: string, read = false) => ({ id, type: "SCHICHT_GEAENDERT", title: `Dienständerung ${id}`, body: "Dein Dienst am 12.11.2026 wurde geändert.", read, createdAt: "2026-11-11T08:00:00.000Z" });

  it("pollt den Endpunkt, zeigt ungelesene Meldungen, löst System-Benachrichtigungen aus und markiert als gelesen", async () => {
    let feed = { items: [item("a")], unread: 1 };
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") feed = { items: feed.items.map((i) => ({ ...i, read: true })), unread: 0 };
      return { ok: true, json: async () => feed } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);
    const shown: string[] = [];
    class FakeNotification {
      static permission = "default";
      static requestPermission = vi.fn(async () => (FakeNotification.permission = "granted"));
      constructor(title: string) {
        shown.push(title);
      }
    }
    vi.stubGlobal("Notification", FakeNotification);

    render(<NotificationBell intervalMs={40} />);
    const bell = await screen.findByRole("button", { name: "Benachrichtigungen (1 ungelesen)" });
    await userEvent.click(bell);
    expect(screen.getByText("Dienständerung a")).toBeInTheDocument();
    expect(shown).toEqual([]); // Bestand beim ersten Laden löst keinen Alert aus

    await userEvent.click(screen.getByRole("button", { name: "Push-Hinweise auf diesem Gerät aktivieren" }));
    expect(FakeNotification.requestPermission).toHaveBeenCalled();

    feed = { items: [item("b"), item("a")], unread: 2 };
    expect(await screen.findByRole("button", { name: "Benachrichtigungen (2 ungelesen)" })).toBeInTheDocument();
    await waitFor(() => expect(shown).toEqual(["Dienständerung b"]));

    await userEvent.click(screen.getByRole("button", { name: "Alle gelesen" }));
    expect(fetchMock).toHaveBeenCalledWith("/api/notifications", { method: "POST" });
    expect(await screen.findByRole("button", { name: "Benachrichtigungen (0 ungelesen)" })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("zeigt die Liste inline (mobile Meldungs-Seite) und verkraftet Fehlerantworten", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => ({}) }) as Response));
    render(<NotificationBell inline />);
    expect(await screen.findByText("Keine Benachrichtigungen.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Alle gelesen" })).toBeDisabled();
    vi.unstubAllGlobals();
  });
});

describe("Login & Stammdaten-Formulare", () => {
  it("meldet falsche Zugangsdaten", async () => {
    const action = vi.fn(async (previous: { error: string }, formData: FormData) => ({ error: formData.has("email") ? "E-Mail oder Passwort ist falsch." : previous.error }));
    render(<LoginForm action={action} />);
    await userEvent.type(screen.getByLabelText("E-Mail"), "planer@napram.demo");
    await userEvent.type(screen.getByLabelText("Passwort"), "falsch");
    await userEvent.click(screen.getByRole("button", { name: "Anmelden" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("E-Mail oder Passwort ist falsch.");
    expect(action.mock.calls[0][1].get("email")).toBe("planer@napram.demo");
  });

  const employees = [
    { id: "1", kuerzel: "JaGei", name: "Jan Geisler", qualification: "F" as const, weeklyTargetHours: 40, vacationDaysPerYear: 30, openingBalanceMinutes: 480, accountStart: "2026-01-01", active: true },
    { id: "2", kuerzel: "AltMa", name: "Alt Ma", qualification: "A" as const, weeklyTargetHours: 20, vacationDaysPerYear: 15, openingBalanceMinutes: 0, accountStart: "2026-01-01", active: false },
  ];

  it("zeigt alle Stammdaten-Felder; Planer sehen kein Formular", () => {
    render(<EmployeeAdmin initialEmployees={employees} canEdit={false} today="2026-11-11" saveEmployee={vi.fn()} />);
    const row = screen.getByText("JaGei").closest("tr")!;
    expect(row).toHaveTextContent("JaGeiJan GeislerFacharzt (F)40 Std.30 Tage8:00");
    expect(screen.getByText("inaktiv")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Speichern" })).toBeNull();
  });

  it("Admin legt Mitarbeiter an, bearbeitet sie und sieht Validierungsfehler", async () => {
    const created = { id: "3", kuerzel: "UlBac", name: "Ulla Bachmann", qualification: "S" as const, weeklyTargetHours: 38.5, vacationDaysPerYear: 30, openingBalanceMinutes: 0, accountStart: "2026-11-11", active: true };
    const saveEmployee = vi.fn().mockReturnValueOnce(fail("Das Kürzel muss aus genau 5 Buchstaben bestehen (z. B. JaGei)")).mockReturnValue(ok([...employees, created]));
    render(<EmployeeAdmin initialEmployees={employees} canEdit today="2026-11-11" saveEmployee={saveEmployee} />);
    await userEvent.type(screen.getByLabelText("Kürzel (5 Buchstaben)"), "UlBa");
    await userEvent.type(screen.getByLabelText("Name"), "Ulla Bachmann");
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("genau 5 Buchstaben");

    await userEvent.type(screen.getByLabelText("Kürzel (5 Buchstaben)"), "c");
    await userEvent.selectOptions(screen.getByLabelText("Qualifikation"), "S");
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(screen.getByText("UlBac")).toBeInTheDocument());
    expect(saveEmployee).toHaveBeenLastCalledWith({ kuerzel: "UlBac", name: "Ulla Bachmann", qualification: "S", weeklyTargetHours: 38.5, vacationDaysPerYear: 30, openingBalanceMinutes: 0, accountStart: "2026-11-11", active: true });

    await userEvent.click(screen.getByRole("button", { name: "JaGei bearbeiten" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Jan Geisler");
    const weekly = screen.getByLabelText("Sollstunden/Woche");
    await userEvent.clear(weekly);
    await userEvent.type(weekly, "32");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }));
    expect(saveEmployee).toHaveBeenLastCalledWith({ ...employees[0], weeklyTargetHours: 32, active: false });

    await userEvent.click(screen.getByRole("button", { name: "AltMa bearbeiten" }));
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(screen.getByLabelText("Name")).toHaveValue("");
  });
});
