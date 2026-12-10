import Link from "next/link";
import { Mail } from "lucide-react";
import { Logo } from "@/components/marque/logo";
import { cn } from "@/lib/cn";
import { PAGES_LEGALES } from "@/modules/legal/composants/page-legale";
import { IconesReseaux } from "./icones-reseaux";

const DECOUVRIR = [
  { href: "/restaurants", libelle: "Tous les restaurants" },
  { href: "/restaurants?ouvert=1", libelle: "Ouverts maintenant" },
  { href: "/compte/commandes", libelle: "Mes commandes" },
  { href: "/compte", libelle: "Mon compte" },
];

const RESTAURATEURS = [
  { href: "/inscription", libelle: "Inscrire mon restaurant" },
  { href: "/app", libelle: "Espace restaurant" },
  { href: "/cgv", libelle: "Conditions de vente" },
];

const CONTACTS = [
  { email: "bonjour@eatresto.com", libelle: "Questions générales" },
  { email: "commande@eatresto.com", libelle: "Une commande" },
  { email: "restaurants@eatresto.com", libelle: "Restaurants partenaires" },
  { email: "recrutement@eatresto.com", libelle: "Recrutement" },
];

function Colonne({
  titre,
  etiquette,
  className,
  children,
}: {
  titre: string;
  className?: string;
  /** Nom accessible de la liste de liens (navigation). */
  etiquette?: string;
  children: React.ReactNode;
}) {
  const liste = <ul className="flex flex-col gap-2.5">{children}</ul>;
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-white/50">{titre}</h2>
      {etiquette ? <nav aria-label={etiquette}>{liste}</nav> : liste}
    </div>
  );
}

const LIEN = "text-sm text-white/75 transition-colors hover:text-white";

/** Pied de page des pages publiques : fond bleu nuit du logo, colonnes, contacts et mentions. */
export function PiedDePage() {
  return (
    <footer className="mt-8 bg-[#0d1626] text-white">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-4 py-12 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr_1.2fr] lg:gap-8">
        <div className="col-span-2 flex flex-col items-start gap-4 lg:col-span-1">
          <Link href="/" aria-label="Accueil">
            <Logo variante="empile-sombre" className="h-16" />
          </Link>
          <p className="max-w-xs text-sm leading-relaxed text-white/70">
            Les restaurants près de chez vous, à retirer ou en livraison. Paiement au restaurant ou
            à la livraison, aucun paiement en ligne.
          </p>
          <Link
            href="/inscription"
            className="inline-flex h-10 items-center rounded-xl bg-marque px-4 text-sm font-semibold text-sur-marque shadow-sm transition-colors hover:bg-marque-survol"
          >
            Inscrire mon restaurant
          </Link>
          <div className="mt-2 flex flex-col gap-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/50">
              Suivez-nous
            </p>
            <IconesReseaux />
          </div>
        </div>

        <Colonne titre="Découvrir" etiquette="Découvrir">
          {DECOUVRIR.map((lien) => (
            <li key={lien.href}>
              <Link href={lien.href} className={LIEN}>
                {lien.libelle}
              </Link>
            </li>
          ))}
        </Colonne>

        <Colonne titre="Restaurateurs" etiquette="Restaurateurs">
          {RESTAURATEURS.map((lien) => (
            <li key={lien.href}>
              <Link href={lien.href} className={LIEN}>
                {lien.libelle}
              </Link>
            </li>
          ))}
        </Colonne>

        <Colonne titre="Contact" className="col-span-2 sm:col-span-1">
          {CONTACTS.map((contact) => (
            <li key={contact.email} className="flex flex-col">
              <span className="text-xs text-white/50">{contact.libelle}</span>
              <a
                href={`mailto:${contact.email}`}
                className={`${LIEN} inline-flex items-center gap-1.5 break-all`}
              >
                <Mail className="size-3.5 shrink-0" aria-hidden />
                {contact.email}
              </a>
            </li>
          ))}
        </Colonne>

        <Colonne
          titre="Légal"
          etiquette="Informations légales"
          className="col-span-2 sm:col-span-1"
        >
          {PAGES_LEGALES.map((page) => (
            <li key={page.href}>
              <Link href={page.href} className={LIEN}>
                {page.libelle}
              </Link>
            </li>
          ))}
        </Colonne>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-white/50 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Eatresto. Tous droits réservés.</p>
          <p>Commandez dans les restaurants d&apos;Afrique de l&apos;Ouest et Centrale.</p>
        </div>
      </div>
    </footer>
  );
}
