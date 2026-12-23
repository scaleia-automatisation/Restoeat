import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { formaterMontant } from "@restoeat/shared";
import { SelecteurTheme } from "@/components/theme/selecteur-theme";
import {
  Badge,
  BadgePremium,
  Bouton,
  Carte,
  Cellule,
  Champ,
  ChampCouleur,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { COOKIE_THEME, lireTheme } from "@/lib/theme";
import { DemoModale } from "./demo-modale";

export const metadata: Metadata = { title: "Système de design", robots: { index: false } };

/** Vitrine interne des composants. Désactivée en production. */
export default async function SystemeDesign() {
  if (process.env.NODE_ENV === "production" && process.env.RESTOEAT_VITRINE_DESIGN !== "1") {
    notFound();
  }
  const theme = lireTheme((await cookies()).get(COOKIE_THEME)?.value);

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Système de design</h1>
          <p className="text-texte-doux">Composants de base de Eatresto (page interne).</p>
        </div>
        <SelecteurTheme initial={theme} />
      </header>

      <Carte>
        <TitreCarte>Boutons</TitreCarte>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Bouton>Nouvelle commande</Bouton>
          <Bouton variante="secondaire">Annuler</Bouton>
          <Bouton variante="fantome">Plus tard</Bouton>
          <Bouton variante="danger">Supprimer</Bouton>
          <Bouton enCours>Enregistrement</Bouton>
          <Bouton taille="grande">Encaisser</Bouton>
        </div>
      </Carte>

      <Carte>
        <TitreCarte>Statuts</TitreCarte>
        <DescriptionCarte>
          Couleurs utilisées partout pour les commandes et les paiements.
        </DescriptionCarte>
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge ton="info">Nouvelle</Badge>
          <Badge ton="alerte">En préparation</Badge>
          <Badge ton="succes">Prête</Badge>
          <Badge ton="danger">Annulée</Badge>
          <Badge>Brouillon</Badge>
          <BadgePremium />
        </div>
      </Carte>

      <Carte>
        <TitreCarte>Formulaire</TitreCarte>
        <form className="mt-4 grid gap-4 sm:grid-cols-2">
          <Champ libelle="Nom du restaurant" placeholder="Le Petit Bistrot" />
          <Champ libelle="Prix" inputMode="decimal" aide="Exemple : 8,50" />
          <Champ libelle="E-mail" type="email" erreur="Cette adresse e-mail n'est pas valide." />
          <ChampCouleur libelle="Couleur" name="couleur" defaultValue="#dc2626" />
        </form>
      </Carte>

      <Tableau>
        <thead>
          <tr>
            <EnTete>Commande</EnTete>
            <EnTete>Statut</EnTete>
            <EnTete className="text-right">Montant</EnTete>
          </tr>
        </thead>
        <tbody>
          <tr>
            <Cellule>Exemple n° 1</Cellule>
            <Cellule>
              <Badge ton="succes">Prête</Badge>
            </Cellule>
            <Cellule className="text-right tabular-nums">{formaterMontant(2450, "EUR")}</Cellule>
          </tr>
          <tr>
            <Cellule>Exemple n° 2</Cellule>
            <Cellule>
              <Badge ton="alerte">En préparation</Badge>
            </Cellule>
            <Cellule className="text-right tabular-nums">{formaterMontant(5000, "XOF")}</Cellule>
          </tr>
        </tbody>
      </Tableau>

      <Carte>
        <TitreCarte>Fenêtre de confirmation</TitreCarte>
        <div className="mt-4">
          <DemoModale />
        </div>
      </Carte>
    </main>
  );
}
