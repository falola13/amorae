import Link from "next/link";

import { Icon } from "@/components/icons";
import { routes } from "@/lib/routes";

/** The phone's way to Settings, which the side menu has on anything wider. */
export function SettingsLink() {
  return (
    <Link
      href={routes.settings}
      aria-label="Settings"
      className="press flex h-11 w-11 items-center justify-center rounded-full text-ink md:hidden"
    >
      <Icon name="sliders" size={22} />
    </Link>
  );
}
