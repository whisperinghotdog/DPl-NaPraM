import { redirect } from "next/navigation";
import { homePathFor } from "@/lib/domain/rbac";
import { getCtx } from "@/lib/server/session";

export default async function HomePage() {
  const ctx = await getCtx();
  redirect(ctx ? homePathFor(ctx.role) : "/login");
}
