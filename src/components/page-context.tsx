"use client";

import { usePathname } from "next/navigation";
import { NAV_ITEMS } from "@/lib/nav";

/** Kopfzeile links: wo bin ich, und wofür ist dieser Bereich da? */
export function PageContext() {
  const pathname = usePathname();
  const item = [...NAV_ITEMS].sort((a, b) => b.href.length - a.href.length).find((i) => (i.href === "/" ? pathname === "/" : pathname.startsWith(i.href)));
  return (
    <div className="hidden min-w-0 sm:block">
      <div className="truncate text-sm font-semibold text-slate-900">
        <span className="md:hidden">NaPraM · </span>
        {item?.label ?? "NaPraM"}
      </div>
      {item ? <div className="hidden truncate text-xs text-slate-500 sm:block">{item.hint}</div> : null}
    </div>
  );
}
