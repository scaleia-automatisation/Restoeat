import type { Metadata } from "next";
import { PageBibliotheque } from "@/modules/catalogue/composants/page-bibliotheque";

export const metadata: Metadata = { title: "Groupes" };

export default async function PageGroupes({ params }: { params: Promise<{ restaurant: string }> }) {
  return <PageBibliotheque slug={(await params).restaurant} vue="groupes" />;
}
