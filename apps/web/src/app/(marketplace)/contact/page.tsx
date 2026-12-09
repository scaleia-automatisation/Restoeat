import type { Metadata } from "next";
import {
  BOITE_PAR_SUJET,
  LIBELLES_SUJET_CONTACT,
  SUJETS_CONTACT,
  type SujetContact,
} from "@restoeat/shared";
import { Carte } from "@/components/ui";
import { adresseRestoeat } from "@/lib/email";
import { FormulaireContact } from "@/modules/contact/composants/formulaire-contact";

export const metadata: Metadata = { title: "Nous contacter" };

export default async function PageContact({
  searchParams,
}: {
  searchParams: Promise<{ objet?: string }>;
}) {
  const { objet } = await searchParams;
  const sujetInitial: SujetContact = SUJETS_CONTACT.includes(objet as SujetContact)
    ? (objet as SujetContact)
    : "client";
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold">Nous contacter</h1>
        <p className="mt-1 text-texte-doux">
          Choisissez l&apos;objet de votre message : il arrive directement à la bonne équipe.
        </p>
      </header>
      <Carte>
        <FormulaireContact sujetInitial={sujetInitial} />
      </Carte>
      <section className="flex flex-col gap-2 text-sm">
        <h2 className="text-base font-semibold">Vous préférez écrire directement ?</h2>
        <ul className="flex flex-col gap-1">
          {SUJETS_CONTACT.map((sujet) => {
            const adresse = adresseRestoeat(BOITE_PAR_SUJET[sujet]);
            return (
              <li key={sujet}>
                {LIBELLES_SUJET_CONTACT[sujet]} :{" "}
                <a href={`mailto:${adresse}`} className="text-marque hover:underline">
                  {adresse}
                </a>
              </li>
            );
          })}
        </ul>
      </section>
    </article>
  );
}
