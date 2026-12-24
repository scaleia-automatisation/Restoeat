import Link from "next/link";
import { ArrowRight, Mail, MapPin, Phone } from "lucide-react";
import { Logo } from "@/components/marque/logo";
import { cn } from "@/lib/cn";
import { PAGES_LEGALES } from "@/modules/legal/composants/page-legale";
import { lienTelephone, telephoneSupport } from "@/modules/legal/contact-public";
import { IconesReseaux } from "./icones-reseaux";

const DECOUVRIR = [
  { href: "/restaurants", libelle: "Tous les restaurants" },
  { href: "/restaurants?ouvert=1", libelle: "Ouverts maintenant" },
  { href: "/compte/commandes", libelle: "Mes commandes" },
  { href: "/compte", libelle: "Mon compte" },
];

const RESTAURATEURS = [
  { href: "/inscription?suivant=/app", libelle: "Inscrire mon restaurant" },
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
  const liste = <ul className="flex flex-col gap-3">{children}</ul>;
  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-white">
        <span className="h-px w-4 bg-marque" aria-hidden />
        {titre}
      </h2>
      {etiquette ? <nav aria-label={etiquette}>{liste}</nav> : liste}
    </div>
  );
}

const LIEN =
  "text-sm text-white/60 transition-colors duration-200 hover:text-white focus-visible:text-white";

/** Pied de page des pages publiques : fond noir, appel aux restaurateurs, colonnes, réseaux et mentions. */
export async function PiedDePage() {
  const telephone = await telephoneSupport();
  return (
    <footer className="relative mt-12 overflow-hidden bg-[#0a0a0b] text-white">
      {/* Filet de marque et halo discret en haut du pied de page. */}
      <div
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-marque to-transparent"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[48rem] max-w-full -translate-x-1/2 rounded-full bg-marque/10 blur-3xl"
        aria-hidden
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        {/* Appel aux restaurateurs */}
        <div className="flex flex-col gap-5 border-b border-white/10 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <p className="text-xl font-semibold tracking-tight sm:text-2xl">
              Vous tenez un restaurant&nbsp;?
            </p>
            <p className="text-sm text-white/60">
              Recevez vos commandes en ligne, à emporter ou en livraison, et gérez votre carte
              simplement.
            </p>
          </div>
          <Link
            href="/inscription?suivant=/app"
            className="group inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-marque px-6 text-sm font-semibold text-sur-marque shadow-lg shadow-marque/20 transition-colors hover:bg-marque-survol"
          >
            Inscrire mon restaurant
            <ArrowRight
              className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
              aria-hidden
            />
          </Link>
        </div>

        {/* Marque et colonnes */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 py-12 lg:grid-cols-[1.5fr_1fr_1fr_1.4fr_1.2fr] lg:gap-10">
          <div className="col-span-2 flex flex-col items-start gap-5 lg:col-span-1">
            <Link href="/" aria-label="Accueil">
              <Logo variante="empile-sombre" className="h-16" />
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-white/60">
              Les restaurants près de chez vous, à emporter ou en livraison. Paiement au restaurant
              ou à la livraison, aucun paiement en ligne.
            </p>
            <div className="flex flex-col gap-3">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-white/40">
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
            <li>
              <Link href="/contact" className={LIEN}>
                Nous contacter
              </Link>
            </li>
            {CONTACTS.map((contact) => (
              <li key={contact.email} className="flex flex-col gap-0.5">
                <span className="text-xs text-white/40">{contact.libelle}</span>
                <a
                  href={`mailto:${contact.email}`}
                  className={`${LIEN} inline-flex items-center gap-1.5 break-all`}
                >
                  <Mail className="size-3.5 shrink-0 text-marque" aria-hidden />
                  {contact.email}
                </a>
              </li>
            ))}
            {telephone ? (
              <li className="flex flex-col gap-0.5">
                <span className="text-xs text-white/40">Téléphone du support</span>
                <a
                  href={lienTelephone(telephone)}
                  className={`${LIEN} inline-flex items-center gap-1.5 whitespace-nowrap`}
                >
                  <Phone className="size-3.5 shrink-0 text-marque" aria-hidden />
                  {telephone}
                </a>
              </li>
            ) : null}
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
      </div>

      <div className="relative border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-white/40 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} Eatresto. Tous droits réservés.</p>
          <p className="inline-flex items-center gap-1.5">
            <MapPin className="size-3.5 shrink-0 text-marque" aria-hidden />
            Restaurants d&apos;Afrique de l&apos;Ouest et Centrale
          </p>
        </div>
      </div>
    </footer>
  );
}
