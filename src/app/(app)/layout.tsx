import { Suspense } from "react";
import { MobileNav, Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { getCurrentUser } from "@/lib/demo-role";

/** Navigation serverseitig nach den aktuellen Rechten der Person gefiltert */
async function SidebarForUser() {
  const me = await getCurrentUser();
  // key = Person → nach Rollenwechsel frischer Zustand (keine Rechte der vorherigen Person im Client-Zwischenstand)
  return <Sidebar key={me?.id ?? "anon"} permissions={me?.permissions ?? []} />;
}
async function MobileNavForUser() {
  const me = await getCurrentUser();
  return <MobileNav key={me?.id ?? "anon"} permissions={me?.permissions ?? []} />;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <Suspense fallback={<Sidebar permissions={[]} />}>
        <SidebarForUser />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <Suspense fallback={<MobileNav permissions={[]} />}>
          <MobileNavForUser />
        </Suspense>
        <main className="flex-1 px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}
