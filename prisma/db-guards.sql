-- NaPraM Dienstplan – fachliche Schutzregeln auf Datenbankebene (SQLite-Trigger)
-- Idempotent. Wird nach jedem `prisma db push` über `npm run db:guards` angewendet,
-- da Prisma keine Trigger/CHECKs aus dem Schema erzeugt.
-- Jedes Statement endet mit der Zeile "-- ;;" (Trenner für scripts/apply-guards.ts).

-- 1) AuditLog ist unveränderlich
DROP TRIGGER IF EXISTS auditlog_no_update;
-- ;;
CREATE TRIGGER auditlog_no_update BEFORE UPDATE ON "AuditLog"
BEGIN
  SELECT RAISE(ABORT, 'AuditLog ist unveraenderlich (append-only)');
END;
-- ;;
DROP TRIGGER IF EXISTS auditlog_no_delete;
-- ;;
CREATE TRIGGER auditlog_no_delete BEFORE DELETE ON "AuditLog"
BEGIN
  SELECT RAISE(ABORT, 'AuditLog ist unveraenderlich (append-only)');
END;
-- ;;

-- 2) Rohstempel sind append-only
DROP TRIGGER IF EXISTS rawclock_no_update;
-- ;;
CREATE TRIGGER rawclock_no_update BEFORE UPDATE ON "RawClockEvent"
BEGIN
  SELECT RAISE(ABORT, 'RawClockEvent ist append-only - Korrekturen nur ueber TimeCorrectionRequest');
END;
-- ;;
DROP TRIGGER IF EXISTS rawclock_no_delete;
-- ;;
CREATE TRIGGER rawclock_no_delete BEFORE DELETE ON "RawClockEvent"
BEGIN
  SELECT RAISE(ABORT, 'RawClockEvent ist append-only - Korrekturen nur ueber TimeCorrectionRequest');
END;
-- ;;

-- 3) Vier-Augen-Prinzip bei Zeitkorrekturen
DROP TRIGGER IF EXISTS correction_four_eyes_insert;
-- ;;
CREATE TRIGGER correction_four_eyes_insert BEFORE INSERT ON "TimeCorrectionRequest"
WHEN NEW."reviewedById" IS NOT NULL AND NEW."reviewedById" = NEW."requestedById"
BEGIN
  SELECT RAISE(ABORT, 'Vier-Augen-Prinzip: Pruefende Person darf nicht die beantragende Person sein');
END;
-- ;;
DROP TRIGGER IF EXISTS correction_four_eyes_update;
-- ;;
CREATE TRIGGER correction_four_eyes_update BEFORE UPDATE ON "TimeCorrectionRequest"
WHEN NEW."reviewedById" IS NOT NULL AND NEW."reviewedById" = NEW."requestedById"
BEGIN
  SELECT RAISE(ABORT, 'Vier-Augen-Prinzip: Pruefende Person darf nicht die beantragende Person sein');
END;
-- ;;
DROP TRIGGER IF EXISTS correction_decision_needs_reviewer;
-- ;;
CREATE TRIGGER correction_decision_needs_reviewer BEFORE UPDATE ON "TimeCorrectionRequest"
WHEN NEW."status" <> 'PENDING' AND NEW."reviewedById" IS NULL
BEGIN
  SELECT RAISE(ABORT, 'Entschiedene Zeitkorrektur braucht eine pruefende Person');
END;
-- ;;

-- 4) Veröffentlichte Versionen sind eingefroren
DROP TRIGGER IF EXISTS planversion_published_frozen;
-- ;;
CREATE TRIGGER planversion_published_frozen BEFORE UPDATE ON "PlanVersion"
WHEN OLD."status" = 'PUBLISHED'
BEGIN
  SELECT RAISE(ABORT, 'Veroeffentlichte Planversion ist unveraenderlich - neue Version anlegen');
END;
-- ;;
DROP TRIGGER IF EXISTS planversion_published_no_delete;
-- ;;
CREATE TRIGGER planversion_published_no_delete BEFORE DELETE ON "PlanVersion"
WHEN OLD."status" = 'PUBLISHED'
BEGIN
  SELECT RAISE(ABORT, 'Veroeffentlichte Planversion darf nicht geloescht werden');
END;
-- ;;
DROP TRIGGER IF EXISTS assignment_published_no_insert;
-- ;;
CREATE TRIGGER assignment_published_no_insert BEFORE INSERT ON "Assignment"
WHEN (SELECT "status" FROM "PlanVersion" WHERE "id" = NEW."planVersionId") = 'PUBLISHED'
BEGIN
  SELECT RAISE(ABORT, 'Zuweisungen veroeffentlichter Versionen sind eingefroren');
END;
-- ;;
DROP TRIGGER IF EXISTS assignment_published_no_update;
-- ;;
CREATE TRIGGER assignment_published_no_update BEFORE UPDATE ON "Assignment"
WHEN (SELECT "status" FROM "PlanVersion" WHERE "id" = OLD."planVersionId") = 'PUBLISHED'
BEGIN
  SELECT RAISE(ABORT, 'Zuweisungen veroeffentlichter Versionen sind eingefroren');
END;
-- ;;
DROP TRIGGER IF EXISTS assignment_published_no_delete;
-- ;;
CREATE TRIGGER assignment_published_no_delete BEFORE DELETE ON "Assignment"
WHEN (SELECT "status" FROM "PlanVersion" WHERE "id" = OLD."planVersionId") = 'PUBLISHED'
BEGIN
  SELECT RAISE(ABORT, 'Zuweisungen veroeffentlichter Versionen sind eingefroren');
END;
-- ;;

-- 5) Slot-Status folgt den Entwurfs-Zuweisungen; gelöschte Zuweisung → sichtbare Lücke
DROP TRIGGER IF EXISTS assignment_draft_sets_assigned;
-- ;;
CREATE TRIGGER assignment_draft_sets_assigned AFTER INSERT ON "Assignment"
WHEN (SELECT "status" FROM "PlanVersion" WHERE "id" = NEW."planVersionId") = 'DRAFT'
BEGIN
  UPDATE "DemandSlot" SET "status" = 'ASSIGNED' WHERE "id" = NEW."demandSlotId";
END;
-- ;;
DROP TRIGGER IF EXISTS assignment_draft_delete_reopens;
-- ;;
CREATE TRIGGER assignment_draft_delete_reopens AFTER DELETE ON "Assignment"
WHEN (SELECT "status" FROM "PlanVersion" WHERE "id" = OLD."planVersionId") = 'DRAFT'
BEGIN
  UPDATE "DemandSlot" SET "status" = 'OPEN'
  WHERE "id" = OLD."demandSlotId"
    AND NOT EXISTS (
      SELECT 1 FROM "Assignment" a
      JOIN "PlanVersion" v ON v."id" = a."planVersionId"
      WHERE a."demandSlotId" = OLD."demandSlotId" AND v."status" = 'DRAFT'
    );
END;
-- ;;

-- 6) Anträge wirken erst nach Entscheidung auf den Plan
DROP TRIGGER IF EXISTS staffrequest_visible_only_when_approved_insert;
-- ;;
CREATE TRIGGER staffrequest_visible_only_when_approved_insert BEFORE INSERT ON "StaffRequest"
WHEN NEW."planVisibleStatus" IS NOT NULL AND NEW."status" <> 'APPROVED'
BEGIN
  SELECT RAISE(ABORT, 'Planwirkung (planVisibleStatus) erst nach Genehmigung');
END;
-- ;;
DROP TRIGGER IF EXISTS staffrequest_visible_only_when_approved_update;
-- ;;
CREATE TRIGGER staffrequest_visible_only_when_approved_update BEFORE UPDATE ON "StaffRequest"
WHEN NEW."planVisibleStatus" IS NOT NULL AND NEW."status" <> 'APPROVED'
BEGIN
  SELECT RAISE(ABORT, 'Planwirkung (planVisibleStatus) erst nach Genehmigung');
END;
-- ;;

-- 7) Dienstzeit/OP-Zeit plausibel
DROP TRIGGER IF EXISTS demandslot_time_order;
-- ;;
CREATE TRIGGER demandslot_time_order BEFORE INSERT ON "DemandSlot"
WHEN NEW."shiftEnd" <= NEW."shiftStart"
BEGIN
  SELECT RAISE(ABORT, 'Dienstende muss nach Dienstbeginn liegen');
END;
-- ;;
DROP TRIGGER IF EXISTS roomschedule_time_order;
-- ;;
CREATE TRIGGER roomschedule_time_order BEFORE INSERT ON "RoomSchedule"
WHEN NEW."opEnd" <= NEW."opStart"
BEGIN
  SELECT RAISE(ABORT, 'OP-Ende muss nach OP-Beginn liegen');
END;
