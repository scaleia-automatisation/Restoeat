import { notFound } from "next/navigation";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { PAGES_ADMIN_A_VENIR } from "@/modules/admin/navigation";

/** Pages d'administration pas encore construites, clairement marquées « à venir ». */
export default async function PageAdminAVenir({ params }: { params: Promise<{ page: string }> }) {
  const page = PAGES_ADMIN_A_VENIR[(await params).page];
  if (!page) notFound();
  return (
    <>
      <h1 className="text-2xl font-bold">{page.libelle}</h1>
      <Carte>
        <TitreCarte>Bientôt disponible</TitreCarte>
        <DescriptionCarte>
          Cette page arrive à l&apos;étape {page.bloc} de la construction de Eatresto.
        </DescriptionCarte>
      </Carte>
    </>
  );
}
