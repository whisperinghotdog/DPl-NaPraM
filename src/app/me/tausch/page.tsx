import { createSwapRequestAction, listSwapCandidatesAction, respondToSwapAction } from "@/app/actions";
import { SwapPanel } from "@/components/me/swap-panel";
import { addDays, todayIso } from "@/lib/domain/time";
import { getMyShifts } from "@/lib/server/me";
import { listMyRequests } from "@/lib/server/requests";
import { requirePageCtx } from "@/lib/server/session";

export default async function SwapPage() {
  const ctx = await requirePageCtx("self:read");
  if (!ctx.employeeId) return null;
  const today = todayIso();
  const [shifts, requests] = await Promise.all([getMyShifts(ctx, today, addDays(today, 42)), listMyRequests(ctx)]);
  return (
    <SwapPanel
      shifts={shifts.filter((s) => s.cancelledOn === null)}
      incoming={requests.incomingSwaps}
      actions={{ listSwapCandidates: listSwapCandidatesAction, createSwapRequest: createSwapRequestAction, respondToSwap: respondToSwapAction }}
    />
  );
}
