// @vitest-environment jsdom
import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Matrix } from "../plan/matrix";
import { cellView, entry, makePlan } from "./fixtures";

const selected = () => document.querySelector('[aria-selected="true"]') as HTMLElement;
const cell = (label: string) => screen.getByRole("gridcell", { name: label });

function setup(cells = {}, grouped = false) {
  const onCommit = vi.fn();
  const plan = makePlan(cells);
  const utils = render(<Matrix plan={plan} grouped={grouped} onCommit={onCommit} />);
  const grid = screen.getByRole("grid", { name: "Planungsmatrix" });
  grid.focus();
  return { onCommit, grid, plan, ...utils };
}

describe("2-Zeilen-Standort-Grid", () => {
  it("zeigt je Tag eine Ärzte-Zeile (mit Operateur + OP-Zeitspanne) und eine Pflege-Zeile pro Standort", () => {
    setup({
      "2026-11-09|ocm|META": cellView("Buchberger 08:00-14:00"),
      "2026-11-09|ocm|ARZT": cellView("JaGei", [entry({ kuerzel: "JaGei", time: "07:30–14:00" })]),
      "2026-11-09|ocm|PFLEGE": cellView("RaNus bis 12", [entry({ kuerzel: "RaNus", time: "07:00–12:00" })]),
    });
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["OCM", "BUC", "DES", "ENG", "Abwesend"]);
    expect(screen.getByText("Mo 09.11.")).toBeInTheDocument();
    expect(screen.getByText("Di 10.11.")).toBeInTheDocument();
    expect(screen.getAllByRole("rowheader", { name: "Ärzte" })).toHaveLength(2);
    expect(screen.getAllByRole("rowheader", { name: "Pflege" })).toHaveLength(2);

    expect(cell("Mo 09.11. OCM OP")).toHaveTextContent("Buchberger 08:00-14:00");
    const arzt = cell("Mo 09.11. OCM Ärzte");
    expect(within(arzt).getByText("JaGei")).toBeInTheDocument();
    expect(within(arzt).getByText("07:30–14:00")).toBeInTheDocument();
    expect(cell("Mo 09.11. OCM Pflege")).toHaveTextContent("RaNus07:00–12:00");
    // Abwesenheitsspalte: eine Zelle pro Tag
    expect(screen.getAllByRole("gridcell", { name: /Abwesenheiten$/ })).toHaveLength(2);
  });

  it("zeigt Abwesenheiten, Tags, abgesagte OPs und genehmigte Antrags-Abwesenheiten", () => {
    const plan = makePlan({
      "2026-11-09|ABW|ABW": cellView("JaGei-U", [entry({ kuerzel: "JaGei", absence: "U", time: null })]),
      "2026-11-09|ocm|META": cellView("Buchberger abgemeldet am 8.11.", [], { cancelledOn: "8.11." }),
      "2026-11-09|ocm|PFLEGE": cellView("RaNus Einarb.", [entry({ kuerzel: "RaNus", tags: ["EINARB", "HOSP", "HO", "ABGEMELDET"], cancelled: true })], { cancelledOn: "8.11." }),
      "2026-11-10|ocm|ARZT": cellView("XxYyy", [entry({ kuerzel: "XxYyy", raw: "XxYyy", employeeId: null, time: null })]),
    });
    plan.absences = [{ date: "2026-11-10", employeeId: "id-RaNus", kuerzel: "RaNus", type: "FZA", fromRequest: true }];
    render(<Matrix plan={plan} grouped={false} onCommit={vi.fn()} />);
    expect(cell("Mo 09.11. Abwesend Abwesenheiten")).toHaveTextContent("JaGei-U");
    expect(cell("Di 10.11. Abwesend Abwesenheiten")).toHaveTextContent("RaNus-FZA");
    const pflege = cell("Mo 09.11. OCM Pflege");
    expect(pflege).toHaveTextContent("Einarb.");
    expect(pflege).toHaveTextContent("Hosp.");
    expect(pflege).toHaveTextContent("HO");
    expect(pflege).toHaveTextContent("abgemeldet 8.11.");
    expect(within(pflege).getByTitle("Einarbeitung")).toBeInTheDocument();
  });
});

describe("Non-Blocking Override", () => {
  it("zeigt Regelverstöße als Warn-Icon mit Tooltip direkt in der Zelle", async () => {
    const warnings = ["JaGei: eingeteilt trotz Urlaub (-U)", "JaGei: 10:15 Std. Arbeitszeit – mehr als 10 Std. pro Tag (ArbZG § 3)"];
    setup({
      "2026-11-09|ocm|ARZT": cellView("JaGei", [entry({ kuerzel: "JaGei", warnings })]),
      "2026-11-09|ocm|META": cellView("x 14:00-08:00", [], { warnings: ["Ungültige OP-Zeitspanne"] }),
      "2026-11-09|ocm|PFLEGE": cellView("RaNus", [entry({ kuerzel: "RaNus" })]),
    });
    const arzt = cell("Mo 09.11. OCM Ärzte");
    const icon = within(arzt).getByRole("img", { name: /^Warnung: JaGei: eingeteilt trotz Urlaub/ });
    expect(icon).toHaveAttribute("title", warnings.join("\n"));
    expect(within(cell("Mo 09.11. OCM OP")).getByRole("img", { name: "Warnung: Ungültige OP-Zeitspanne" })).toBeInTheDocument();
    expect(within(cell("Mo 09.11. OCM Pflege")).queryByRole("img")).toBeNull();

    await userEvent.hover(icon);
    expect((await screen.findAllByText(warnings[0])).length).toBeGreaterThan(0);
  });

  it("blockiert die Eingabe regelwidriger Werte nicht – jede Eingabe wird gespeichert", async () => {
    const { onCommit } = setup({
      "2026-11-09|ocm|ARZT": cellView("JaGei", [entry({ kuerzel: "JaGei", warnings: ["JaGei: Doppelbuchung"] })]),
    });
    await userEvent.keyboard("{ArrowRight}JaGei 05:00-22:00{Enter}");
    expect(onCommit).toHaveBeenCalledWith([{ date: "2026-11-09", locationKey: "buc", row: "ARZT", text: "JaGei 05:00-22:00" }]);
  });
});

describe("Excel-Tastatursteuerung", () => {
  it("navigiert per Pfeiltasten, Tab und Enter", async () => {
    setup();
    expect(selected()).toBe(cell("Mo 09.11. OCM Ärzte"));
    await userEvent.keyboard("{ArrowRight}");
    expect(selected()).toBe(cell("Mo 09.11. BUC Ärzte"));
    await userEvent.keyboard("{ArrowDown}");
    expect(selected()).toBe(cell("Mo 09.11. BUC Pflege"));
    await userEvent.keyboard("{ArrowLeft}{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(selected()).toBe(cell("Mo 09.11. OCM OP"));
    await userEvent.keyboard("{Enter}{Enter}{Enter}");
    expect(selected()).toBe(cell("Di 10.11. OCM OP"));
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    expect(selected()).toBe(cell("Mo 09.11. OCM Pflege"));
    await userEvent.keyboard("{End}");
    expect(selected()).toBe(cell("Mo 09.11. Abwesend Abwesenheiten"));
    await userEvent.keyboard("{Home}{Tab}");
    expect(selected()).toBe(cell("Mo 09.11. BUC Pflege"));
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    expect(selected()).toBe(cell("Mo 09.11. OCM Pflege"));
  });

  it("direkte Texteingabe startet die Bearbeitung; Enter speichert und springt nach unten", async () => {
    const { onCommit } = setup();
    await userEvent.keyboard("JaGei-13:00");
    const editor = screen.getByRole("textbox", { name: "Zelle bearbeiten" });
    expect(editor).toHaveValue("JaGei-13:00");
    await userEvent.keyboard("{Enter}");
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith([{ date: "2026-11-09", locationKey: "ocm", row: "ARZT", text: "JaGei-13:00" }]);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(selected()).toBe(cell("Mo 09.11. OCM Pflege"));
  });

  it("Tab speichert und springt nach rechts; Escape verwirft; Klick auf andere Zelle speichert", async () => {
    const { onCommit } = setup();
    await userEvent.keyboard("RaNus{Tab}");
    expect(onCommit).toHaveBeenLastCalledWith([{ date: "2026-11-09", locationKey: "ocm", row: "ARZT", text: "RaNus" }]);
    expect(selected()).toBe(cell("Mo 09.11. BUC Ärzte"));

    await userEvent.keyboard("Verworfen{Escape}");
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("textbox")).toBeNull();

    await userEvent.keyboard("UlBac");
    await userEvent.click(cell("Di 10.11. ENG Pflege"));
    expect(onCommit).toHaveBeenLastCalledWith([{ date: "2026-11-09", locationKey: "buc", row: "ARZT", text: "UlBac" }]);
    expect(selected()).toBe(cell("Di 10.11. ENG Pflege"));
  });

  it("F2 und Doppelklick bearbeiten den bestehenden Text; unveränderte Eingaben speichern nicht; Entf leert", async () => {
    const { onCommit } = setup({ "2026-11-09|ocm|ARZT": cellView("JaGei", [entry({ kuerzel: "JaGei" })]) });
    await userEvent.keyboard("{F2}");
    expect(screen.getByRole("textbox")).toHaveValue("JaGei");
    await userEvent.keyboard("{Enter}");
    expect(onCommit).not.toHaveBeenCalled();

    await userEvent.dblClick(cell("Mo 09.11. OCM Ärzte"));
    await userEvent.keyboard("-13:00{Enter}");
    expect(onCommit).toHaveBeenLastCalledWith([{ date: "2026-11-09", locationKey: "ocm", row: "ARZT", text: "JaGei-13:00" }]);

    await userEvent.keyboard("{ArrowUp}{Delete}");
    expect(onCommit).toHaveBeenLastCalledWith([{ date: "2026-11-09", locationKey: "ocm", row: "ARZT", text: "" }]);
    await userEvent.keyboard("{Control>}a{/Control}");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("Copy, Cut und Paste arbeiten auf der markierten Zelle", () => {
    const { onCommit, grid } = setup({ "2026-11-09|ocm|ARZT": cellView("JaGei-13:00", [entry({ kuerzel: "JaGei" })]) });
    const store: Record<string, string> = {};
    const clipboardData = { setData: (type: string, value: string) => void (store[type] = value), getData: (type: string) => store[type] ?? "" };
    fireEvent.copy(grid, { clipboardData });
    expect(store["text/plain"]).toBe("JaGei-13:00");
    expect(onCommit).not.toHaveBeenCalled();

    fireEvent.keyDown(grid, { key: "ArrowDown" });
    fireEvent.paste(grid, { clipboardData });
    expect(onCommit).toHaveBeenLastCalledWith([{ date: "2026-11-09", locationKey: "ocm", row: "PFLEGE", text: "JaGei-13:00" }]);

    fireEvent.keyDown(grid, { key: "ArrowUp" });
    fireEvent.cut(grid, { clipboardData });
    expect(onCommit).toHaveBeenLastCalledWith([{ date: "2026-11-09", locationKey: "ocm", row: "ARZT", text: "" }]);
  });

  it("Drag-and-Drop verschiebt eine Schicht in eine andere Zelle (Strg = kopieren)", () => {
    const { onCommit } = setup({
      "2026-11-09|ocm|ARZT": cellView("JaGei-13:00, RaNus", [entry({ kuerzel: "JaGei" }), entry({ kuerzel: "RaNus" })]),
      "2026-11-10|buc|ARZT": cellView("UlBac", [entry({ kuerzel: "UlBac" })]),
    });
    const store: Record<string, string> = {};
    const dataTransfer = { setData: (type: string, value: string) => void (store[type] = value), getData: (type: string) => store[type] ?? "", effectAllowed: "" };
    const chip = within(cell("Mo 09.11. OCM Ärzte")).getAllByTestId("entry-chip")[0];
    expect(chip).toHaveAttribute("draggable", "true");
    fireEvent.dragStart(chip, { dataTransfer });

    const target = cell("Di 10.11. BUC Ärzte");
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(onCommit).toHaveBeenLastCalledWith([
      { date: "2026-11-09", locationKey: "ocm", row: "ARZT", text: "RaNus" },
      { date: "2026-11-10", locationKey: "buc", row: "ARZT", text: "UlBac, JaGei-13:00" },
    ]);

    const copyTarget = cell("Mo 09.11. ENG Pflege");
    const copyDrop = createEvent.drop(copyTarget, { dataTransfer });
    Object.defineProperty(copyDrop, "ctrlKey", { value: true });
    fireEvent(copyTarget, copyDrop);
    expect(onCommit).toHaveBeenLastCalledWith([{ date: "2026-11-09", locationKey: "eng", row: "PFLEGE", text: "JaGei-13:00" }]);

    onCommit.mockClear();
    fireEvent.drop(cell("Mo 09.11. OCM Ärzte"), { dataTransfer }); // gleiche Zelle
    fireEvent.drop(cell("Mo 09.11. OCM OP"), { dataTransfer }); // Kopfzeile nimmt keine Schichten an
    fireEvent.drop(target, { dataTransfer: { getData: () => "" } }); // fremde Daten
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("Spalten-Gruppierung", () => {
  const cells = {
    "2026-11-09|buc|ARZT": cellView("JaGei", [entry({ kuerzel: "JaGei" })]),
    "2026-11-09|eng|ARZT": cellView("RaNus-13:00", [entry({ kuerzel: "RaNus" })]),
  };

  it("fasst Standorte zu einer kompakten Sammelspalte zusammen", () => {
    setup(cells, true);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["OCM", "Buchberger / Desmyttére / Engelschalk", "Abwesend"]);
    const group = cell("Mo 09.11. Buchberger / Desmyttére / Engelschalk Ärzte");
    expect(group).toHaveTextContent("BUCJaGei");
    expect(group).toHaveTextContent("ENGRaNus");
    expect(group).not.toHaveTextContent("DES");
  });

  it("bearbeitet Sammelspalten mit Standort-Präfix und speichert nur geänderte Standorte", async () => {
    const { onCommit } = setup(cells, true);
    await userEvent.keyboard("{ArrowRight}{F2}");
    const editor = screen.getByRole("textbox");
    expect(editor).toHaveValue("BUC: JaGei | ENG: RaNus-13:00");
    await userEvent.clear(editor);
    await userEvent.type(editor, "BUC: JaGei | DES: UlBac{Enter}");
    expect(onCommit).toHaveBeenCalledWith([
      { date: "2026-11-09", locationKey: "des", row: "ARZT", text: "UlBac" },
      { date: "2026-11-09", locationKey: "eng", row: "ARZT", text: "" },
    ]);
  });

  it("hält die Auswahl beim Umschalten innerhalb der Spaltengrenzen", async () => {
    const onCommit = vi.fn();
    const plan = makePlan();
    const { rerender } = render(<Matrix plan={plan} grouped={false} onCommit={onCommit} />);
    screen.getByRole("grid").focus();
    await userEvent.keyboard("{End}");
    rerender(<Matrix plan={plan} grouped onCommit={onCommit} />);
    expect(selected()).toBe(cell("Mo 09.11. Abwesend Abwesenheiten"));
  });
});
