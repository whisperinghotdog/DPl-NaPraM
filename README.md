# DPl-NaPraM

Mandantenfähige Dienstplanung (SaaS-Basis) mit Smart-Parser, Regel-Engine, Desktop-Planungsmatrix und Mitarbeiter-PWA.
Anforderungen und Umsetzungsstand: [LASTENHEFT.md](./LASTENHEFT.md).

**Stack:** Next.js (App Router) · TypeScript strict · Tailwind CSS · shadcn/ui-Komponenten · Prisma + SQLite · Vitest + React Testing Library

## Schnellstart

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed
npm run dev
```

Demo-Logins (Passwort `demo1234`): `admin@napram.demo`, `planer@napram.demo`, `<kürzel>@napram.demo` (z. B. `jagei@napram.demo`).

## Prüfungen

```bash
npm run check
```

Führt Typecheck, Linter, alle Tests inkl. Coverage (100 % für `src/lib/domain`) und den Produktions-Build aus.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `src/lib/domain` | reine Kernlogik: Parser, Stundenberechnung, Regel-Engine, RBAC, Grid-Logik |
| `src/lib/server` | Services mit Mandanten-Scope (Plan, Anträge, Vorlagen, Konten, Auth, Seed) |
| `src/app` | Seiten, Server Actions, API-Route `/api/notifications`, PWA-Manifest |
| `src/components` | Planungsmatrix, Inbox, Mitarbeiter-App |
| `prisma` | Schema, Migrationen, Seed-Skript |

## Festgelegte Annahmen

Das Lastenheft lässt einige Details offen; sie sind zentral in `src/lib/domain/constants.ts` änderbar:

- **53 Dienst-Typen** = 19 OP-Standorte × (A, F) + 6 Standorte (OCM, LMC, IMP1–IMP4) × (H, S) + PRS × (A, F) + VWT × V.
- **Standard-Zeiten:** OP Pflege/Student 07:00–15:30, Ärzte 07:30–15:30; PRS 08:00–16:00; VWT 08:00–16:30.
- **Pausen** wörtlich nach Lastenheft: 30 Min. ab 6 Std., 45 Min. ab 9 Std.
- **Stundenkonto:** 5-Tage-Woche (Mo–Fr), keine Feiertagslogik. Urlaub/Krank schreiben das Tages-Soll gut, FZA nicht.
- **Benachrichtigungen:** In-App per Polling plus System-Benachrichtigung bei geöffneter App (kein Web-Push-Server).
- **Schichttausch:** Übergabe der eigenen Schicht an einen Kollegen (einseitig), nach dessen Zusage Freigabe durch den Planer.
