import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Flèche vers la période d'avant ou d'après ; sans adresse, la place reste vide. */
export function FlechePeriode({
  adresse,
  sens,
  libelle,
}: {
  adresse: string | null;
  sens: "avant" | "apres";
  libelle: string;
}) {
  const Icone = sens === "avant" ? ChevronLeft : ChevronRight;
  if (!adresse) return <span aria-hidden className="size-12 shrink-0" />;
  return (
    <Link
      href={adresse}
      aria-label={libelle}
      className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-bordure bg-surface hover:bg-surface-relief"
    >
      <Icone aria-hidden className="size-6" />
    </Link>
  );
}
