"use client";

import Link from "next/link";
import { usePathname } from "@/components/lume/canvas-navigation";
import { adminSections } from "@/lib/navigation";
import { sectionTab, sectionTabRow } from "@/components/section-tabs";

/** The administration's sections. `newTickets` puts the count of new support tickets beside Suporte. */
export function AdminTabs({ newTickets = 0 }: { newTickets?: number }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Seções da administração" className={sectionTabRow}>
      {adminSections.map((section) => {
        const href = section.slug ? `/app/admin/${section.slug}` : "/app/admin";
        // A Lume execution opens from Uso e Justisia, so its page keeps Uso e Justisia selected.
        const active = section.slug === ""
          ? pathname === "/app/admin"
          : pathname === href || pathname.startsWith(`${href}/`) || (section.slug === "usage" && pathname.startsWith("/app/admin/traces"));
        return (
          <Link key={section.slug || "home"} href={href} aria-current={active ? "page" : undefined} className={sectionTab(active)}>
            {section.label}
            {section.slug === "feedback" && newTickets > 0 && (
              <span className="ml-1.5 text-[12.5px] tabular-nums text-warning-ink">
                {newTickets}<span className="sr-only"> {newTickets === 1 ? "novo" : "novos"}</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
