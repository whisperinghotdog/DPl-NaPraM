"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Smartphone } from "lucide-react";

const PreviewContext = createContext(false);
/** true, wenn der Inhalt gerade im 390px-Vorschaurahmen steckt */
export const useInPhonePreview = () => useContext(PreviewContext);

/** Schalter „Smartphone-Vorschau (390px)“ + Gerätrahmen – für Präsentationen am Laptop */
export function PhonePreview({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(false);
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <button
          role="switch"
          aria-checked={on}
          onClick={() => setOn((p) => !p)}
          className="hidden items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 md:inline-flex"
        >
          <Smartphone className="size-4" />
          Smartphone-Vorschau (390px)
          <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${on ? "bg-brand-600" : "bg-slate-300"}`}>
            <span className={`inline-block size-4 rounded-full bg-white shadow transition ${on ? "translate-x-4.5" : "translate-x-0.5"}`} />
          </span>
        </button>
      </div>
      <PreviewContext.Provider value={on}>
        {on ? (
          <div className="flex justify-center">
            <div className="rounded-[2.5rem] border-[10px] border-slate-800 bg-slate-800 shadow-2xl" data-testid="phone-frame">
              <div className="mx-auto mb-1 h-5 w-24 rounded-b-xl bg-slate-800" aria-hidden />
              <div className="h-[760px] w-[390px] overflow-y-auto rounded-[1.6rem] bg-[#f6f7f9] px-3 py-3">{children}</div>
            </div>
          </div>
        ) : (
          children
        )}
      </PreviewContext.Provider>
    </div>
  );
}
