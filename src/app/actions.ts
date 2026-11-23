"use server";

import { cookies } from "next/headers";
import { DEMO_ROLE_COOKIE, isRoleKey } from "@/lib/demo-role";

/** Demo-Rollenwechsel für Präsentationen – setzt nur ein Cookie, keine Anmeldung. */
export async function setDemoRole(role: string) {
  if (!isRoleKey(role)) throw new Error("Unbekannte Rolle");
  const store = await cookies();
  store.set(DEMO_ROLE_COOKIE, role, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 30 });
}
