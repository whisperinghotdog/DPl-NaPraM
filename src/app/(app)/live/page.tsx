import { redirect } from "next/navigation";

/** Alte Adresse (bis Sprint 5) → neue Seite */
export default function LiveRedirect() {
  redirect("/live-auswertung");
}
