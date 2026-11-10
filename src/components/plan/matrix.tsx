"use client";

import { AlertTriangle } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ABSENCE_COLUMN_KEY, type CellRow } from "@/lib/domain/constants";
import { buildColumns, composeGroupText, isTypingKey, moveEntry, moveSelection, splitGroupText, type GridColumn, type GridPos } from "@/lib/domain/grid";
import { TAG_LABELS, type KnownEmployee } from "@/lib/domain/parser";
import { formatDayLabel } from "@/lib/domain/time";
import type { CellInput, CellView, EntryView, WeekPlan } from "@/lib/server/plan";
import { cn } from "@/lib/utils";

export interface MatrixProps {
  plan: WeekPlan;
  /** true = kompakte Sammelspalten, false = Einzelstandorte */
  grouped: boolean;
  onCommit: (inputs: CellInput[]) => void;
}

const GRID_ROWS = ["META", "ARZT", "PFLEGE"] as const;
const ROW_LABELS: Record<(typeof GRID_ROWS)[number], string> = { META: "OP", ARZT: "Ärzte", PFLEGE: "Pflege" };
const DRAG_TYPE = "application/x-dpl-entry";

interface CellRef {
  date: string;
  locationKey: string;
  row: CellRow;
  code: string;
}

interface DragPayload {
  date: string;
  locationKey: string;
  row: CellRow;
  index: number;
}

const keyOf = (ref: Pick<CellRef, "date" | "locationKey" | "row">) => `${ref.date}|${ref.locationKey}|${ref.row}`;

/** Warn-Icon mit Tooltip – Regelverstöße werden angezeigt, blockieren aber nie. */
export function WarningIcon({ warnings }: { warnings: readonly string[] }) {
  if (warnings.length === 0) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="img" aria-label={`Warnung: ${warnings.join("; ")}`} title={warnings.join("\n")} className="inline-flex shrink-0 text-amber-600">
          <AlertTriangle className="size-3.5" aria-hidden />
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {warnings.map((w) => (
          <p key={w}>{w}</p>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

function EntryChip({ entry, cellRef, index }: { entry: EntryView; cellRef: CellRef; index: number }) {
  const onDragStart = (event: DragEvent<HTMLSpanElement>) => {
    const payload: DragPayload = { date: cellRef.date, locationKey: cellRef.locationKey, row: cellRef.row, index };
    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload));
    event.dataTransfer.effectAllowed = "copyMove";
  };
  return (
    <span
      draggable
      onDragStart={onDragStart}
      data-testid="entry-chip"
      className={cn(
        "inline-flex cursor-grab items-center gap-1 rounded border px-1 py-0.5 text-xs leading-tight",
        entry.absence ? "border-sky-200 bg-sky-50 text-sky-800" : "border-slate-200 bg-white",
        entry.warnings.length > 0 && "border-amber-400 bg-amber-50",
        entry.cancelled && "text-muted-foreground line-through",
      )}
    >
      <span className="font-semibold">{entry.kuerzel ?? entry.raw}</span>
      {entry.absence && <span>-{entry.absence}</span>}
      {entry.time && <span className="text-[10px] text-muted-foreground">{entry.time}</span>}
      {entry.tags.map((tag) => (
        <abbr key={tag} title={TAG_LABELS[tag]} className="rounded bg-slate-100 px-0.5 text-[10px] no-underline">
          {tag === "EINARB" ? "Einarb." : tag === "HOSP" ? "Hosp." : tag === "HO" ? "HO" : "abgem."}
        </abbr>
      ))}
      <WarningIcon warnings={entry.warnings} />
    </span>
  );
}

function CellContent({ view, cellRef, showCode }: { view: CellView | undefined; cellRef: CellRef; showCode: boolean }) {
  if (!view) return null;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {showCode && <span className="text-[10px] font-semibold text-muted-foreground">{cellRef.code}</span>}
      {cellRef.row === "META" ? (
        <span className={cn("text-xs text-slate-600", view.cancelledOn !== null && "text-red-700 line-through")}>{view.text}</span>
      ) : (
        view.entries.map((entry, index) => <EntryChip key={`${index}-${entry.raw}`} entry={entry} cellRef={cellRef} index={index} />)
      )}
      {view.cancelledOn !== null && cellRef.row !== "META" && <span className="text-[10px] text-red-700">abgemeldet {view.cancelledOn}</span>}
      <WarningIcon warnings={view.warnings} />
    </div>
  );
}

/**
 * Planungsmatrix: Standorte als Spalten, je Tag zwei Zeilen
 * (oben Ärzte mit Operateur + OP-Zeitspanne, unten Pflege) und Excel-artige Tastatursteuerung.
 */
export function Matrix({ plan, grouped, onCommit }: MatrixProps) {
  const columns: GridColumn[] = useMemo(
    () => [...buildColumns(plan.locations, grouped), { key: ABSENCE_COLUMN_KEY, label: "Abwesend", members: [{ id: ABSENCE_COLUMN_KEY, code: "ABW", name: "Abwesenheiten" }] }],
    [plan.locations, grouped],
  );
  const rows = useMemo(() => plan.dates.flatMap((date) => GRID_ROWS.map((row) => ({ date, row }))), [plan.dates]);
  const known: KnownEmployee[] = useMemo(() => plan.employees.map((e) => ({ id: e.id, kuerzel: e.kuerzel })), [plan.employees]);

  const [selection, setSelection] = useState<GridPos>({ row: 1, col: 0 });
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const sel: GridPos = { row: Math.min(selection.row, rows.length - 1), col: Math.min(selection.col, columns.length - 1) };

  const refsAt = (pos: GridPos): CellRef[] => {
    const column = columns[pos.col];
    const { date, row } = rows[pos.row];
    if (column.key === ABSENCE_COLUMN_KEY) return [{ date, locationKey: ABSENCE_COLUMN_KEY, row: "ABW", code: "ABW" }];
    return column.members.map((m) => ({ date, locationKey: m.id, row, code: m.code }));
  };
  const textOfRef = (ref: Pick<CellRef, "date" | "locationKey" | "row">) => plan.cells[keyOf(ref)]?.text ?? "";
  const textAt = (pos: GridPos): string => {
    const refs = refsAt(pos);
    return composeGroupText(
      refs.map((r) => r.code),
      refs.map(textOfRef),
    );
  };

  const commitAt = (pos: GridPos, text: string) => {
    const refs = refsAt(pos);
    const texts = splitGroupText(
      text,
      refs.map((r) => r.code),
    );
    const inputs = refs
      .map((ref, i) => ({ date: ref.date, locationKey: ref.locationKey, row: ref.row, text: texts[i] }))
      .filter((input) => input.text !== textOfRef(input).trim());
    if (inputs.length > 0) onCommit(inputs);
  };

  const startEdit = (value: string) => {
    draftRef.current = value;
    setDraft(value);
  };
  const finishEdit = (commit: boolean) => {
    const value = draftRef.current;
    if (value === null) return;
    draftRef.current = null;
    setDraft(null);
    if (commit) commitAt(sel, value);
    gridRef.current?.focus();
  };

  useEffect(() => {
    gridRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [sel.row, sel.col]);

  const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (draftRef.current !== null) return;
    const next = moveSelection(sel, event, rows.length, columns.length);
    if (next) {
      event.preventDefault();
      setSelection(next);
    } else if (event.key === "F2") {
      event.preventDefault();
      startEdit(textAt(sel));
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      commitAt(sel, "");
    } else if (isTypingKey(event)) {
      event.preventDefault();
      startEdit(event.key);
    }
  };

  const onEditorKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      finishEdit(false);
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      const next = moveSelection(sel, event, rows.length, columns.length);
      finishEdit(true);
      if (next) setSelection(next);
    }
  };

  const onCopy = (event: ClipboardEvent<HTMLDivElement>) => {
    if (draftRef.current !== null) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", textAt(sel));
  };
  const onCut = (event: ClipboardEvent<HTMLDivElement>) => {
    if (draftRef.current !== null) return;
    onCopy(event);
    commitAt(sel, "");
  };
  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (draftRef.current !== null) return;
    event.preventDefault();
    commitAt(sel, event.clipboardData.getData("text/plain"));
  };

  const onDrop = (event: DragEvent<HTMLElement>, target: CellRef) => {
    const raw = event.dataTransfer.getData(DRAG_TYPE);
    if (!raw || target.row === "META") return;
    event.preventDefault();
    event.stopPropagation();
    const source = JSON.parse(raw) as DragPayload;
    if (keyOf(source) === keyOf(target)) return;
    const moved = moveEntry(textOfRef(source), source.index, textOfRef(target), known, event.ctrlKey || event.altKey);
    const inputs: CellInput[] = [{ date: target.date, locationKey: target.locationKey, row: target.row, text: moved.target }];
    if (moved.source !== textOfRef(source)) inputs.unshift({ date: source.date, locationKey: source.locationKey, row: source.row, text: moved.source });
    onCommit(inputs);
  };

  const extraAbsences = (date: string) => plan.absences.filter((a) => a.date === date && a.fromRequest);

  const renderCell = (rowIndex: number, colIndex: number, rowSpan?: number) => {
    const pos = { row: rowIndex, col: colIndex };
    const refs = refsAt(pos);
    const column = columns[colIndex];
    const isAbsence = column.key === ABSENCE_COLUMN_KEY;
    const selected = sel.col === colIndex && (isAbsence ? rows[sel.row].date === rows[rowIndex].date : sel.row === rowIndex);
    const editing = selected && draft !== null;
    const date = rows[rowIndex].date;
    return (
      <td
        key={column.key}
        role="gridcell"
        rowSpan={rowSpan}
        aria-selected={selected}
        aria-label={`${formatDayLabel(date)} ${column.label} ${isAbsence ? "Abwesenheiten" : ROW_LABELS[rows[rowIndex].row]}`}
        data-row={rowIndex}
        data-col={colIndex}
        onClick={() => {
          if (draftRef.current !== null && !selected) finishEdit(true);
          setSelection(pos);
        }}
        onDoubleClick={() => startEdit(textAt(pos))}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => onDrop(event, refs[0])}
        className={cn(
          "min-w-36 border border-border px-1 py-0.5 align-top",
          rows[rowIndex].row === "META" && !isAbsence && "bg-slate-50",
          rows[rowIndex].row === "PFLEGE" && "border-b-2 border-b-slate-300",
          isAbsence && "border-b-2 border-b-slate-300 bg-sky-50/40",
          selected && "outline outline-2 -outline-offset-2 outline-primary",
        )}
      >
        {editing ? (
          <input
            autoFocus
            aria-label="Zelle bearbeiten"
            value={draft}
            onChange={(event) => {
              draftRef.current = event.target.value;
              setDraft(event.target.value);
            }}
            onKeyDown={onEditorKeyDown}
            onBlur={() => finishEdit(true)}
            className="w-full min-w-32 bg-white px-0.5 text-xs outline-none"
          />
        ) : (
          <div className="flex min-h-5 flex-col gap-0.5">
            {refs.map((ref) => (
              <div key={ref.locationKey} onDrop={(event) => onDrop(event, ref)} onDragOver={(event) => event.preventDefault()}>
                <CellContent view={plan.cells[keyOf(ref)]} cellRef={ref} showCode={refs.length > 1 && plan.cells[keyOf(ref)] !== undefined} />
              </div>
            ))}
            {isAbsence &&
              extraAbsences(date).map((a) => (
                <span key={`${a.employeeId}-${a.type}`} title="aus genehmigtem Antrag" className="inline-flex w-fit rounded border border-sky-200 bg-sky-100 px-1 py-0.5 text-xs text-sky-900">
                  <span className="font-semibold">{a.kuerzel}</span>-{a.type}
                </span>
              ))}
          </div>
        )}
      </td>
    );
  };

  return (
    <TooltipProvider delayDuration={150}>
      <div
        ref={gridRef}
        role="grid"
        aria-label="Planungsmatrix"
        aria-rowcount={rows.length}
        aria-colcount={columns.length}
        tabIndex={0}
        onKeyDown={onGridKeyDown}
        onCopy={onCopy}
        onCut={onCut}
        onPaste={onPaste}
        className="max-h-full overflow-auto rounded-lg border border-border bg-card focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <table className="border-collapse text-sm">
          <thead className="sticky top-0 z-20 bg-slate-100">
            <tr role="row">
              <td className="sticky left-0 z-30 border border-border bg-slate-100 px-2 py-1 text-left text-xs font-semibold" colSpan={2}>
                KW {plan.calendarWeek}
              </td>
              {columns.map((column) => (
                <th key={column.key} role="columnheader" title={column.members.map((m) => m.name).join(" / ")} className="border border-border px-2 py-1 text-left text-xs font-semibold whitespace-nowrap">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((gridRow, rowIndex) => (
              <tr key={`${gridRow.date}-${gridRow.row}`} role="row">
                {gridRow.row === "META" && (
                  <th rowSpan={3} scope="rowgroup" className="sticky left-0 z-10 w-16 min-w-16 border border-b-2 border-border border-b-slate-300 bg-slate-100 px-1 text-left text-xs font-semibold whitespace-nowrap">
                    {formatDayLabel(gridRow.date)}
                  </th>
                )}
                <th scope="row" className={cn("sticky left-16 z-10 border border-border bg-slate-50 px-1 text-left text-[10px] font-medium text-muted-foreground", gridRow.row === "PFLEGE" && "border-b-2 border-b-slate-300")}>
                  {ROW_LABELS[gridRow.row]}
                </th>
                {columns.map((column, colIndex) => {
                  if (column.key !== ABSENCE_COLUMN_KEY) return renderCell(rowIndex, colIndex);
                  return gridRow.row === "META" ? renderCell(rowIndex, colIndex, 3) : null;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </TooltipProvider>
  );
}
