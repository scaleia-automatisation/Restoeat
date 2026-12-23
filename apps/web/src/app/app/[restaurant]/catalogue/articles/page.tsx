import type { Metadata } from "next";
import { PageBibliotheque } from "@/modules/catalogue/composants/page-bibliotheque";

export const metadata: Metadata = { title: "Articles" };

export default async function PageArticles({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  return <PageBibliotheque slug={(await params).restaurant} vue="articles" />;
}
