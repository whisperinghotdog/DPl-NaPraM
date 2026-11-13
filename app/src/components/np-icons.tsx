// Eigenes Linien-Icon-Set für die NaPraM-Tagesansicht (im Code gezeichnet).
import type { ReactNode } from "react";

function Svg({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function IconArzt() {
  return (
    <Svg size={16}>
      <path d="M6 3v5a4 4 0 0 0 8 0V3" />
      <path d="M10 12v3a5 5 0 0 0 10 0v-2" />
      <circle cx="20" cy="11" r="2" />
    </Svg>
  );
}

export function IconPflege() {
  return (
    <Svg size={16}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path d="M12 8v8M8 12h8" />
    </Svg>
  );
}

export function IconStudent() {
  return (
    <Svg size={14}>
      <path d="M2 9l10-5 10 5-10 5z" />
      <path d="M6 11v5c3 2 9 2 12 0v-5" />
    </Svg>
  );
}

export function IconUhr() {
  return (
    <Svg size={16}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Svg>
  );
}

export function IconStandort() {
  return (
    <Svg size={18}>
      <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </Svg>
  );
}

export function IconOffenesEnde() {
  return (
    <Svg size={14}>
      <path d="M3 12h9" />
      <path d="M15 12h1.5M19.5 12H21" />
    </Svg>
  );
}

export function IconHaken() {
  return (
    <Svg size={14}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  );
}

export function IconLuecke() {
  return (
    <Svg size={14}>
      <circle cx="12" cy="12" r="8" strokeDasharray="3 3" />
    </Svg>
  );
}

export function IconPfeil({ richtung }: { richtung: "links" | "rechts" }) {
  return <Svg size={18}>{richtung === "links" ? <path d="M15 6l-6 6 6 6" /> : <path d="M9 6l6 6-6 6" />}</Svg>;
}

export function IconTerminal() {
  return (
    <Svg size={20}>
      <rect x="2.5" y="4" width="19" height="16" rx="3" />
      <path d="M7 9.5l3 2.5-3 2.5M12.5 15H17" />
    </Svg>
  );
}

export function IconSchliessen() {
  return (
    <Svg size={16}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}
