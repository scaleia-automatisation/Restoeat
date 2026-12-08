-- =============================================================================
-- Bloc B21 : fichier clients et statistiques.
-- Règles R16 (clients) et R19 (statistiques) de docs/BUSINESS_RULES.md.
-- Les lectures passent par des fonctions qui vérifient la permission
-- (« clients.gerer », « statistiques.voir ») et la formule (statistiques avancées).
-- =============================================================================

alter table public.clients add column anonymise_le timestamptz;
create index clients_restaurant_nom on public.clients (restaurant_id, lower(coalesce(nom, '')), lower(coalesce(prenom, '')));
create index commandes_client on public.commandes (client_id, cree_le desc) where client_id is not null;
create index commandes_restaurant_jour on public.commandes (restaurant_id, jour_service);

-- -----------------------------------------------------------------------------
-- Fichier clients (R16.1, R16.2)
-- -----------------------------------------------------------------------------
create or replace function prive.verifier_clients(restaurant uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if restaurant is null or not prive.a_permission(restaurant, 'clients.gerer') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function prive.verifier_clients(uuid) from public;

-- Liste avec totaux ; recherche par nom, prénom ou téléphone (chiffres seuls comparés).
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
        from public.commandes c where c.client_id = cl.id and c.statut <> 'annulee'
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

-- Fiche complète : coordonnées, totaux, historique (R16.2). Sert aussi à l'export (R16.3).
create or replace function public.fiche_client(client uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  cl public.clients;
begin
  select * into cl from public.clients x where x.id = client;
  perform prive.verifier_clients(cl.restaurant_id);
  return jsonb_build_object(
    'id', cl.id, 'restaurant_id', cl.restaurant_id, 'prenom', cl.prenom, 'nom', cl.nom,
    'telephone', cl.telephone, 'email', cl.email, 'preferences', cl.preferences,
    'consentement_marketing', cl.consentement_marketing, 'consentement_le', cl.consentement_le,
    'cree_le', cl.cree_le, 'anonymise_le', cl.anonymise_le,
    'compte_connecte', cl.utilisateur_id is not null,
    'totaux', (select jsonb_build_object('commandes', count(*), 'total', coalesce(sum(c.total), 0),
                 'premiere', min(c.cree_le), 'derniere', max(c.cree_le))
               from public.commandes c where c.client_id = cl.id and c.statut <> 'annulee'),
    'commandes', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', c.id, 'numero', c.numero, 'cree_le', c.cree_le, 'mode', c.mode,
                   'origine', c.origine, 'statut', c.statut, 'statut_paiement', c.statut_paiement,
                   'total', c.total) order by c.cree_le desc)
                 from (select * from public.commandes c2 where c2.client_id = cl.id
                       order by c2.cree_le desc limit 200) c), '[]'::jsonb));
end;
$$;

-- Coordonnées, préférences et consentement marketing explicite et daté (R16.3).
create or replace function public.modifier_client(client uuid, prenom_client text, nom_client text,
  email_client text, preferences_client text, consentement boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  cl public.clients;
  email_propre text := nullif(lower(btrim(coalesce(email_client, ''))), '');
begin
  select * into cl from public.clients x where x.id = client for update;
  perform prive.verifier_clients(cl.restaurant_id);
  if cl.anonymise_le is not null then
    raise exception 'Ce client a été anonymisé' using errcode = '22023';
  end if;
  if email_propre is not null and email_propre !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
  end if;
  update public.clients set
    prenom = nullif(left(btrim(coalesce(prenom_client, '')), 60), ''),
    nom = nullif(left(btrim(coalesce(nom_client, '')), 60), ''),
    email = left(email_propre, 254),
    preferences = nullif(left(btrim(coalesce(preferences_client, '')), 500), ''),
    consentement_marketing = coalesce(consentement, false),
    consentement_le = case
      when coalesce(consentement, false) and not cl.consentement_marketing then now()
      when coalesce(consentement, false) then cl.consentement_le
      else null end
  where id = client;
end;
$$;

-- Droit à l'effacement (R16.3) : les coordonnées disparaissent, y compris sur les commandes ;
-- montants, encaissements et tickets (données comptables) restent intacts.
create or replace function public.anonymiser_client(client uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  cl public.clients;
begin
  select * into cl from public.clients x where x.id = client for update;
  perform prive.verifier_clients(cl.restaurant_id);
  update public.clients set prenom = null, nom = null, telephone = null, email = null, preferences = null,
    utilisateur_id = null, consentement_marketing = false, consentement_le = null, anonymise_le = now()
  where id = client;
  update public.commandes set prenom_client = null, nom_client = null, telephone_client = null,
    email_client = null, adresse_livraison = null, indications_livraison = null,
    latitude_livraison = null, longitude_livraison = null
  where client_id = client;
end;
$$;

-- -----------------------------------------------------------------------------
-- Statistiques du restaurant (R19)
-- Période = journées de service (début et fin incluses). Le chiffre d'affaires
-- compte les commandes non annulées ; les encaissements sont déclarés par le
-- personnel (R19.3). Les indicateurs avancés exigent la formule Premium.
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
    where c.restaurant_id = restaurant and c.jour_service between debut and fin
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
      where c.restaurant_id = restaurant and c.jour_service between debut and fin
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

-- Lignes détaillées pour l'export CSV (R19.4, Premium) : une ligne par commande.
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
  where c.restaurant_id = restaurant and c.jour_service between debut and fin
  order by c.jour_service, c.numero
  limit 50000;
end;
$$;

-- -----------------------------------------------------------------------------
-- Statistiques globales du Super Admin (R20.1), par monnaie.
-- -----------------------------------------------------------------------------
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
                           where c.jour_service between debut and fin),
    'par_devise', coalesce((select jsonb_agg(jsonb_build_object('devise', x.devise, 'commandes', x.n,
                              'chiffre_affaires', x.total) order by x.n desc)
                            from (select r.devise, count(*) n, sum(c.total) total
                                  from public.commandes c join public.restaurants r on r.id = c.restaurant_id
                                  where c.jour_service between debut and fin and c.statut <> 'annulee'
                                  group by r.devise) x), '[]'::jsonb),
    'origines', coalesce((select jsonb_agg(jsonb_build_object('origine', x.origine, 'commandes', x.n)
                            order by x.n desc)
                          from (select c.origine, count(*) n from public.commandes c
                                where c.jour_service between debut and fin and c.statut <> 'annulee'
                                group by c.origine) x), '[]'::jsonb),
    'meilleurs_restaurants', coalesce((select jsonb_agg(jsonb_build_object('nom', x.nom, 'slug', x.slug,
                                         'devise', x.devise, 'commandes', x.n, 'chiffre_affaires', x.total)
                                         order by x.n desc)
                                       from (select r.nom, r.slug, r.devise, count(*) n, sum(c.total) total
                                             from public.commandes c join public.restaurants r on r.id = c.restaurant_id
                                             where c.jour_service between debut and fin and c.statut <> 'annulee'
                                             group by r.id order by count(*) desc limit 10) x), '[]'::jsonb));
end;
$$;

revoke execute on function public.fichier_clients(uuid, text, integer), public.fiche_client(uuid),
  public.modifier_client(uuid, text, text, text, text, boolean), public.anonymiser_client(uuid),
  public.statistiques_restaurant(uuid, date, date), public.export_commandes(uuid, date, date),
  public.admin_statistiques_periode(date, date) from public, anon;
grant execute on function public.fichier_clients(uuid, text, integer), public.fiche_client(uuid),
  public.modifier_client(uuid, text, text, text, text, boolean), public.anonymiser_client(uuid),
  public.statistiques_restaurant(uuid, date, date), public.export_commandes(uuid, date, date),
  public.admin_statistiques_periode(date, date) to authenticated;
