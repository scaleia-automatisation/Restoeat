"use client";

import { Bouton } from "@/components/ui";

export default function Erreur({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">Une erreur est survenue</h1>
      <p className="text-texte-doux">
        L&apos;opération n&apos;a pas abouti. Vous pouvez réessayer.
      </p>
      <Bouton onClick={reset}>Réessayer</Bouton>
    </main>
  );
}
