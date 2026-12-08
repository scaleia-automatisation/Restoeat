import Link from "next/link";

export default function PageIntrouvable() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-sm font-semibold text-marque">Erreur 404</p>
      <h1 className="text-2xl font-bold">Page introuvable</h1>
      <p className="text-texte-doux">Cette page n&apos;existe pas ou a été déplacée.</p>
      <Link href="/" className="font-medium text-marque hover:underline">
        Retour à l&apos;accueil
      </Link>
    </main>
  );
}
