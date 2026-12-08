import { ChefHat } from "lucide-react";

export default function Accueil() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col items-center justify-center gap-6 px-6 text-center">
      <span className="inline-flex size-16 items-center justify-center rounded-2xl bg-marque text-sur-marque shadow-lg">
        <ChefHat className="size-8" aria-hidden />
      </span>
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Restoeat</h1>
      <p className="max-w-xl text-lg text-texte-doux">
        La plateforme de gestion des commandes, de la caisse, de la cuisine et de la vente en ligne
        pour les restaurants.
      </p>
      <p className="rounded-full border border-bordure bg-surface px-4 py-1.5 text-sm text-texte-doux">
        En cours de construction : les espaces restaurant, Super Admin et la marketplace ouvriront
        bloc par bloc.
      </p>
    </main>
  );
}
