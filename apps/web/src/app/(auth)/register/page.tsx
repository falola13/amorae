import type { Metadata } from "next";

import { SafeTop } from "@/components/layout/screen";
import { Para, Title, TopBar } from "@/components/ui/kit";
import { RegisterForm } from "@/features/auth/components/register-form";
import { routes } from "@/lib/routes";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Create your account" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNext((await searchParams).next);
  return (
    <>
      <SafeTop />
      <TopBar back="Back" backHref={routes.welcome} />
      <div className="flex flex-col gap-2 px-6 pb-7 pt-3">
        <Title>Create your account</Title>
        <Para>
          {next.startsWith(routes.join())
            ? "Your partner invited you. Make your own account and you’ll join them next."
            : "Your partner will make their own, then you’ll link the two."}
        </Para>
      </div>
      <RegisterForm next={next} />
    </>
  );
}
