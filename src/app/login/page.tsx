import { redirect } from "next/navigation";
import { loginAction } from "@/app/actions";
import { LoginForm } from "@/components/login-form";
import { homePathFor } from "@/lib/domain/rbac";
import { getCtx } from "@/lib/server/session";

export default async function LoginPage() {
  const ctx = await getCtx();
  if (ctx) redirect(homePathFor(ctx.role));
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <LoginForm action={loginAction} />
    </main>
  );
}
