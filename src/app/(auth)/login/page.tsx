import { Suspense } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { demoModeActive } from "@/lib/system-mode";
import { ROLE_LABELS } from "@/lib/permissions";
import { LoginForm } from "./login-form";

export const metadata = { title: "Anmelden · NaPraM Dienstplan" };

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <div className="flex min-h-screen items-start justify-center bg-[#f6f7f9] px-4 py-10 sm:items-center">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-brand-600 text-lg font-semibold text-white">N</div>
          <div>
            <div className="text-lg font-semibold text-slate-900">NaPraM Dienstplan</div>
            <div className="text-sm text-slate-500">Ambulante OP- & Anästhesiepraxis</div>
          </div>
        </div>
        <Suspense fallback={<div className="h-80 animate-pulse rounded-xl bg-white" />}>
          <LoginContent searchParams={props.searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function LoginContent({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  const demo = await demoModeActive();
  const accounts = demo
    ? await db.user.findMany({
        where: { isActive: true },
        orderBy: [{ role: "asc" }, { name: "asc" }],
        select: { name: true, email: true, role: true },
      })
    : [];
  return (
    <LoginForm
      next={next}
      demoAccounts={accounts.map((a) => ({ name: a.name, email: a.email, role: ROLE_LABELS[a.role] }))}
      demoPassword={demo ? "demo1234" : null}
    />
  );
}
