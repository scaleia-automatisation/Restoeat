"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Percent } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { analyserMontant, formaterMontant, montantPourSaisie, type Devise } from "@restoeat/shared";
import { Bouton, Modale } from "@/components/ui";
import { cn } from "@/lib/cn";
import { encaisser } from "@/modules/caisse/actions";
import { ListePaiements } from "@/modules/caisse/composants/liste-paiements";
import { lirePaiements, type PaiementCommande } from "@/modules/caisse/paiements";
import { accorderRemise, employesRemise, lireReglagesRemise } from "@/modules/remises/actions";
import { ChoixDeRemise, type RemiseChoisie } from "@/modules/remises/composants/choix-remise";
import type { ReglagesRemise } from "@/modules/remises/requetes";

interface AEncaisser {
  devise: Devise;
  reste: number;
  /** Prix des produits, hors livraison et avant remise. */
  produits: number;
  remise: number;
  /** Libellé de la remise accordée, code promo compris. */
  libelleRemise: string;
  moyens: { id: string; libelle: string; rendu_monnaie: boolean }[];
  /** Ce qui a déjà été encaissé, quand la commande est payée en plusieurs fois. */
  paiements: PaiementCommande[];
}

/** Lu avec les droits du compte ouvert : un appareil appairé n'y a pas accès. */
async function lireAEncaisser(
  supabase: SupabaseClient,
  restaurantId: string,
  commandeId: string,
): Promise<AEncaisser | null> {
  const [restaurant, commande, moyens, paiements] = await Promise.all([
    supabase.from("restaurants").select("devise").eq("id", restaurantId).maybeSingle(),
    supabase
      .from("commandes")
      .select(
        "total, remise, remise_libelle, motif_remise, frais_livraison, montant_paye, montant_rembourse",
      )
      .eq("id", commandeId)
      .maybeSingle(),
    supabase
      .from("moyens_paiement")
      .select("id, libelle, rendu_monnaie")
      .eq("restaurant_id", restaurantId)
      .eq("actif", true)
      .order("position"),
    lirePaiements(supabase, [{ id: commandeId, statutPaiement: "partiellement_payee" }]),
  ]);
  if (!restaurant.data || !commande.data || !moyens.data) return null;
  const { total, remise, montant_paye, montant_rembourse } = commande.data;
  return {
    devise: restaurant.data.devise as Devise,
    produits: total - commande.data.frais_livraison,
    remise,
    libelleRemise: commande.data.remise_libelle ?? commande.data.motif_remise ?? "Remise",
    reste: Math.max(total - remise - (montant_paye - montant_rembourse), 0),
    moyens: moyens.data,
    paiements: paiements?.[commandeId] ?? [],
  };
}

const nouvelleCle = () => `comptoir-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Encaisser sans quitter le comptoir : moyen, somme reçue, monnaie à rendre (R11.22).
 * En plusieurs fois, la fenêtre reste ouverte avec le nouveau reste jusqu'au solde. */
export function EncaisserComptoir({
  commande,
  restaurantId,
  fuseau,
  supabase,
  onFermer,
  onEncaisse,
}: {
  commande: { id: string; numero: string };
  restaurantId: string;
  fuseau: string;
  supabase: SupabaseClient;
  onFermer: () => void;
  /** Après chaque encaissement ; `soldee` quand il ne reste rien à payer. */
  onEncaisse: (soldee: boolean) => void;
}) {
  const [detail, setDetail] = useState<AEncaisser | null>(null);
  const [moyenId, setMoyenId] = useState<string | null>(null);
  const [saisie, setSaisie] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  // Une clé par encaissement : un double appui n'encaisse qu'une fois (R8.7).
  const [cle, setCle] = useState(nouvelleCle);
  // Remises que le compte peut accorder ; `null` : aucune, le bouton n'apparaît pas.
  const [remises, setRemises] = useState<ReglagesRemise | null>(null);
  const [choixOuvert, setChoixOuvert] = useState(false);

  useEffect(() => {
    let annule = false;
    lireReglagesRemise(restaurantId).then(
      (lus) => {
        if (!annule) setRemises(lus);
      },
      () => undefined,
    );
    return () => {
      annule = true;
    };
  }, [restaurantId]);

  useEffect(() => {
    let annule = false;
    void lireAEncaisser(supabase, restaurantId, commande.id).then((lu) => {
      if (annule) return;
      if (!lu) {
        setErreur("Le montant n'a pas pu être chargé. Fermez puis réessayez.");
        return;
      }
      setDetail(lu);
      setSaisie(montantPourSaisie(lu.reste, lu.devise));
    });
    return () => {
      annule = true;
    };
  }, [supabase, restaurantId, commande.id]);

  const moyen = detail?.moyens.find((m) => m.id === moyenId) ?? null;
  const recu = detail ? analyserMontant(saisie, detail.devise) : null;
  const resteraAPayer = detail && recu ? Math.max(detail.reste - recu, 0) : 0;
  const aRendre = detail && moyen?.rendu_monnaie && recu ? recu - detail.reste : 0;

  async function remettre(remise: RemiseChoisie | null) {
    setEnCours(true);
    setErreur(null);
    try {
      const resultat = await accorderRemise(restaurantId, commande.id, remise?.choix ?? null);
      if (resultat.ok) {
        const lu = await lireAEncaisser(supabase, restaurantId, commande.id);
        setChoixOuvert(false);
        if (lu) {
          setDetail(lu);
          setSaisie(montantPourSaisie(lu.reste, lu.devise));
          onEncaisse(lu.reste === 0);
        } else {
          // Le montant affiché n'est plus le bon : on ne laisse pas encaisser dessus.
          setDetail(null);
          setErreur("Remise enregistrée. Fermez puis rouvrez pour voir le nouveau montant.");
        }
      } else {
        setErreur(resultat.message);
      }
    } catch {
      setErreur("Remise non enregistrée. Vérifiez la connexion puis réessayez.");
    }
    setEnCours(false);
  }

  async function valider() {
    if (!moyen || !detail) return;
    setEnCours(true);
    setErreur(null);
    const formulaire = new FormData();
    formulaire.set("moyen", moyen.id);
    formulaire.set("montant", saisie);
    formulaire.set("cle", cle);
    try {
      const resultat = await encaisser(restaurantId, commande.id, null, formulaire);
      if (resultat?.ok) {
        // Si la relecture échoue, l'encaissement est tout de même enregistré : on le déduit ici.
        const lu = (await lireAEncaisser(supabase, restaurantId, commande.id).catch(
          () => null,
        )) ?? {
          ...detail,
          reste: resteraAPayer,
        };
        onEncaisse(lu.reste === 0);
        setDetail(lu);
        setSaisie(montantPourSaisie(lu.reste, lu.devise));
        setMoyenId(null);
        setCle(nouvelleCle());
        setEnCours(false);
        return;
      }
      setErreur(
        resultat?.erreur?.champs?.montant ??
          resultat?.erreur?.message ??
          "Encaissement non enregistré.",
      );
    } catch {
      setErreur("Encaissement non enregistré. Vérifiez la connexion puis réessayez.");
    }
    setEnCours(false);
  }

  return (
    <Modale
      ouverte
      titre={`Encaisser la commande n° ${commande.numero}`}
      onFermer={onFermer}
      actions={
        <>
          <Bouton variante="secondaire" taille="grande" onClick={onFermer}>
            Fermer
          </Bouton>
          <Bouton
            taille="grande"
            enCours={enCours}
            disabled={choixOuvert || !moyen || !recu || detail?.reste === 0}
            onClick={() => void valider()}
          >
            Valider l&apos;encaissement
          </Bouton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {erreur ? (
          <p role="alert" className="rounded-xl bg-danger-doux p-3 text-sm text-danger">
            {erreur}
          </p>
        ) : null}
        {!detail ? (
          erreur ? null : (
            <p role="status" className="text-texte-doux">
              Chargement…
            </p>
          )
        ) : detail.reste === 0 ? (
          <p className="font-semibold text-succes">Cette commande est déjà payée.</p>
        ) : choixOuvert && remises ? (
          <>
            <Bouton
              variante="secondaire"
              className="self-start"
              onClick={() => {
                setErreur(null);
                setChoixOuvert(false);
              }}
            >
              <ArrowLeft className="size-5" aria-hidden />
              Retour au paiement
            </Bouton>
            <ChoixDeRemise
              reglages={remises}
              devise={detail.devise}
              produits={detail.produits}
              chargerEmployes={() => employesRemise(restaurantId)}
              enCours={enCours}
              onChoisir={(remise) => void remettre(remise)}
            />
          </>
        ) : (
          <>
            <p>
              Reste à payer
              <span className="block text-3xl font-bold" data-testid="reste-comptoir">
                {formaterMontant(detail.reste, detail.devise)}
              </span>
            </p>
            {detail.remise > 0 ? (
              <p className="rounded-xl bg-succes-doux px-3 py-2 text-sm font-semibold text-succes">
                {detail.libelleRemise} : − {formaterMontant(detail.remise, detail.devise)}
              </p>
            ) : null}
            {remises ? (
              <div className="flex flex-wrap gap-2">
                <Bouton
                  variante="secondaire"
                  className="h-12 flex-1"
                  disabled={enCours}
                  onClick={() => {
                    setErreur(null);
                    setChoixOuvert(true);
                  }}
                >
                  <Percent className="size-5" aria-hidden />
                  {detail.remise > 0 ? "Changer la remise" : "Remise"}
                </Bouton>
                {detail.remise > 0 ? (
                  <Bouton
                    variante="secondaire"
                    className="h-12"
                    disabled={enCours}
                    onClick={() => void remettre(null)}
                  >
                    Retirer la remise
                  </Bouton>
                ) : null}
              </div>
            ) : null}
            {detail.paiements.length > 0 ? (
              <div className="rounded-xl bg-succes-doux p-3">
                <p className="text-sm font-semibold text-succes">Déjà payé</p>
                <ListePaiements
                  paiements={detail.paiements}
                  devise={detail.devise}
                  fuseau={fuseau}
                />
              </div>
            ) : null}
            <div role="group" aria-label="Moyen de paiement" className="grid grid-cols-2 gap-2">
              {detail.moyens.map((choix) => (
                <button
                  key={choix.id}
                  type="button"
                  aria-pressed={choix.id === moyenId}
                  onClick={() => setMoyenId(choix.id)}
                  className={cn(
                    "min-h-14 rounded-xl border px-3 text-base font-semibold",
                    "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
                    choix.id === moyenId
                      ? "border-marque bg-marque text-sur-marque"
                      : "border-bordure bg-surface hover:bg-surface-relief",
                  )}
                >
                  {choix.libelle}
                </button>
              ))}
            </div>
            {detail.moyens.length === 0 ? (
              <p className="text-texte-doux">Aucun moyen de paiement actif.</p>
            ) : null}
            <label className="flex flex-col gap-1 text-sm font-medium">
              Somme reçue
              <input
                inputMode="decimal"
                value={saisie}
                onChange={(evenement) => setSaisie(evenement.target.value)}
                className="h-14 rounded-xl border border-bordure bg-surface px-4 text-xl font-bold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
              />
            </label>
            {resteraAPayer > 0 ? (
              <p className="text-lg font-bold text-red-600">
                Il restera {formaterMontant(resteraAPayer, detail.devise)} à payer
              </p>
            ) : null}
            {aRendre > 0 ? (
              <p className="text-lg font-bold">
                À rendre : {formaterMontant(aRendre, detail.devise)}
              </p>
            ) : null}
          </>
        )}
      </div>
    </Modale>
  );
}
