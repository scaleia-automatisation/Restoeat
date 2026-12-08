-- =============================================================================
-- Bloc B23 : mise en service guidée (R21).
-- Assistant en 10 étapes, que l'on peut passer et reprendre. La commande de test
-- est marquée « test » : elle passe en cuisine et à l'impression comme une vraie,
-- mais ne s'encaisse pas et reste hors des statistiques et des clôtures.
-- =============================================================================

alter table public.parametres_restaurants
  add column mise_en_service_le timestamptz,
  add column etapes_passees text[] not null default '{}';

-- Une commande de test ne s'encaisse jamais (elle resterait sinon dans les clôtures).
create or replace function prive.refuser_encaissement_test()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.commandes c where c.id = new.commande_id and c.test) then
    raise exception 'Commande de test : elle ne s''encaisse pas' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger paiements_commandes_pas_de_test before insert on public.paiements_commandes
  for each row execute function prive.refuser_encaissement_test();

-- -----------------------------------------------------------------------------
-- État de l'assistant : chaque étape est faite (constat en base) ou passée.
-- -----------------------------------------------------------------------------
create or replace function public.etat_mise_en_service(restaurant uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.parametres_restaurants;
  r public.restaurants;
begin
  if restaurant is null or not prive.a_permission(restaurant, 'parametres.modifier') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  select * into p from public.parametres_restaurants x where x.restaurant_id = restaurant;
  select * into r from public.restaurants x where x.id = restaurant;
  return jsonb_build_object(
    'terminee_le', p.mise_en_service_le,
    'passees', to_jsonb(p.etapes_passees),
    'faites', jsonb_build_object(
      'restaurant', true,
      'formule', exists (select 1 from public.abonnements a where a.restaurant_id = restaurant
                         and a.statut = 'actif'),
      'produits', exists (select 1 from public.produits x where x.restaurant_id = restaurant
                          and x.actif and x.archive_le is null),
      'horaires', exists (select 1 from public.horaires_restaurants h where h.restaurant_id = restaurant),
      'paiements', exists (select 1 from public.moyens_paiement m where m.restaurant_id = restaurant and m.actif),
      'imprimantes', exists (select 1 from public.imprimantes i where i.restaurant_id = restaurant),
      'ecrans', exists (select 1 from public.ecrans e where e.restaurant_id = restaurant),
      'fonctionnalites', r.presence_marketplace <> 'aucune'
        or exists (select 1 from public.modes_commande m where m.restaurant_id = restaurant and m.actif
                   and m.mode in ('click_collect', 'livraison')),
      'commande_test', exists (select 1 from public.commandes c where c.restaurant_id = restaurant and c.test),
      'mise_en_service', p.mise_en_service_le is not null));
end;
$$;

-- Passer une étape (on pourra y revenir) ou la reprendre.
create or replace function public.passer_etape_mise_en_service(restaurant uuid, etape text, passee boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if restaurant is null or not prive.a_permission(restaurant, 'parametres.modifier') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if etape not in ('formule', 'produits', 'horaires', 'paiements', 'imprimantes', 'ecrans',
                   'fonctionnalites', 'commande_test') then
    raise exception 'Étape inconnue' using errcode = '22023';
  end if;
  update public.parametres_restaurants set etapes_passees = case
      when coalesce(passee, true) then array(select distinct unnest(etapes_passees || etape) order by 1)
      else array_remove(etapes_passees, etape) end
  where restaurant_id = restaurant;
end;
$$;

-- Commande de test : le premier produit actif, sur place (ou à emporter), marquée « test ».
create or replace function public.creer_commande_test(restaurant uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  produit uuid;
  mode_choisi public.mode_commande;
  resultat record;
begin
  if restaurant is null or not prive.a_permission(restaurant, 'parametres.modifier') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  select x.id into produit from public.produits x
  where x.restaurant_id = restaurant and x.actif and x.archive_le is null
  order by x.position, x.cree_le limit 1;
  if produit is null then
    raise exception 'Ajoutez d''abord un produit à votre carte' using errcode = '22023';
  end if;
  select m.mode into mode_choisi from public.modes_commande m
  where m.restaurant_id = restaurant and m.actif and m.mode in ('sur_place', 'emporter')
  order by m.mode = 'sur_place' desc limit 1;
  if mode_choisi is null then
    raise exception 'Activez le sur place ou la vente à emporter' using errcode = '22023';
  end if;
  select * into resultat from prive.enregistrer_commande(restaurant, jsonb_build_object(
    'cle', 'test:' || gen_random_uuid(), 'mode', mode_choisi,
    'client', jsonb_build_object('prenom', 'Test'),
    'instructions', 'COMMANDE DE TEST : ne pas préparer',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', produit, 'quantite', 1))), 'caisse');
  update public.commandes set test = true where id = resultat.id;
  return jsonb_build_object('id', resultat.id, 'numero', resultat.numero);
end;
$$;

-- Mise en service : les commandes de test encore ouvertes sont annulées.
create or replace function public.terminer_mise_en_service(restaurant uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if restaurant is null or not prive.a_permission(restaurant, 'parametres.modifier') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  update public.commandes set statut = 'annulee', annulee_le = now(), motif_annulation = 'Commande de test'
  where restaurant_id = restaurant and test and statut <> 'annulee'
    and statut not in ('servie', 'recuperee');
  update public.parametres_restaurants set mise_en_service_le = coalesce(mise_en_service_le, now())
  where restaurant_id = restaurant;
  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, action, cible_table, cible_id)
  values (restaurant, (select auth.uid()), 'utilisateur', 'restaurant.mis_en_service', 'restaurants', restaurant);
end;
$$;

revoke execute on function public.etat_mise_en_service(uuid), public.passer_etape_mise_en_service(uuid, text, boolean),
  public.creer_commande_test(uuid), public.terminer_mise_en_service(uuid) from public, anon;
grant execute on function public.etat_mise_en_service(uuid), public.passer_etape_mise_en_service(uuid, text, boolean),
  public.creer_commande_test(uuid), public.terminer_mise_en_service(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Les commandes de test restent hors des statistiques (B21, B22).
-- -----------------------------------------------------------------------------
create or replace function public.statistiques_restaurant(restaurant uuid, debut date, fin date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  avancees boolean;
  r record;
  resultat jsonb;
begin
  if restaurant is null or not prive.a_permission(restaurant, 'statistiques.voir') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if debut is null or fin is null or fin < debut or fin - debut > 400 then
    raise exception 'Période invalide' using errcode = '22023';
  end if;
  avancees := prive.fonctionnalite_active(restaurant, 'statistiques_avancees');
  select re.fuseau_horaire, re.heure_debut_journee into r from public.restaurants re where re.id = restaurant;

  with cmd as (
    select c.* from public.commandes c
    where c.restaurant_id = restaurant and c.jour_service between debut and fin and not c.test
  ),
  valides as (select * from cmd where statut <> 'annulee'),
  lignes as (
    select l.nom_produit, l.produit_id, sum(l.quantite) as quantite, sum(l.quantite * l.prix_unitaire) as montant
    from public.lignes_commande l join valides v on v.id = l.commande_id
    where l.restaurant_id = restaurant and l.statut <> 'annulee'
    group by l.nom_produit, l.produit_id
  )
  select jsonb_build_object(
    'avancees', avancees,
    'chiffre_affaires', coalesce((select sum(total) from valides), 0),
    'commandes', (select count(*) from valides),
    'panier_moyen', coalesce((select round(avg(total)) from valides), 0),
    'meilleurs_produits', coalesce((select jsonb_agg(jsonb_build_object('nom', x.nom_produit,
                            'quantite', x.quantite, 'montant', x.montant) order by x.quantite desc, x.montant desc)
                          from (select * from lignes order by quantite desc, montant desc limit 10) x), '[]'::jsonb),
    'modes', coalesce((select jsonb_agg(jsonb_build_object('mode', x.mode, 'commandes', x.n, 'montant', x.m)
                         order by x.n desc)
                       from (select mode, count(*) n, sum(total) m from valides group by mode) x), '[]'::jsonb),
    'origines', coalesce((select jsonb_agg(jsonb_build_object('origine', x.origine, 'commandes', x.n, 'montant', x.m)
                           order by x.n desc)
                         from (select origine, count(*) n, sum(total) m from valides group by origine) x), '[]'::jsonb)
  ) into resultat;

  if avancees then
    with cmd as (
      select c.* from public.commandes c
      where c.restaurant_id = restaurant and c.jour_service between debut and fin and not c.test
    ),
    valides as (select * from cmd where statut <> 'annulee'),
    lignes as (
      select l.nom_produit, sum(l.quantite) as quantite, sum(l.quantite * l.prix_unitaire) as montant
      from public.lignes_commande l join valides v on v.id = l.commande_id
      where l.restaurant_id = restaurant and l.statut <> 'annulee'
      group by l.nom_produit
    ),
    paiements as (
      select e.moyen_paiement_id, e.montant from public.encaissements e
      where e.restaurant_id = restaurant
        and e.enregistre_le >= ((debut + r.heure_debut_journee) at time zone r.fuseau_horaire)
        and e.enregistre_le < ((fin + 1 + r.heure_debut_journee) at time zone r.fuseau_horaire)
    )
    select resultat || jsonb_build_object(
      'moins_vendus', coalesce((select jsonb_agg(jsonb_build_object('nom', x.nom_produit,
                         'quantite', x.quantite, 'montant', x.montant) order by x.quantite, x.montant)
                       from (select * from lignes order by quantite, montant limit 5) x), '[]'::jsonb),
      'annulees', jsonb_build_object('commandes', (select count(*) from cmd where statut = 'annulee'),
                                     'montant', coalesce((select sum(total) from cmd where statut = 'annulee'), 0)),
      'paiements_partiels', (select count(*) from valides where statut_paiement = 'partiellement_payee'),
      'reste_a_encaisser', coalesce((select sum(greatest(total - montant_paye, 0)) from valides
                                     where statut_paiement in ('non_payee', 'partiellement_payee')), 0),
      'temps_preparation_minutes', (select round(avg(extract(epoch from (prete_le - cree_le)) / 60))
                                    from valides where prete_le is not null and prete_le > cree_le
                                      and programmee_pour is null),
      'moyens_paiement', coalesce((select jsonb_agg(jsonb_build_object('moyen', m.libelle, 'montant', x.total,
                                     'operations', x.n) order by x.total desc)
                                   from (select moyen_paiement_id, sum(montant) total, count(*) n
                                         from paiements group by moyen_paiement_id) x
                                   join public.moyens_paiement m on m.id = x.moyen_paiement_id), '[]'::jsonb),
      'par_jour', coalesce((select jsonb_agg(jsonb_build_object('jour', g::date,
                              'commandes', (select count(*) from valides v where v.jour_service = g::date),
                              'chiffre_affaires', coalesce((select sum(v.total) from valides v
                                                            where v.jour_service = g::date), 0)) order by g)
                            from generate_series(debut, fin, interval '1 day') g), '[]'::jsonb)
    ) into resultat;
  end if;
  return resultat;
end;
$$;

create or replace function public.export_commandes(restaurant uuid, debut date, fin date)
returns table (jour_service date, numero integer, cree_le timestamptz, mode public.mode_commande,
  origine public.origine_commande, statut public.statut_commande, statut_paiement public.statut_paiement,
  client text, emplacement text, total integer, montant_paye integer, articles bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if restaurant is null or not prive.a_permission(restaurant, 'statistiques.voir') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if not prive.fonctionnalite_active(restaurant, 'statistiques_avancees') then
    raise exception 'L''export CSV est réservé à la formule Premium' using errcode = '42501';
  end if;
  if debut is null or fin is null or fin < debut or fin - debut > 400 then
    raise exception 'Période invalide' using errcode = '22023';
  end if;
  return query
  select c.jour_service, c.numero, c.cree_le, c.mode, c.origine, c.statut, c.statut_paiement,
    nullif(concat_ws(' ', c.prenom_client, c.nom_client), ''), c.emplacement, c.total, c.montant_paye,
    (select coalesce(sum(l.quantite), 0) from public.lignes_commande l
     where l.commande_id = c.id and l.statut <> 'annulee')
  from public.commandes c
  where c.restaurant_id = restaurant and c.jour_service between debut and fin and not c.test
  order by c.jour_service, c.numero
  limit 50000;
end;
$$;

create or replace function public.admin_statistiques_periode(debut date, fin date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not prive.est_super_admin() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if debut is null or fin is null or fin < debut or fin - debut > 400 then
    raise exception 'Période invalide' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'nouveaux_restaurants', (select count(*) from public.restaurants r
                             where r.cree_le::date between debut and fin),
    'restaurants_actifs', (select count(distinct c.restaurant_id) from public.commandes c
                           where c.jour_service between debut and fin and not c.test),
    'par_devise', coalesce((select jsonb_agg(jsonb_build_object('devise', x.devise, 'commandes', x.n,
                              'chiffre_affaires', x.total) order by x.n desc)
                            from (select r.devise, count(*) n, sum(c.total) total
                                  from public.commandes c join public.restaurants r on r.id = c.restaurant_id
                                  where c.jour_service between debut and fin and not c.test and c.statut <> 'annulee'
                                  group by r.devise) x), '[]'::jsonb),
    'origines', coalesce((select jsonb_agg(jsonb_build_object('origine', x.origine, 'commandes', x.n)
                            order by x.n desc)
                          from (select c.origine, count(*) n from public.commandes c
                                where c.jour_service between debut and fin and not c.test and c.statut <> 'annulee'
                                group by c.origine) x), '[]'::jsonb),
    'meilleurs_restaurants', coalesce((select jsonb_agg(jsonb_build_object('nom', x.nom, 'slug', x.slug,
                                         'devise', x.devise, 'commandes', x.n, 'chiffre_affaires', x.total)
                                         order by x.n desc)
                                       from (select r.nom, r.slug, r.devise, count(*) n, sum(c.total) total
                                             from public.commandes c join public.restaurants r on r.id = c.restaurant_id
                                             where c.jour_service between debut and fin and not c.test and c.statut <> 'annulee'
                                             group by r.id order by count(*) desc limit 10) x), '[]'::jsonb));
end;
$$;

create or replace function public.fichier_clients(restaurant uuid, recherche text default null,
  limite integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  texte text := nullif(lower(btrim(coalesce(recherche, ''))), '');
  chiffres text := nullif(regexp_replace(coalesce(recherche, ''), '[^0-9]', '', 'g'), '');
begin
  perform prive.verifier_clients(restaurant);
  return coalesce((
    select jsonb_agg(x.ligne order by x.derniere desc nulls last, x.cree_le desc)
    from (
      select cl.cree_le, t.derniere, jsonb_build_object(
        'id', cl.id, 'prenom', cl.prenom, 'nom', cl.nom, 'telephone', cl.telephone, 'email', cl.email,
        'consentement_marketing', cl.consentement_marketing, 'anonymise', cl.anonymise_le is not null,
        'commandes', coalesce(t.nombre, 0), 'total', coalesce(t.total, 0), 'derniere_commande', t.derniere) as ligne
      from public.clients cl
      left join lateral (
        select count(*) as nombre, sum(c.total) as total, max(c.cree_le) as derniere
        from public.commandes c where c.client_id = cl.id and c.statut <> 'annulee' and not c.test
      ) t on true
      where cl.restaurant_id = restaurant
        and (texte is null
             or lower(concat_ws(' ', cl.prenom, cl.nom)) like '%' || texte || '%'
             or lower(concat_ws(' ', cl.nom, cl.prenom)) like '%' || texte || '%'
             or (chiffres is not null and char_length(chiffres) >= 3
                 and regexp_replace(coalesce(cl.telephone, ''), '[^0-9]', '', 'g') like '%' || chiffres || '%'))
      order by t.derniere desc nulls last, cl.cree_le desc
      limit least(greatest(coalesce(limite, 100), 1), 500)
    ) x), '[]'::jsonb);
end;
$$;

create or replace function public.comparaison_organisation(organisation uuid, debut date, fin date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform prive.verifier_organisation(organisation);
  if debut is null or fin is null or fin < debut or fin - debut > 400 then
    raise exception 'Période invalide' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('restaurant', r.nom, 'slug', r.slug, 'devise', r.devise,
      'commandes', coalesce(t.n, 0), 'chiffre_affaires', coalesce(t.total, 0),
      'panier_moyen', coalesce(t.moyen, 0), 'annulees', coalesce(t.annulees, 0))
      order by coalesce(t.total, 0) desc, r.nom)
    from public.restaurants r
    left join lateral (
      select count(*) filter (where c.statut <> 'annulee') as n,
             sum(c.total) filter (where c.statut <> 'annulee') as total,
             round(avg(c.total) filter (where c.statut <> 'annulee')) as moyen,
             count(*) filter (where c.statut = 'annulee') as annulees
      from public.commandes c where c.restaurant_id = r.id and c.jour_service between debut and fin and not c.test
    ) t on true
    where r.organisation_id = organisation and r.statut <> 'resilie'), '[]'::jsonb);
end;
$$;
