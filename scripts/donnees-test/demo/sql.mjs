// Construit le SQL (un seul bloc « do ») qui crée les restaurants de démonstration.
// Chaque action passe par le compte qui la ferait dans l'application (le propriétaire,
// puis le Super Admin de test s'il existe) : les règles de sécurité de la base s'appliquent.
import { cleProduit, produitVedette } from "./restaurants.mjs";

/** Littéral SQL sûr (texte entre apostrophes doublées). */
export function texteSql(valeur) {
  if (valeur === null || valeur === undefined) return "null";
  if (typeof valeur === "number") {
    if (!Number.isFinite(valeur)) throw new Error("Nombre invalide");
    return String(valeur);
  }
  return `'${String(valeur).replace(/'/g, "''")}'`;
}

function tableauTexte(valeurs) {
  return `array[${valeurs.map(texteSql).join(", ")}]::text[]`;
}

function verifierEntier(valeur, nom) {
  if (!Number.isInteger(valeur) || valeur < 0) throw new Error(`${nom} : entier positif attendu`);
  return valeur;
}

function agirEnTantQue(variable, aal = "aal1") {
  return `
  reset role;
  perform set_config('request.jwt.claims',
    json_build_object('sub', ${variable}, 'role', 'authenticated', 'aal', '${aal}')::text, true);
  perform set_config('request.jwt.claim.sub', ${variable}::text, true);
  set local role authenticated;`;
}

function sqlRestaurant(r, position) {
  const vedette = produitVedette(r);
  const lignes = [];
  lignes.push(`
  -- ---------------------------------------------------------------------------
  -- ${r.nom} (${r.ville})
  -- ---------------------------------------------------------------------------
  reset role;
  select id into strict proprio from auth.users where lower(email) = lower(${texteSql(r.proprietaire.email)});`);
  lignes.push(agirEnTantQue("proprio"));
  lignes.push(`
  select id_restaurant into resto from public.creer_restaurant(${texteSql(r.nom)}, ${texteSql(r.ville)},
    ${texteSql(r.pays)}, ${texteSql(r.devise)}, ${texteSql(r.fuseau)});
  update public.restaurants set adresse = ${texteSql(r.adresse)}, telephone = ${texteSql(r.telephone)},
    email_contact = ${texteSql(r.proprietaire.email)}, latitude = ${r.latitude}, longitude = ${r.longitude},
    couleur_principale = ${texteSql(r.couleur)}, logo_chemin = resto || '/profil.jpg',
    couverture_chemin = resto || '/banniere.jpg', presence_marketplace = 'commande',
    description_vitrine = ${texteSql(r.description)}
  where id = resto;
  update public.parametres_restaurants set commandes_programmees_actives = true,
    temps_preparation_defaut_minutes = 20
  where restaurant_id = resto;
  update public.modes_commande set actif = true where restaurant_id = resto;
  update public.modes_commande set frais_livraison = ${verifierEntier(r.livraison.frais, "frais")},
    minimum_commande = ${verifierEntier(r.livraison.minimum, "minimum")}, zone_livraison = ${texteSql(r.livraison.zone)}
  where restaurant_id = resto and mode = 'livraison';
  -- Ouvert tous les jours de 7 h à 23 h 59 (heure locale du restaurant), pour chaque mode.
  insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
  select resto, m.mode, j, '07:00', '23:59'
  from unnest(enum_range(null::public.mode_commande)) as m (mode), generate_series(1, 7) j;
  insert into public.postes_preparation (restaurant_id, nom, couleur, position)
  values (resto, 'Cuisine', ${texteSql(r.couleur)}, 1) returning id into poste;
  insert into public.ecrans (restaurant_id, nom, type) values (resto, 'Écran cuisine', 'preparation')
  returning id into ecran;
  insert into public.affectations_ecrans (restaurant_id, ecran_id, poste_id) values (resto, ecran, poste);
  vedette := null;`);

  r.carte.forEach((categorie, indexCategorie) => {
    lignes.push(`
  insert into public.categories (restaurant_id, nom, position)
  values (resto, ${texteSql(categorie.categorie)}, ${indexCategorie + 1}) returning id into categorie;`);
    categorie.produits.forEach(([nom, description, prix, marque], indexProduit) => {
      const estVedette = marque === "vedette";
      lignes.push(`
  insert into public.produits (restaurant_id, categorie_id, nom, description, prix, tva_sur_place_pdm,
    tva_emporter_pdm, image_chemin, position)
  values (resto, categorie, ${texteSql(nom)}, ${texteSql(description)}, ${verifierEntier(prix, nom)},
    ${verifierEntier(r.tvaPdm, "tva")}, ${r.tvaPdm}, resto || ${texteSql(`/produits/${cleProduit(nom)}.jpg`)},
    ${indexProduit + 1}) returning id into produit;${estVedette ? "\n  vedette := produit;" : ""}`);
    });
  });

  lignes.push(`
  insert into public.produits_postes (restaurant_id, produit_id, poste_id)
  select resto, p.id, poste from public.produits p where p.restaurant_id = resto;
  perform public.definir_cuisines_restaurant(resto,
    array(select id from public.categories_cuisine where slug = any (${tableauTexte(r.cuisines)}) order by position));
  -- Assistant de mise en service : commande de test, puis restaurant mis en service.
  perform public.creer_commande_test(resto);
  perform public.terminer_mise_en_service(resto);
  -- Le restaurateur choisit son produit vedette (« ${vedette.nom} ») pour la bannière « à la une ».
  update public.restaurants set produit_vedette_id = vedette where id = resto;

  -- Bannière de la marketplace : le restaurant à la une (son produit vedette est celui qu'il a choisi).
  reset role;
  insert into public.mises_en_avant (restaurant_id, titre, position, cree_par)
  values (resto, ${texteSql(r.accroche)}, ${position}, admin);

  -- Abonnement payé un an (paiement fictif « TEST ») si le Super Admin de test existe.
  if admin is not null then`);
  lignes.push(agirEnTantQue("admin", "aal2").replace(/\n {2}/g, "\n    "));
  lignes.push(`
    perform public.admin_enregistrer_paiement(resto,
      12 * (select pp.montant_mensuel from public.abonnements a
            join public.prix_plans pp on pp.plan_id = a.plan_id and pp.devise = ${texteSql(r.devise)}
            where a.restaurant_id = resto),
      ${texteSql(r.devise)}, 'virement', 'TEST - démonstration', 12);
  end if;`);
  return lignes.join("");
}

/** Bloc SQL unique de création de toute la démonstration. */
export function sqlCreationDemo(restaurants) {
  return `do $demo$
declare
  proprio uuid;
  admin uuid;
  resto uuid;
  categorie uuid;
  produit uuid;
  vedette uuid;
  poste uuid;
  ecran uuid;
begin
  if exists (select 1 from public.restaurants r join auth.users u on u.id = r.cree_par
             where u.raw_user_meta_data ->> 'demo' = 'true') then
    raise exception 'Des restaurants de démonstration existent déjà : lancez d''abord effacer-demo.sql';
  end if;
  select u.id into admin from auth.users u
  join public.utilisateurs_roles ur on ur.utilisateur_id = u.id and ur.role = 'super_admin'
  where u.raw_user_meta_data ->> 'donnees_test' = 'true' limit 1;
${restaurants.map((r, i) => sqlRestaurant(r, i + 1)).join("\n")}
  reset role;
end
$demo$;
`;
}

/** Contrôle après création : une ligne par restaurant de démonstration. */
export const SQL_BILAN_DEMO = `select coalesce(json_agg(x order by x.nom), '[]'::json) as restaurants from (
  select r.id, r.nom, r.slug, r.ville, r.devise, a.statut as abonnement,
    (select count(*) from public.produits p where p.restaurant_id = r.id) as produits,
    (select p.nom from public.produits p where p.id = r.produit_vedette_id) as vedette,
    u.email as proprietaire
  from public.restaurants r
  join auth.users u on u.id = r.cree_par
  join public.abonnements a on a.restaurant_id = r.id
  where u.raw_user_meta_data ->> 'demo' = 'true') x`;
