import { Suspense } from "react";
import { connection } from "next/server";
import { Guarded } from "@/components/access-guard";
import { LocationMap3D, type MapLocation } from "@/components/map/location-map-3d";
import { LoadingBlock, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/demo-role";
import { loadLiveOverview } from "@/lib/live";
import { hasPermission } from "@/lib/permissions";

export default function StandortePage() {
  return (
    <Suspense fallback={<LoadingBlock rows={3} />}>
      <Guarded path="/standorte">
        <PageHeader
          title="Standortkarte"
          description="Alle Praxisstandorte auf einen Blick. Pin oder Namen anklicken für Details. Karte ziehen (Maus oder Finger), um sie zu drehen und zu kippen."
        />
        <MapContent />
      </Guarded>
    </Suspense>
  );
}

async function MapContent() {
  await connection();
  const me = await getCurrentUser();
  if (!me) return null;
  const canLive = hasPermission(me.permissions, "LIVE_VIEW");
  const canPlan = hasPermission(me.permissions, "PLAN_VIEW");
  const canEdit = hasPermission(me.permissions, "SETUP_MANAGE");

  const [locations, live] = await Promise.all([
    db.location.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        address: true,
        mapX: true,
        mapY: true,
        rooms: { where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { name: true } },
        _count: { select: { users: { where: { isActive: true } } } },
      },
    }),
    canLive ? loadLiveOverview(new Date()) : Promise.resolve(null),
  ]);

  const data: MapLocation[] = locations.map((l) => {
    const lv = live?.locations.find((x) => x.id === l.id);
    const slots = lv?.rooms.flatMap((r) => r.slots) ?? [];
    return {
      id: l.id,
      code: l.code,
      name: l.name,
      address: l.address,
      mapX: l.mapX,
      mapY: l.mapY,
      rooms: l.rooms.map((r) => r.name),
      staff: l._count.users,
      today: lv
        ? {
            plannedSlots: slots.length,
            openGaps: lv.openGaps,
            onDuty: slots.filter((s) => s.person && (s.person.status.state === "IN" || s.person.status.state === "BREAK")).length,
            openRequests: lv.openRequests,
          }
        : null,
    };
  });

  return <LocationMap3D locations={data} canPlan={canPlan} canLive={canLive} canEdit={canEdit} versionLabel={live?.versionLabel ?? null} />;
}
