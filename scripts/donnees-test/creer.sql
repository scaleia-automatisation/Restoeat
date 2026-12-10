-- =============================================================================
-- Données de TEST (à ne jamais lancer sur la production du vrai lancement).
-- Lancé par scripts/donnees-test/creer.mjs, qui crée d'abord les comptes de connexion
-- et ajoute en tête de ce fichier la table temporaire codes_test (codes employés).
--
-- Tout ce qui est créé ici est reconnaissable :
--   - comptes : e-mail en @test.restoeat.local, ou identifiant commençant par « test- » ;
--     leurs métadonnées portent "donnees_test": true ;
--   - restaurants : nom commençant par « [TEST] ».
-- Pour tout effacer : scripts/donnees-test/effacer.sql.
--
-- Chaque action passe par le compte qui la ferait dans l'application (propriétaire,
-- caissier, Super Admin...) : les règles de sécurité de la base sont donc appliquées
-- et vérifiées au passage. Seuls les liens employé ↔ restaurant et les rôles de
-- plateforme sont écrits directement, comme le fait l'application côté serveur.
-- =============================================================================

-- La table des codes doit avoir été préparée par le script (une ligne par employé).
do $$
begin
  if to_regclass('pg_temp.codes_test') is null then
    raise exception 'Lancez ce fichier avec scripts/donnees-test/creer.mjs (codes employés manquants)';
  end if;
  if exists (select 1 from public.restaurants where nom like '[TEST]%') then
    raise exception 'Des restaurants [TEST] existent déjà : lancez d''abord scripts/donnees-test/effacer.sql';
  end if;
end $$;

create temporary table ids (cle text primary key, valeur uuid not null);
grant select, insert on ids to authenticated;
grant select on codes_test to authenticated;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable as $$
  select valeur from pg_temp.ids where cle = cle_cherchee $$;
create function pg_temp.code(cle_cherchee text) returns text language sql stable as $$
  select code from pg_temp.codes_test where cle = cle_cherchee $$;
create function pg_temp.agir_en_tant_que(utilisateur text, aal text default 'aal1') returns void
language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.id(utilisateur), 'role', 'authenticated', 'aal', aal)::text, true),
    set_config('request.jwt.claim.sub', pg_temp.id(utilisateur)::text, true) $$;
grant execute on function pg_temp.id(text), pg_temp.code(text), pg_temp.agir_en_tant_que(text, text)
  to authenticated;

-- Comptes créés juste avant par le script (tous doivent exister).
insert into ids (cle, valeur)
select c.cle, u.id
from (values
  ('admin', 'admin@test.restoeat.local'),
  ('proprietaire', 'proprietaire@test.restoeat.local'),
  ('gerant', 'gerant@test.restoeat.local'),
  ('responsable', 'responsable@test.restoeat.local'),
  ('carte', 'carte@test.restoeat.local'),
  ('caisse', 'test-caisse@employes.restoeat.local'),
  ('serveur', 'test-serveur@employes.restoeat.local'),
  ('cuisine', 'test-cuisine@employes.restoeat.local'),
  ('proprietaire2', 'proprietaire2@test.restoeat.local'),
  ('client', 'client@test.restoeat.local')
) as c (cle, email)
join auth.users u on lower(u.email) = c.email;

do $$
begin
  if (select count(*) from pg_temp.ids) <> 10 then
    raise exception 'Il manque des comptes de test (% sur 10)', (select count(*) from pg_temp.ids);
  end if;
end $$;

-- Identifiants des employés sans e-mail, et rôle Super Admin (comme le fait l'application).
update public.utilisateurs set identifiant = 'test-caisse' where id = pg_temp.id('caisse');
update public.utilisateurs set identifiant = 'test-serveur' where id = pg_temp.id('serveur');
update public.utilisateurs set identifiant = 'test-cuisine' where id = pg_temp.id('cuisine');
insert into public.utilisateurs_roles (utilisateur_id, role) values (pg_temp.id('admin'), 'super_admin');

-- =============================================================================
-- Restaurant 1 : [TEST] Le Bistrot Démo (Premium, tout configuré)
-- =============================================================================
set role authenticated;
select pg_temp.agir_en_tant_que('proprietaire');
insert into pg_temp.ids select 'bistrot', id_restaurant
from public.creer_restaurant('[TEST] Le Bistrot Démo', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');

update public.restaurants set
  adresse = 'Rue de l''Exemple, Plateau', code_postal = null, telephone = '+221 00 000 00 00',
  email_contact = 'proprietaire@test.restoeat.local', raison_sociale = 'Bistrot Démo (TEST)',
  latitude = 14.6928, longitude = -17.4467
where id = pg_temp.id('bistrot');

update public.parametres_restaurants set
  mode_sortie_commandes = 'impression_et_affichage', tables_actives = true, chevalets_actifs = true,
  commandes_programmees_actives = true, temps_preparation_defaut_minutes = 15
where restaurant_id = pg_temp.id('bistrot');

-- Modes de commande : tous actifs pour pouvoir tout tester.
update public.modes_commande set actif = true where restaurant_id = pg_temp.id('bistrot');
update public.modes_commande set frais_livraison = 1000, minimum_commande = 5000, rayon_livraison_km = 5,
  zone_livraison = 'Dakar Plateau (TEST)'
where restaurant_id = pg_temp.id('bistrot') and mode = 'livraison';

-- Horaires : ouvert tous les jours, toute la journée, pour chaque mode (tests à toute heure).
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select pg_temp.id('bistrot'), m.mode, j, '00:00', '23:59'
from unnest(enum_range(null::public.mode_commande)) as m (mode), generate_series(1, 7) j;

-- Carte (l'application ne fixe pas les identifiants : on les récupère à la création).
with cree as (
  insert into public.categories (restaurant_id, nom, position) values
    (pg_temp.id('bistrot'), 'Entrées', 1), (pg_temp.id('bistrot'), 'Plats', 2),
    (pg_temp.id('bistrot'), 'Desserts', 3), (pg_temp.id('bistrot'), 'Boissons', 4)
  returning id, nom)
insert into pg_temp.ids select 'cat_' || lower(left(nom, 4)), id from cree;

with p (cle, categorie, nom, description, prix, allergenes, etiquette, position) as (values
  ('p_salade', 'cat_entr', 'Salade César', 'Poulet, parmesan, croûtons', 3000, array['gluten', 'lait', 'œufs'], false, 1),
  ('p_soupe', 'cat_entr', 'Soupe du jour', null, 2000, '{}'::text[], false, 2),
  ('p_burger', 'cat_plat', 'Burger maison', 'Bœuf, cheddar, frites', 4500, array['gluten', 'lait'], true, 1),
  ('p_poulet', 'cat_plat', 'Poulet rôti', 'Avec légumes de saison', 4000, '{}', true, 2),
  ('p_pates', 'cat_plat', 'Pâtes au pesto', 'Plat végétarien', 3500, array['gluten', 'fruits à coque'], true, 3),
  ('p_tiramisu', 'cat_dess', 'Tiramisu', null, 2000, array['lait', 'œufs'], false, 1),
  ('p_fondant', 'cat_dess', 'Fondant au chocolat', null, 2500, array['lait', 'œufs', 'gluten'], false, 2),
  ('p_soda', 'cat_bois', 'Soda', null, 1000, '{}', false, 1),
  ('p_eau', 'cat_bois', 'Eau minérale', null, 500, '{}', false, 2),
  ('p_cafe', 'cat_bois', 'Café', null, 500, '{}', false, 3)),
cree as (
  insert into public.produits (restaurant_id, categorie_id, nom, description, prix,
    tva_sur_place_pdm, tva_emporter_pdm, allergenes, imprime_etiquette, position)
  select pg_temp.id('bistrot'), pg_temp.id(categorie), nom, description, prix, 1800, 1800, allergenes,
    etiquette, position
  from p
  returning id, nom)
insert into pg_temp.ids select p.cle, cree.id from cree join p using (nom);

-- Variantes (tailles) et étapes de composition.
insert into public.variantes_produits (restaurant_id, produit_id, nom, prix, position) values
  (pg_temp.id('bistrot'), pg_temp.id('p_soda'), '33 cl', 1000, 1),
  (pg_temp.id('bistrot'), pg_temp.id('p_soda'), '50 cl', 1500, 2),
  (pg_temp.id('bistrot'), pg_temp.id('p_eau'), '50 cl', 500, 1),
  (pg_temp.id('bistrot'), pg_temp.id('p_eau'), '1,5 L', 1000, 2);

insert into pg_temp.ids values ('etape_cuisson', gen_random_uuid()), ('etape_supplements', gen_random_uuid());
insert into public.etapes_composition (id, restaurant_id, produit_id, type, titre, obligatoire,
  choix_min, choix_max, position) values
  (pg_temp.id('etape_cuisson'), pg_temp.id('bistrot'), pg_temp.id('p_burger'), 'composition', 'Cuisson',
   true, 1, 1, 1),
  (pg_temp.id('etape_supplements'), pg_temp.id('bistrot'), pg_temp.id('p_burger'), 'supplements',
   'Suppléments', false, 0, 3, 2);
insert into public.choix_composition (restaurant_id, etape_id, nom, prix_supplement, position) values
  (pg_temp.id('bistrot'), pg_temp.id('etape_cuisson'), 'Saignant', 0, 1),
  (pg_temp.id('bistrot'), pg_temp.id('etape_cuisson'), 'À point', 0, 2),
  (pg_temp.id('bistrot'), pg_temp.id('etape_cuisson'), 'Bien cuit', 0, 3),
  (pg_temp.id('bistrot'), pg_temp.id('etape_supplements'), 'Bacon', 500, 1),
  (pg_temp.id('bistrot'), pg_temp.id('etape_supplements'), 'Œuf', 300, 2),
  (pg_temp.id('bistrot'), pg_temp.id('etape_supplements'), 'Double cheddar', 500, 3);

-- Postes de préparation et écrans.
with cree as (
  insert into public.postes_preparation (restaurant_id, nom, couleur, position) values
    (pg_temp.id('bistrot'), 'Cuisine', '#dc2626', 1), (pg_temp.id('bistrot'), 'Bar', '#2563eb', 2)
  returning id, nom)
insert into pg_temp.ids select 'poste_' || lower(nom), id from cree;
insert into public.produits_postes (restaurant_id, produit_id, poste_id)
select pg_temp.id('bistrot'), p.id,
  case when p.categorie_id = pg_temp.id('cat_bois') then pg_temp.id('poste_bar')
       else pg_temp.id('poste_cuisine') end
from public.produits p where p.restaurant_id = pg_temp.id('bistrot');

with cree as (
  insert into public.ecrans (restaurant_id, nom, type) values
    (pg_temp.id('bistrot'), 'Écran cuisine', 'preparation'),
    (pg_temp.id('bistrot'), 'Écran bar', 'preparation'),
    (pg_temp.id('bistrot'), 'Écran comptoir', 'comptoir'),
    (pg_temp.id('bistrot'), 'Écran salle (clients)', 'statut_client'),
    (pg_temp.id('bistrot'), 'Toutes les commandes', 'toutes_commandes')
  returning id, nom)
insert into pg_temp.ids select case nom when 'Écran cuisine' then 'ecran_cuisine' else 'ecran_bar' end, id
from cree where nom in ('Écran cuisine', 'Écran bar');
insert into public.affectations_ecrans (restaurant_id, ecran_id, poste_id) values
  (pg_temp.id('bistrot'), pg_temp.id('ecran_cuisine'), pg_temp.id('poste_cuisine')),
  (pg_temp.id('bistrot'), pg_temp.id('ecran_bar'), pg_temp.id('poste_bar'));

-- Salle : tables, chevalets et caisse.
insert into public.tables_restaurant (restaurant_id, nom, places, zone)
select pg_temp.id('bistrot'), n::text, case when n <= 4 then 2 else 4 end,
  case when n <= 6 then 'Salle' else 'Terrasse' end
from generate_series(1, 8) n;
insert into public.chevalets (restaurant_id, numero)
select pg_temp.id('bistrot'), n from generate_series(1, 10) n;
insert into public.caisses (restaurant_id, nom, fond_defaut)
values (pg_temp.id('bistrot'), 'Caisse principale', 20000);

-- Imprimantes (adresses fictives : les impressions resteront « en erreur » sans vraie imprimante).
with cree as (
  insert into public.imprimantes (restaurant_id, nom, usage, connexion, adresse_ip, largeur_mm, langage) values
    (pg_temp.id('bistrot'), 'Imprimante caisse (TEST)', 'ticket', 'reseau', '192.168.1.50', 80, 'escpos'),
    (pg_temp.id('bistrot'), 'Imprimante cuisine (TEST)', 'ticket', 'reseau', '192.168.1.51', 80, 'escpos'),
    (pg_temp.id('bistrot'), 'Étiquettes (TEST)', 'etiquette', 'reseau', '192.168.1.52', 58, 'tspl')
  returning id, nom)
insert into pg_temp.ids select case when nom like 'Imprimante caisse%' then 'imp_caisse'
  when nom like 'Imprimante cuisine%' then 'imp_cuisine' else 'imp_etiquettes' end, id from cree;
insert into public.regles_impression (restaurant_id, imprimante_id, document, declencheur, poste_id) values
  (pg_temp.id('bistrot'), pg_temp.id('imp_caisse'), 'ticket_client', 'commande_payee', null),
  (pg_temp.id('bistrot'), pg_temp.id('imp_cuisine'), 'ticket_preparation', 'commande_validee',
   pg_temp.id('poste_cuisine')),
  (pg_temp.id('bistrot'), pg_temp.id('imp_etiquettes'), 'etiquette', 'commande_validee', null);

-- Vitrine et commande en ligne sur la marketplace.
update public.restaurants set presence_marketplace = 'commande',
  description_vitrine = 'Restaurant de démonstration pour les tests Eatresto. Ne pas commander pour de vrai.'
where id = pg_temp.id('bistrot');
select public.definir_cuisines_restaurant(pg_temp.id('bistrot'),
  array(select id from public.categories_cuisine order by position, nom limit 2));

-- =============================================================================
-- Équipe du Bistrot : un compte par rôle, chacun avec son code employé.
-- =============================================================================
reset role;
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('bistrot'), pg_temp.id(e.cle), r.id
from (values ('gerant', 'administrateur_restaurant'), ('responsable', 'responsable'),
             ('carte', 'gestionnaire_carte'), ('caisse', 'caissier'), ('serveur', 'serveur'),
             ('cuisine', 'cuisinier')) as e (cle, role)
join public.roles r on r.code = e.role and r.restaurant_id is null;

set role authenticated;
select pg_temp.agir_en_tant_que('proprietaire');
select public.attribuer_code_employe(e.id, pg_temp.code(c.cle))
from pg_temp.ids c
join public.employes e on e.utilisateur_id = c.valeur and e.restaurant_id = pg_temp.id('bistrot')
where c.cle in ('proprietaire', 'gerant', 'responsable', 'carte', 'caisse', 'serveur', 'cuisine');

-- Commande de test de l'assistant, puis mise en service.
select public.creer_commande_test(pg_temp.id('bistrot'));
select public.terminer_mise_en_service(pg_temp.id('bistrot'));

-- Trois commandes prises à la caisse par le caissier, pour voir les écrans et la caisse vivre.
select pg_temp.agir_en_tant_que('caisse');
select public.creer_commande(pg_temp.id('bistrot'), jsonb_build_object(
  'cle', 'test:' || gen_random_uuid(), 'mode', 'sur_place',
  'table_id', (select id from public.tables_restaurant where restaurant_id = pg_temp.id('bistrot')
               and nom = '2'),
  'lignes', jsonb_build_array(
    jsonb_build_object('produit_id', pg_temp.id('p_burger'), 'quantite', 2, 'options', jsonb_build_array(
      jsonb_build_object('choix_id', (select id from public.choix_composition
                                      where etape_id = pg_temp.id('etape_cuisson') and nom = 'À point'),
                         'quantite', 1))),
    jsonb_build_object('produit_id', pg_temp.id('p_soda'), 'quantite', 2,
      'variante_id', (select id from public.variantes_produits
                      where produit_id = pg_temp.id('p_soda') and nom = '33 cl')))));
select public.creer_commande(pg_temp.id('bistrot'), jsonb_build_object(
  'cle', 'test:' || gen_random_uuid(), 'mode', 'emporter', 'client', jsonb_build_object('prenom', 'Léa'),
  'lignes', jsonb_build_array(
    jsonb_build_object('produit_id', pg_temp.id('p_pates'), 'quantite', 1),
    jsonb_build_object('produit_id', pg_temp.id('p_tiramisu'), 'quantite', 1))));
select public.creer_commande(pg_temp.id('bistrot'), jsonb_build_object(
  'cle', 'test:' || gen_random_uuid(), 'mode', 'sur_place',
  'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('p_cafe'), 'quantite', 3))));

-- =============================================================================
-- Restaurant 2 : [TEST] Pizzeria Essai (formule Essentielle, mise en service à faire)
-- Sert à tester l'assistant de mise en service, les limites de la formule
-- Essentielle et le cloisonnement entre restaurants.
-- =============================================================================
select pg_temp.agir_en_tant_que('proprietaire2');
insert into pg_temp.ids select 'pizzeria', id_restaurant
from public.creer_restaurant('[TEST] Pizzeria Essai', 'Abidjan', 'CI', 'XOF', 'Africa/Abidjan');
with cree as (
  insert into public.categories (restaurant_id, nom, position) values (pg_temp.id('pizzeria'), 'Pizzas', 1)
  returning id)
insert into pg_temp.ids select 'cat_pizzas', id from cree;
insert into public.produits (restaurant_id, categorie_id, nom, prix, tva_sur_place_pdm, tva_emporter_pdm, position)
values (pg_temp.id('pizzeria'), pg_temp.id('cat_pizzas'), 'Margherita', 5000, 1800, 1800, 1),
       (pg_temp.id('pizzeria'), pg_temp.id('cat_pizzas'), 'Reine', 6000, 1800, 1800, 2),
       (pg_temp.id('pizzeria'), pg_temp.id('cat_pizzas'), 'Quatre fromages', 6500, 1800, 1800, 3);

-- Le Super Admin (double authentification validée) passe la Pizzeria en Essentielle.
select pg_temp.agir_en_tant_que('admin', 'aal2');
select public.admin_changer_formule(pg_temp.id('pizzeria'), 'essentielle');
-- Paiements fictifs de 3 mois (virement « TEST ») : les abonnements passent « actifs » et la page
-- des revenus du Super Admin a des chiffres. Ils disparaissent avec effacer.sql.
select public.admin_enregistrer_paiement(pg_temp.id('bistrot'), 3 * 39900, 'XOF', 'virement',
  'TEST - paiement fictif', 3);
select public.admin_enregistrer_paiement(pg_temp.id('pizzeria'), 3 * 24900, 'XOF', 'virement',
  'TEST - paiement fictif', 3);

reset role;

-- Contrôle final : ce qui a été créé.
select r.nom as restaurant, p.code as formule, a.statut as abonnement,
  (select count(*) from public.produits x where x.restaurant_id = r.id) as produits,
  (select count(*) from public.employes x where x.restaurant_id = r.id) as employes,
  (select count(*) from public.commandes x where x.restaurant_id = r.id) as commandes
from public.restaurants r
join public.abonnements a on a.restaurant_id = r.id
join public.plans_tarifaires p on p.id = a.plan_id
where r.nom like '[TEST]%'
order by r.nom;
