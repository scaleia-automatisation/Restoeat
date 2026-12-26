import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { CodeLangue } from "./langues";

// Dessinés ici : Windows n'affiche pas les drapeaux en emoji.
const DESSINS: Record<CodeLangue, ReactNode> = {
  fr: (
    <>
      <path fill="#fff" d="M0 0h60v40H0z" />
      <path fill="#000091" d="M0 0h20v40H0z" />
      <path fill="#e1000f" d="M40 0h20v40H40z" />
    </>
  ),
  en: (
    <>
      <path fill="#012169" d="M0 0h60v40H0z" />
      <path stroke="#fff" strokeWidth="8" d="m0 0 60 40M60 0 0 40" />
      <path stroke="#c8102e" strokeWidth="3" d="m0 0 60 40M60 0 0 40" />
      <path stroke="#fff" strokeWidth="13" d="M30 0v40M0 20h60" />
      <path stroke="#c8102e" strokeWidth="8" d="M30 0v40M0 20h60" />
    </>
  ),
  wo: (
    <>
      <path fill="#fdef42" d="M0 0h60v40H0z" />
      <path fill="#00853f" d="M0 0h20v40H0z" />
      <path fill="#e31b23" d="M40 0h20v40H40z" />
      <path
        fill="#00853f"
        d="m30 12 1.9 5.8H38l-4.9 3.6 1.8 5.8-4.9-3.6-4.9 3.6 1.8-5.8-4.9-3.6h6.1z"
      />
    </>
  ),
};

/** Drapeau de la langue, décoratif : son code ou son nom est toujours écrit à côté. */
export function Drapeau({ langue, className }: { langue: CodeLangue; className?: string }) {
  return (
    <svg
      viewBox="0 0 60 40"
      aria-hidden
      className={cn("h-5 w-[1.875rem] shrink-0 rounded ring-1 ring-black/10", className)}
    >
      {DESSINS[langue]}
    </svg>
  );
}
