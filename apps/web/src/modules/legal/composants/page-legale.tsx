import Link from "next/link";
import { VERSION_CGU } from "@restoeat/shared";

export const PAGES_LEGALES = [
  { href: "/mentions-legales", libelle: "Mentions légales" },
  { href: "/cgu", libelle: "Conditions d'utilisation" },
  { href: "/cgv", libelle: "Conditions de vente (restaurants)" },
  { href: "/confidentialite", libelle: "Confidentialité" },
  { href: "/cookies", libelle: "Cookies" },
  { href: "/donnees-personnelles", libelle: "Mes données personnelles" },
] as const;

const MOIS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

/** « décembre 2026 » à partir de la version « 2026-12 ». */
export function dateVersion(version = VERSION_CGU): string {
  const [annee, mois] = version.split("-");
  return `${MOIS[Number(mois) - 1] ?? ""} ${annee}`;
}

/** Mise en page commune des pages légales : titre, date de mise à jour et texte lisible. */
export function PageLegale({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold">{titre}</h1>
        <p className="mt-1 text-sm text-texte-doux">Mise à jour : {dateVersion()}</p>
      </header>
      <div className="flex flex-col gap-4 leading-relaxed [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_a]:text-marque [&_a:hover]:underline">
        {children}
      </div>
    </article>
  );
}

/** Valeur à compléter par le Super Admin (Paramètres de la plateforme). */
export function Valeur({ valeur }: { valeur: string | null }) {
  return valeur ? <>{valeur}</> : <span className="text-texte-doux">[à compléter]</span>;
}

/** Liens vers toutes les pages légales, en pied de page. */
export function LiensLegaux() {
  return (
    <nav
      aria-label="Informations légales"
      className="flex flex-wrap justify-center gap-x-4 gap-y-1"
    >
      {PAGES_LEGALES.map((page) => (
        <Link key={page.href} href={page.href} className="hover:text-marque hover:underline">
          {page.libelle}
        </Link>
      ))}
    </nav>
  );
}
