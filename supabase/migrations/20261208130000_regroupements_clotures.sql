-- =============================================================================
-- Bloc B12 : regroupement et paiement groupé (Premium), clôtures de caisse.
-- Règles R9.10, R10.1 à R10.4 (docs/BUSINESS_RULES.md).
-- =============================================================================

create type public.statut_regroupement as enum ('ouvert', 'solde', 'annule');
create type public.type_cloture as enum ('journaliere', 'mensuelle', 'annuelle');

create table public.regroupements_commandes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  total integer not null check (total > 0),
  statut public.statut_regroupement not null default 'ouvert',
  cree_par uuid references public.utilisateurs (id) on delete set null default auth.uid(),
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id)
);

create table public.regroupements_commandes_commandes (
  regroupement_id uuid not null,
  commande_id uuid not null,
  restaurant_id uuid not null,
  primary key (regroupement_id, commande_id),
  foreign key (restaurant_id, regroupement_id) references public.regroupements_commandes (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, commande_id) references public.commandes (restaurant_id, id) on delete cascade
);
create index regroupements_commande on public.regroupements_commandes_commandes (commande_id);

alter table public.encaissements
  add constraint encaissements_regroupement foreign key (restaurant_id, regroupement_id)
  references public.regroupements_commandes (restaurant_id, id);

alter table public.compteurs_caisse
  add column sequence_clotures bigint not null default 0,
  add column empreinte_clotures text not null default '';

create table public.clotures_caisse (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  sequence bigint not null,
  type public.type_cloture not null,
  periode_debut date not null,
  periode_fin date not null check (periode_fin >= periode_debut),
  totaux jsonb not null,
  cree_par uuid references public.utilisateurs (id) on delete set null,
  cree_le timestamptz not null default now(),
  empreinte text not null,
  empreinte_precedente text not null,
  unique (restaurant_id, sequence),
  unique (restaurant_id, type, periode_debut)
);

create trigger clotures_inalterables before update or delete on public.clotures_caisse
  for each row execute function prive.refuser_modification();

alter table public.regroupements_commandes enable row level security;
alter table public.regroupements_commandes_commandes enable row level security;
alter table public.clotures_caisse enable row level security;
create policy regroupements_lecture on public.regroupements_commandes for select to authenticated
  using ((select prive.voit_caisse(restaurant_id)));
create policy regroupements_commandes_lecture on public.regroupements_commandes_commandes for select to authenticated
  using ((select prive.voit_caisse(restaurant_id)));
create policy clotures_lecture on public.clotures_caisse for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'caisse.cloturer'))
      or (select prive.a_permission(restaurant_id, 'statistiques.voir')));
revoke all on public.regroupements_commandes, public.regroupements_commandes_commandes, public.clotures_caisse
  from anon, authenticated;
grant select on public.regroupements_commandes, public.regroupements_commandes_commandes, public.clotures_caisse
  to authenticated;
grant select on public.regroupements_commandes, public.regroupements_commandes_commandes, public.clotures_caisse
  to service_role;

-- -----------------------------------------------------------------------------
-- Regroupement (R10.1, R10.2) : un lien entre commandes, qui restent intactes.
-- -----------------------------------------------------------------------------
create or replace function public.creer_regroupement(restaurant uuid, commandes uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  nombre integer;
  total_restant bigint;
  nouvel_id uuid;
begin
  if not prive.a_permission(restaurant, 'commandes.regrouper') then
    raise exception 'Vous n''avez pas le droit de regrouper des commandes' using errcode = '42501';
  end if;
  if not prive.fonctionnalite_active(restaurant, 'regroupement_commandes') then
    raise exception 'Le regroupement est réservé à la formule Premium' using errcode = '42501';
  end if;
  select count(*), sum(c.total - c.remise - (c.montant_paye - c.montant_rembourse)) into nombre, total_restant
  from public.commandes c
  where c.id = any(commandes) and c.restaurant_id = restaurant and c.statut <> 'annulee'
    and c.statut_paiement in ('non_payee', 'partiellement_payee');
  if coalesce(array_length(commandes, 1), 0) < 2 or nombre <> (select count(distinct x) from unnest(commandes) x) then
    raise exception 'Choisissez au moins deux commandes non annulées et pas entièrement payées' using errcode = '22023';
  end if;
  insert into public.regroupements_commandes (restaurant_id, total)
  values (restaurant, total_restant) returning id into nouvel_id;
  insert into public.regroupements_commandes_commandes (regroupement_id, commande_id, restaurant_id)
  select nouvel_id, x, restaurant from unnest(commandes) x group by x;
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, nouveau)
  select restaurant, x, 'regroupement', nouvel_id::text from unnest(commandes) x group by x;
  return nouvel_id;
end;
$$;

-- Paiement groupé (R10.3, R10.4) : réparti de la plus ancienne commande à la plus récente,
-- chacune jusqu'à son reste à payer, dans la même transaction.
create or replace function public.encaisser_regroupement(regroupement uuid, moyen uuid, montant integer,
  cle text, payeur text default null, reference text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  g record;
  m record;
  existant uuid;
  ligne record;
  reste_total bigint;
  encaisse integer;
  recu integer;
  monnaie integer;
  a_repartir integer;
  part integer;
  caisse public.compteurs_caisse;
  sequence_suivante bigint;
  nouvelle_empreinte text;
  nouvel_id uuid := gen_random_uuid();
begin
  select r.id, r.restaurant_id, r.statut into g from public.regroupements_commandes r where r.id = regroupement for update;
  if g.id is null or not prive.a_permission(g.restaurant_id, 'encaissements.enregistrer') then
    raise exception 'Vous n''avez pas le droit d''encaisser' using errcode = '42501';
  end if;
  if char_length(coalesce(cle, '')) not between 8 and 100 then
    raise exception 'Identifiant d''encaissement manquant' using errcode = '22023';
  end if;
  select e.id into existant from public.encaissements e where e.restaurant_id = g.restaurant_id and e.cle_idempotence = cle;
  if existant is not null then
    return existant;
  end if;
  if g.statut <> 'ouvert' then
    raise exception 'Ce regroupement est déjà soldé' using errcode = '22023';
  end if;
  select mp.id, mp.rendu_monnaie into m from public.moyens_paiement mp
  where mp.id = moyen and mp.restaurant_id = g.restaurant_id and mp.actif;
  if m.id is null then
    raise exception 'Moyen de paiement indisponible' using errcode = '22023';
  end if;
  -- Verrouille les commandes dans un ordre fixe.
  perform 1 from public.commandes c
  where c.id in (select rc.commande_id from public.regroupements_commandes_commandes rc where rc.regroupement_id = regroupement)
  order by c.id for update;
  select coalesce(sum(greatest(c.total - c.remise - (c.montant_paye - c.montant_rembourse), 0)), 0) into reste_total
  from public.commandes c join public.regroupements_commandes_commandes rc on rc.commande_id = c.id
  where rc.regroupement_id = regroupement and c.statut <> 'annulee';
  if reste_total <= 0 then
    raise exception 'Ces commandes sont déjà payées' using errcode = '22023';
  end if;
  if montant is null or montant <= 0 then
    raise exception 'Montant invalide' using errcode = '22023';
  end if;
  if m.rendu_monnaie then
    recu := montant;
    encaisse := least(montant, reste_total);
    monnaie := recu - encaisse;
  elsif montant > reste_total then
    raise exception 'Le montant dépasse le reste à payer' using errcode = '22023';
  else
    encaisse := montant;
  end if;

  caisse := prive.verrouiller_caisse(g.restaurant_id);
  sequence_suivante := caisse.sequence_encaissements + 1;
  nouvelle_empreinte := prive.empreinte(caisse.empreinte_encaissements, concat_ws('|',
    nouvel_id, sequence_suivante, moyen, encaisse, recu, monnaie, regroupement, auth.uid(), cle));
  insert into public.encaissements (id, restaurant_id, sequence, moyen_paiement_id, montant, montant_recu, rendu,
    payeur, regroupement_id, reference_externe, enregistre_par, cle_idempotence, empreinte, empreinte_precedente)
  values (nouvel_id, g.restaurant_id, sequence_suivante, moyen, encaisse, recu, monnaie,
    nullif(left(btrim(coalesce(payeur, '')), 60), ''), regroupement,
    nullif(left(btrim(coalesce(reference, '')), 80), ''), auth.uid(), cle, nouvelle_empreinte,
    caisse.empreinte_encaissements);
  update public.compteurs_caisse set sequence_encaissements = sequence_suivante,
    empreinte_encaissements = nouvelle_empreinte where restaurant_id = g.restaurant_id;

  a_repartir := encaisse;
  for ligne in
    select c.id, greatest(c.total - c.remise - (c.montant_paye - c.montant_rembourse), 0) as reste
    from public.commandes c join public.regroupements_commandes_commandes rc on rc.commande_id = c.id
    where rc.regroupement_id = regroupement and c.statut <> 'annulee'
    order by c.cree_le, c.numero
  loop
    exit when a_repartir <= 0;
    part := least(a_repartir, ligne.reste);
    continue when part <= 0;
    insert into public.paiements_commandes (encaissement_id, commande_id, restaurant_id, montant)
    values (nouvel_id, ligne.id, g.restaurant_id, part);
    update public.commandes set montant_paye = montant_paye + part where id = ligne.id;
    perform prive.actualiser_paiement(ligne.id);
    a_repartir := a_repartir - part;
  end loop;

  if reste_total - encaisse <= 0 then
    update public.regroupements_commandes set statut = 'solde' where id = regroupement;
  end if;
  return nouvel_id;
end;
$$;

-- La vérification de la chaîne tient compte des encaissements groupés.
create or replace function public.verifier_chaine_encaissements(restaurant uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e record;
  precedente text := '';
  attendue text;
begin
  if not (prive.a_permission(restaurant, 'caisse.cloturer') or prive.a_permission(restaurant, 'encaissements.corriger')) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  for e in select en.*, coalesce(en.regroupement_id, (select pc.commande_id from public.paiements_commandes pc
                         where pc.encaissement_id = en.id limit 1)) as cible
           from public.encaissements en where en.restaurant_id = restaurant order by en.sequence loop
    if e.empreinte_precedente <> precedente then
      return false;
    end if;
    attendue := case when e.annule_encaissement_id is null
      then prive.empreinte(precedente, concat_ws('|', e.id, e.sequence, e.moyen_paiement_id, e.montant,
        e.montant_recu, e.rendu, e.cible, e.enregistre_par, e.cle_idempotence))
      else prive.empreinte(precedente, concat_ws('|', e.id, e.sequence, e.moyen_paiement_id, e.montant,
        e.annule_encaissement_id, e.enregistre_par, e.motif)) end;
    if attendue <> e.empreinte then
      return false;
    end if;
    precedente := e.empreinte;
  end loop;
  return true;
end;
$$;

-- -----------------------------------------------------------------------------
-- Clôtures (R9.10) : totaux figés par moyen de paiement et par taux de TVA.
-- -----------------------------------------------------------------------------
create or replace function prive.totaux_periode(restaurant uuid, du date, au date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  debut timestamptz;
  fin timestamptz;
  resultat jsonb;
begin
  select (du + r.heure_debut_journee) at time zone r.fuseau_horaire,
         (au + 1 + r.heure_debut_journee) at time zone r.fuseau_horaire
  into debut, fin from public.restaurants r where r.id = restaurant;
  with commandes_periode as (
    select c.* from public.commandes c
    where c.restaurant_id = restaurant and c.jour_service between du and au and not c.test
  ),
  valides as (select * from commandes_periode where statut <> 'annulee'),
  tva as (
    select l.tva_pdm, round(sum(l.prix_unitaire::numeric * l.quantite
      * case when v.total = 0 then 1 else (v.total - v.remise)::numeric / v.total end)) as ttc
    from valides v join public.lignes_commande l on l.commande_id = v.id and l.statut <> 'annulee'
    group by l.tva_pdm
  ),
  moyens as (
    select mp.libelle, mp.code, sum(e.montant) as total, count(*) filter (where e.montant > 0) as nombre
    from public.encaissements e join public.moyens_paiement mp on mp.id = e.moyen_paiement_id
    where e.restaurant_id = restaurant and e.enregistre_le >= debut and e.enregistre_le < fin
    group by mp.libelle, mp.code, mp.position order by mp.position
  ),
  rembourses as (
    select mp.libelle, sum(r.montant) as total
    from public.remboursements r join public.moyens_paiement mp on mp.id = r.moyen_paiement_id
    where r.restaurant_id = restaurant and r.le >= debut and r.le < fin
    group by mp.libelle
  )
  select jsonb_build_object(
    'commandes', (select count(*) from valides),
    'annulees', (select count(*) from commandes_periode where statut = 'annulee'),
    'chiffre_affaires', (select coalesce(sum(total - remise), 0) from valides),
    'remises', (select coalesce(sum(remise), 0) from valides),
    'encaisse', (select coalesce(sum(total), 0) from moyens),
    'rembourse', (select coalesce(sum(total), 0) from rembourses),
    'par_moyen', coalesce((select jsonb_agg(jsonb_build_object('moyen', libelle, 'code', code, 'total', total,
      'nombre', nombre)) from moyens), '[]'),
    'remboursements', coalesce((select jsonb_agg(jsonb_build_object('moyen', libelle, 'total', total)) from rembourses), '[]'),
    'par_tva', coalesce((select jsonb_agg(jsonb_build_object('taux_pdm', tva_pdm, 'base_ttc', ttc,
      'tva', round(ttc * tva_pdm / (10000.0 + tva_pdm))) order by tva_pdm) from tva), '[]'))
  into resultat;
  return resultat;
end;
$$;

create or replace function prive.inserer_cloture(restaurant uuid, type_cloture public.type_cloture, du date, au date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caisse public.compteurs_caisse;
  sequence_suivante bigint;
  totaux_figes jsonb := prive.totaux_periode(restaurant, du, au);
  nouvelle_empreinte text;
  nouvel_id uuid := gen_random_uuid();
begin
  caisse := prive.verrouiller_caisse(restaurant);
  sequence_suivante := caisse.sequence_clotures + 1;
  nouvelle_empreinte := prive.empreinte(caisse.empreinte_clotures, concat_ws('|',
    nouvel_id, sequence_suivante, type_cloture, du, au, totaux_figes::text));
  insert into public.clotures_caisse (id, restaurant_id, sequence, type, periode_debut, periode_fin, totaux, cree_par,
    empreinte, empreinte_precedente)
  values (nouvel_id, restaurant, sequence_suivante, type_cloture, du, au, totaux_figes, auth.uid(),
    nouvelle_empreinte, caisse.empreinte_clotures);
  update public.compteurs_caisse set sequence_clotures = sequence_suivante, empreinte_clotures = nouvelle_empreinte
  where restaurant_id = restaurant;
  return nouvel_id;
end;
$$;

-- Clôture d'une journée terminée ; le mois et l'année se clôturent d'eux-mêmes à leur dernier jour.
create or replace function public.cloturer_journee(restaurant uuid, jour date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  nouvel_id uuid;
  premier_mois date := date_trunc('month', jour)::date;
  dernier_mois date := (date_trunc('month', jour) + interval '1 month - 1 day')::date;
begin
  if not prive.a_permission(restaurant, 'caisse.cloturer') then
    raise exception 'Vous n''avez pas le droit de clôturer la caisse' using errcode = '42501';
  end if;
  if jour is null or jour >= public.jour_service(restaurant) then
    raise exception 'Seule une journée terminée peut être clôturée' using errcode = '22023';
  end if;
  if exists (select 1 from public.clotures_caisse c
             where c.restaurant_id = restaurant and c.type = 'journaliere' and c.periode_debut = jour) then
    raise exception 'Cette journée est déjà clôturée' using errcode = '22023';
  end if;
  nouvel_id := prive.inserer_cloture(restaurant, 'journaliere', jour, jour);
  if jour = dernier_mois then
    perform prive.inserer_cloture(restaurant, 'mensuelle', premier_mois, dernier_mois);
    if extract(month from jour) = 12 then
      perform prive.inserer_cloture(restaurant, 'annuelle', date_trunc('year', jour)::date, jour);
    end if;
  end if;
  return nouvel_id;
end;
$$;

revoke execute on function public.creer_regroupement(uuid, uuid[]) from public, anon;
revoke execute on function public.encaisser_regroupement(uuid, uuid, integer, text, text, text) from public, anon;
revoke execute on function public.cloturer_journee(uuid, date) from public, anon;
revoke execute on function prive.totaux_periode(uuid, date, date) from public;
revoke execute on function prive.inserer_cloture(uuid, public.type_cloture, date, date) from public;
grant execute on function public.creer_regroupement(uuid, uuid[]) to authenticated;
grant execute on function public.encaisser_regroupement(uuid, uuid, integer, text, text, text) to authenticated;
grant execute on function public.cloturer_journee(uuid, date) to authenticated;
