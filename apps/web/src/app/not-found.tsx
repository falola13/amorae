import Link from "next/link";

import { Icon } from "@/components/icons";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col justify-center gap-3.5 bg-bg px-6">
      <Icon name="alert" size={28} strokeWidth={1.4} className="text-red" />
      <h1 className="m-0 font-text text-[26px] font-[450] leading-[1.15] tracking-[-0.015em]">
        That page isn&rsquo;t here
      </h1>
      <p className="m-0 text-body text-stone">Nothing of yours is lost. Head back to your space.</p>
      <Link
        href="/"
        className="press mt-2.5 flex h-[54px] items-center justify-center rounded-btn bg-plum text-[16px] font-semibold text-surface no-underline"
      >
        Go home
      </Link>
    </main>
  );
}
