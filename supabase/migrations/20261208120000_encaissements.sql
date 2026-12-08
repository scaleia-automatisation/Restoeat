-- =============================================================================
-- Bloc B11 : encaissements, contre-passations, remboursements, remises, tickets.
-- Règles R8.4, R8.6, R9.1 à R9.9 et R9.11 (docs/BUSINESS_RULES.md).
-- Inaltérabilité : rien n'est jamais modifié ni supprimé ; chaque écriture porte
-- l'empreinte SHA-256 de la précédente (une chaîne par table et par restaurant).
-- =============================================================================

create type public.type_ticket as enum ('ticket', 'duplicata');
create type public.type_remise as enum ('montant', 'pourcentage');

alter table public.commandes
  add column montant_rembourse integer not null default 0 check (montant_rembourse >= 0),
  add column motif_remise text check (char_length(motif_remise) <= 200),
  -- Une commande ayant eu une annulation d'encaissement, un remboursement ou une remise (R8.4).
  add column corrigee boolean not null default false;

-- Compteurs et dernière empreinte de chaque chaîne, verrouillés à chaque écriture.
create table public.compteurs_caisse (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  dernier_ticket integer not null default 0,
  sequence_encaissements bigint not null default 0,
  sequence_remboursements bigint not null default 0,
  sequence_tickets bigint not null default 0,
  empreinte_encaissements text not null default '',
  empreinte_remboursements text not null default '',
  empreinte_tickets text not null default ''
);

create table public.encaissements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  sequence bigint not null,
  moyen_paiement_id uuid not null,
  montant integer not null check (montant <> 0),
  montant_recu integer check (montant_recu >= 0),
  rendu integer check (rendu >= 0),
  payeur text check (char_length(payeur) <= 60),
  -- Groupement de commandes (B12).
  regroupement_id uuid,
  annule_encaissement_id uuid unique references public.encaissements (id),
  motif text check (char_length(motif) <= 200),
  reference_externe text check (char_length(reference_externe) <= 80),
  enregistre_par uuid references public.utilisateurs (id) on delete set null,
  enregistre_le timestamptz not null default now(),
  cle_idempotence text not null check (char_length(cle_idempotence) between 8 and 100),
  empreinte text not null,
  empreinte_precedente text not null,
  unique (restaurant_id, sequence),
  unique (restaurant_id, cle_idempotence),
  unique (restaurant_id, id),
  foreign key (restaurant_id, moyen_paiement_id) references public.moyens_paiement (restaurant_id, id),
  check ((montant < 0) = (annule_encaissement_id is not null)),
  check (montant > 0 or char_length(btrim(motif)) >= 3)
);
create index encaissements_jour on public.encaissements (restaurant_id, enregistre_le);

create table public.paiements_commandes (
  encaissement_id uuid not null,
  commande_id uuid not null,
  restaurant_id uuid not null,
  montant integer not null check (montant <> 0),
  primary key (encaissement_id, commande_id),
  foreign key (restaurant_id, encaissement_id) references public.encaissements (restaurant_id, id),
  foreign key (restaurant_id, commande_id) references public.commandes (restaurant_id, id)
);
create index paiements_commandes_commande on public.paiements_commandes (commande_id);

create table public.remboursements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  sequence bigint not null,
  commande_id uuid not null,
  moyen_paiement_id uuid not null,
  montant integer not null check (montant > 0),
  motif text not null check (char_length(btrim(motif)) between 3 and 200),
  enregistre_par uuid references public.utilisateurs (id) on delete set null,
  le timestamptz not null default now(),
  empreinte text not null,
  empreinte_precedente text not null,
  unique (restaurant_id, sequence),
  foreign key (restaurant_id, commande_id) references public.commandes (restaurant_id, id),
  foreign key (restaurant_id, moyen_paiement_id) references public.moyens_paiement (restaurant_id, id)
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  sequence bigint not null,
  commande_id uuid not null,
  -- Numéro continu par restaurant ; un duplicata reprend le numéro du ticket.
  numero integer not null,
  type public.type_ticket not null,
  contenu jsonb not null,
  emis_par uuid references public.utilisateurs (id) on delete set null,
  emis_le timestamptz not null default now(),
  empreinte text not null,
  empreinte_precedente text not null,
  unique (restaurant_id, sequence),
  foreign key (restaurant_id, commande_id) references public.commandes (restaurant_id, id)
);
create unique index tickets_original on public.tickets (commande_id) where type = 'ticket';

-- Aucune modification ni suppression, même par erreur d'une fonction.
create or replace function prive.refuser_modification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Écriture de caisse non modifiable' using errcode = '42501';
end;
$$;

create trigger encaissements_inalterables before update or delete on public.encaissements
  for each row execute function prive.refuser_modification();
create trigger paiements_commandes_inalterables before update or delete on public.paiements_commandes
  for each row execute function prive.refuser_modification();
create trigger remboursements_inalterables before update or delete on public.remboursements
  for each row execute function prive.refuser_modification();
create trigger tickets_inalterables before update or delete on public.tickets
  for each row execute function prive.refuser_modification();

-- -----------------------------------------------------------------------------
-- Droits : lecture pour l'équipe de caisse ; écriture uniquement par les fonctions.
-- -----------------------------------------------------------------------------
create or replace function prive.voit_caisse(restaurant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select prive.a_permission(restaurant, 'commandes.creer')
      or prive.a_permission(restaurant, 'encaissements.enregistrer')
      or prive.a_permission(restaurant, 'encaissements.corriger')
      or prive.a_permission(restaurant, 'caisse.cloturer')
      or prive.a_permission(restaurant, 'statistiques.voir');
$$;

alter table public.compteurs_caisse enable row level security;
alter table public.encaissements enable row level security;
alter table public.paiements_commandes enable row level security;
alter table public.remboursements enable row level security;
alter table public.tickets enable row level security;

create policy encaissements_lecture on public.encaissements for select to authenticated
  using ((select prive.voit_caisse(restaurant_id)));
create policy paiements_commandes_lecture on public.paiements_commandes for select to authenticated
  using ((select prive.voit_caisse(restaurant_id)));
create policy remboursements_lecture on public.remboursements for select to authenticated
  using ((select prive.voit_caisse(restaurant_id)));
create policy tickets_lecture on public.tickets for select to authenticated
  using ((select prive.voit_caisse(restaurant_id)));

revoke all on public.compteurs_caisse, public.encaissements, public.paiements_commandes,
  public.remboursements, public.tickets from anon, authenticated;
grant select on public.encaissements, public.paiements_commandes, public.remboursements, public.tickets
  to authenticated;
grant select on public.compteurs_caisse, public.encaissements, public.paiements_commandes,
  public.remboursements, public.tickets to service_role;
revoke execute on function prive.voit_caisse(uuid) from public;
grant execute on function prive.voit_caisse(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Outils internes
-- -----------------------------------------------------------------------------
create or replace function prive.empreinte(precedente text, donnees text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(precedente || '|' || donnees, 'sha256'), 'hex');
$$;

-- Verrouille le compteur de caisse du restaurant (le crée au besoin).
create or replace function prive.verrouiller_caisse(restaurant uuid)
returns public.compteurs_caisse
language plpgsql
security definer
set search_path = ''
as $$
declare
  ligne public.compteurs_caisse;
begin
  insert into public.compteurs_caisse (restaurant_id) values (restaurant) on conflict do nothing;
  select * into ligne from public.compteurs_caisse where restaurant_id = restaurant for update;
  return ligne;
end;
$$;

-- Recalcule le statut de paiement (R8.4) et applique la politique d'envoi en préparation (R8.6).
create or replace function prive.actualiser_paiement(commande uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  du integer;
  nouveau public.statut_paiement;
  envoyer boolean;
begin
  select co.*, p.politique_preparation into c
  from public.commandes co
  join public.parametres_restaurants p on p.restaurant_id = co.restaurant_id
  where co.id = commande;
  du := c.total - c.remise;
  nouveau := case
    when c.montant_paye > 0 and c.montant_rembourse >= c.montant_paye then 'remboursee'
    when c.montant_paye - c.montant_rembourse >= du and (du > 0 or c.montant_paye > 0) then 'payee'
    when du = 0 then 'payee'
    when c.montant_paye - c.montant_rembourse > 0 then 'partiellement_payee'
    else 'non_payee' end;
  envoyer := c.statut = 'en_attente' and c.programmee_pour is null and (
    (c.politique_preparation = 'apres_paiement_partiel' and nouveau in ('partiellement_payee', 'payee'))
    or (c.politique_preparation = 'apres_paiement_complet' and nouveau = 'payee'));
  if nouveau is distinct from c.statut_paiement then
    update public.commandes set statut_paiement = nouveau where id = commande;
    insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
    values (c.restaurant_id, commande, 'paiement', c.statut_paiement::text, nouveau::text);
  end if;
  if envoyer then
    update public.commandes set statut = 'nouvelle' where id = commande;
    insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
    values (c.restaurant_id, commande, 'statut', 'en_attente', 'nouvelle');
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Encaissement (R9.1 à R9.5)
-- Pour un moyen avec rendu monnaie (espèces), « montant » est la somme reçue :
-- on encaisse au plus le reste à payer et l'excédent devient le rendu.
-- -----------------------------------------------------------------------------
create or replace function public.enregistrer_encaissement(commande uuid, moyen uuid, montant integer,
  cle text, payeur text default null, reference text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  m record;
  existant uuid;
  reste integer;
  encaisse integer;
  recu integer;
  monnaie integer;
  caisse public.compteurs_caisse;
  sequence_suivante bigint;
  nouvelle_empreinte text;
  nouvel_id uuid := gen_random_uuid();
begin
  select co.id, co.restaurant_id, co.statut, co.total, co.remise, co.montant_paye, co.montant_rembourse into c
  from public.commandes co where co.id = commande for update;
  if c.id is null or not prive.a_permission(c.restaurant_id, 'encaissements.enregistrer') then
    raise exception 'Vous n''avez pas le droit d''encaisser' using errcode = '42501';
  end if;
  if char_length(coalesce(cle, '')) not between 8 and 100 then
    raise exception 'Identifiant d''encaissement manquant' using errcode = '22023';
  end if;
  select e.id into existant from public.encaissements e where e.restaurant_id = c.restaurant_id and e.cle_idempotence = cle;
  if existant is not null then
    return existant;
  end if;
  if c.statut = 'annulee' then
    raise exception 'Cette commande est annulée' using errcode = '22023';
  end if;
  select mp.id, mp.rendu_monnaie into m from public.moyens_paiement mp
  where mp.id = moyen and mp.restaurant_id = c.restaurant_id and mp.actif;
  if m.id is null then
    raise exception 'Moyen de paiement indisponible' using errcode = '22023';
  end if;
  reste := c.total - c.remise - (c.montant_paye - c.montant_rembourse);
  if reste <= 0 then
    raise exception 'Cette commande est déjà payée' using errcode = '22023';
  end if;
  if montant is null or montant <= 0 then
    raise exception 'Montant invalide' using errcode = '22023';
  end if;
  if m.rendu_monnaie then
    recu := montant;
    encaisse := least(montant, reste);
    monnaie := recu - encaisse;
  elsif montant > reste then
    raise exception 'Le montant dépasse le reste à payer' using errcode = '22023';
  else
    encaisse := montant;
  end if;

  caisse := prive.verrouiller_caisse(c.restaurant_id);
  sequence_suivante := caisse.sequence_encaissements + 1;
  nouvelle_empreinte := prive.empreinte(caisse.empreinte_encaissements, concat_ws('|',
    nouvel_id, sequence_suivante, moyen, encaisse, recu, monnaie, commande, auth.uid(), cle));
  insert into public.encaissements (id, restaurant_id, sequence, moyen_paiement_id, montant, montant_recu, rendu,
    payeur, reference_externe, enregistre_par, cle_idempotence, empreinte, empreinte_precedente)
  values (nouvel_id, c.restaurant_id, sequence_suivante, moyen, encaisse, recu, monnaie,
    nullif(left(btrim(coalesce(payeur, '')), 60), ''), nullif(left(btrim(coalesce(reference, '')), 80), ''),
    auth.uid(), cle, nouvelle_empreinte, caisse.empreinte_encaissements);
  insert into public.paiements_commandes (encaissement_id, commande_id, restaurant_id, montant)
  values (nouvel_id, commande, c.restaurant_id, encaisse);
  update public.compteurs_caisse set sequence_encaissements = sequence_suivante,
    empreinte_encaissements = nouvelle_empreinte where restaurant_id = c.restaurant_id;
  update public.commandes set montant_paye = montant_paye + encaisse where id = commande;
  perform prive.actualiser_paiement(commande);
  return nouvel_id;
end;
$$;

-- Annulation d'un encaissement par contre-passation (R9.7).
create or replace function public.annuler_encaissement(encaissement uuid, motif text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  caisse public.compteurs_caisse;
  sequence_suivante bigint;
  nouvelle_empreinte text;
  nouvel_id uuid := gen_random_uuid();
  ligne record;
begin
  select en.id, en.restaurant_id, en.montant, en.moyen_paiement_id into e
  from public.encaissements en where en.id = encaissement;
  if e.id is null or not prive.a_permission(e.restaurant_id, 'encaissements.corriger') then
    raise exception 'Vous n''avez pas le droit d''annuler un encaissement' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(motif, ''))) not between 3 and 200 then
    raise exception 'Indiquez le motif de l''annulation' using errcode = '22023';
  end if;
  if e.montant < 0 or exists (select 1 from public.encaissements x where x.annule_encaissement_id = encaissement) then
    raise exception 'Cet encaissement est déjà annulé' using errcode = '22023';
  end if;
  -- Les commandes concernées sont verrouillées avant la caisse, comme à l'encaissement.
  perform 1 from public.commandes co
  where co.id in (select pc.commande_id from public.paiements_commandes pc where pc.encaissement_id = encaissement)
  for update;

  caisse := prive.verrouiller_caisse(e.restaurant_id);
  sequence_suivante := caisse.sequence_encaissements + 1;
  nouvelle_empreinte := prive.empreinte(caisse.empreinte_encaissements, concat_ws('|',
    nouvel_id, sequence_suivante, e.moyen_paiement_id, -e.montant, encaissement, auth.uid(), btrim(motif)));
  insert into public.encaissements (id, restaurant_id, sequence, moyen_paiement_id, montant,
    annule_encaissement_id, motif, enregistre_par, cle_idempotence, empreinte, empreinte_precedente)
  values (nouvel_id, e.restaurant_id, sequence_suivante, e.moyen_paiement_id, -e.montant, encaissement,
    btrim(motif), auth.uid(), 'annulation-' || encaissement, nouvelle_empreinte, caisse.empreinte_encaissements);
  update public.compteurs_caisse set sequence_encaissements = sequence_suivante,
    empreinte_encaissements = nouvelle_empreinte where restaurant_id = e.restaurant_id;
  for ligne in select pc.commande_id, pc.montant from public.paiements_commandes pc where pc.encaissement_id = encaissement loop
    insert into public.paiements_commandes (encaissement_id, commande_id, restaurant_id, montant)
    values (nouvel_id, ligne.commande_id, e.restaurant_id, -ligne.montant);
    update public.commandes set montant_paye = montant_paye - ligne.montant, corrigee = true
    where id = ligne.commande_id;
    insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
    values (e.restaurant_id, ligne.commande_id, 'annulation_encaissement', ligne.montant::text, btrim(motif));
    perform prive.actualiser_paiement(ligne.commande_id);
  end loop;
  return nouvel_id;
end;
$$;

-- Remboursement manuel (R9.8).
create or replace function public.rembourser_commande(commande uuid, moyen uuid, montant integer, motif text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  caisse public.compteurs_caisse;
  sequence_suivante bigint;
  nouvelle_empreinte text;
  nouvel_id uuid := gen_random_uuid();
begin
  select co.id, co.restaurant_id, co.montant_paye, co.montant_rembourse into c
  from public.commandes co where co.id = commande for update;
  if c.id is null or not prive.a_permission(c.restaurant_id, 'encaissements.corriger') then
    raise exception 'Vous n''avez pas le droit de rembourser' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(motif, ''))) not between 3 and 200 then
    raise exception 'Indiquez le motif du remboursement' using errcode = '22023';
  end if;
  if montant is null or montant <= 0 or montant > c.montant_paye - c.montant_rembourse then
    raise exception 'Le remboursement dépasse ce qui a été payé' using errcode = '22023';
  end if;
  if not exists (select 1 from public.moyens_paiement mp where mp.id = moyen and mp.restaurant_id = c.restaurant_id) then
    raise exception 'Moyen de paiement inconnu' using errcode = '22023';
  end if;
  caisse := prive.verrouiller_caisse(c.restaurant_id);
  sequence_suivante := caisse.sequence_remboursements + 1;
  nouvelle_empreinte := prive.empreinte(caisse.empreinte_remboursements, concat_ws('|',
    nouvel_id, sequence_suivante, commande, moyen, montant, auth.uid(), btrim(motif)));
  insert into public.remboursements (id, restaurant_id, sequence, commande_id, moyen_paiement_id, montant, motif,
    enregistre_par, empreinte, empreinte_precedente)
  values (nouvel_id, c.restaurant_id, sequence_suivante, commande, moyen, montant, btrim(motif), auth.uid(),
    nouvelle_empreinte, caisse.empreinte_remboursements);
  update public.compteurs_caisse set sequence_remboursements = sequence_suivante,
    empreinte_remboursements = nouvelle_empreinte where restaurant_id = c.restaurant_id;
  update public.commandes set montant_rembourse = montant_rembourse + montant, corrigee = true where id = commande;
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
  values (c.restaurant_id, commande, 'remboursement', montant::text, btrim(motif));
  perform prive.actualiser_paiement(commande);
  return nouvel_id;
end;
$$;

-- Remise en montant ou en pourcentage, avec motif (R9.11). Elle remplace la remise précédente.
create or replace function public.appliquer_remise(commande uuid, type_remise public.type_remise, valeur integer,
  motif text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  nouvelle integer;
begin
  select co.id, co.restaurant_id, co.statut, co.total, co.remise, co.montant_paye, co.montant_rembourse into c
  from public.commandes co where co.id = commande for update;
  if c.id is null or not prive.a_permission(c.restaurant_id, 'encaissements.corriger') then
    raise exception 'Vous n''avez pas le droit d''accorder une remise' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(motif, ''))) not between 3 and 200 then
    raise exception 'Indiquez le motif de la remise' using errcode = '22023';
  end if;
  if c.statut = 'annulee' then
    raise exception 'Cette commande est annulée' using errcode = '22023';
  end if;
  -- Pourcentage en pour dix mille (1000 = 10 %).
  nouvelle := case type_remise
    when 'pourcentage' then case when valeur between 0 and 10000 then round(c.total * valeur / 10000.0)::integer end
    else valeur end;
  if nouvelle is null or nouvelle < 0 or nouvelle > c.total then
    raise exception 'Remise invalide' using errcode = '22023';
  end if;
  if c.total - nouvelle < c.montant_paye - c.montant_rembourse then
    raise exception 'La remise dépasse ce qui reste à payer' using errcode = '22023';
  end if;
  update public.commandes set remise = nouvelle, motif_remise = btrim(motif), corrigee = true,
    total_tva = (select coalesce(sum(round(l.prix_unitaire::numeric * l.quantite * (c.total - nouvelle) / nullif(c.total, 0)
      * l.tva_pdm / (10000 + l.tva_pdm))), 0)::integer
      from public.lignes_commande l where l.commande_id = commande and l.statut <> 'annulee')
  where id = commande;
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
  values (c.restaurant_id, commande, 'remise', c.remise::text, nouvelle::text || ' · ' || btrim(motif));
  perform prive.actualiser_paiement(commande);
  return nouvelle;
end;
$$;

-- -----------------------------------------------------------------------------
-- Tickets (R9.9) : contenu figé, numéro continu, « DUPLICATA » à la réimpression.
-- -----------------------------------------------------------------------------
create or replace function public.emettre_ticket(commande uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  original record;
  caisse public.compteurs_caisse;
  sequence_suivante bigint;
  numero_ticket integer;
  contenu_ticket jsonb;
  type_emis public.type_ticket;
  nouvelle_empreinte text;
  nouvel_id uuid := gen_random_uuid();
  ratio numeric;
begin
  select co.* into c from public.commandes co where co.id = commande for update;
  if c.id is null or not (prive.a_permission(c.restaurant_id, 'encaissements.enregistrer')
                          or prive.a_permission(c.restaurant_id, 'commandes.creer')) then
    raise exception 'Commande introuvable' using errcode = 'P0002';
  end if;
  select t.numero, t.contenu into original from public.tickets t where t.commande_id = commande and t.type = 'ticket';
  caisse := prive.verrouiller_caisse(c.restaurant_id);
  if original.numero is not null then
    type_emis := 'duplicata';
    numero_ticket := original.numero;
    contenu_ticket := original.contenu;
  else
    type_emis := 'ticket';
    numero_ticket := caisse.dernier_ticket + 1;
    ratio := case when c.total = 0 then 1 else (c.total - c.remise)::numeric / c.total end;
    select jsonb_build_object(
      'restaurant', jsonb_build_object('nom', r.nom, 'raison_sociale', r.raison_sociale, 'adresse', r.adresse,
        'code_postal', r.code_postal, 'ville', r.ville, 'telephone', r.telephone,
        'numero_entreprise', r.numero_entreprise, 'numero_tva', r.numero_tva, 'devise', r.devise,
        'fuseau_horaire', r.fuseau_horaire),
      'commande', jsonb_build_object('numero', c.numero, 'mode', c.mode, 'emplacement', c.emplacement,
        'prenom_client', c.prenom_client, 'cree_le', c.cree_le),
      'lignes', coalesce((select jsonb_agg(jsonb_build_object('nom', l.nom_produit, 'variante', l.nom_variante,
          'quantite', l.quantite, 'prix_unitaire', l.prix_unitaire, 'tva_pdm', l.tva_pdm,
          'options', coalesce((select jsonb_agg(jsonb_build_object('nom', o.nom_choix, 'quantite', o.quantite,
              'prix_supplement', o.prix_supplement)) from public.options_lignes_commande o where o.ligne_id = l.id), '[]'))
          order by l.position)
        from public.lignes_commande l where l.commande_id = commande and l.statut <> 'annulee'), '[]'),
      'total', c.total, 'remise', c.remise, 'a_payer', c.total - c.remise,
      'tva', coalesce((select jsonb_agg(jsonb_build_object('taux_pdm', t.tva_pdm, 'base_ttc', t.ttc,
          'tva', round(t.ttc * t.tva_pdm / (10000.0 + t.tva_pdm)))) from (
          select l.tva_pdm, round(sum(l.prix_unitaire::numeric * l.quantite) * ratio) as ttc
          from public.lignes_commande l where l.commande_id = commande and l.statut <> 'annulee'
          group by l.tva_pdm order by l.tva_pdm) t), '[]'),
      'paiements', coalesce((select jsonb_agg(jsonb_build_object('moyen', mp.libelle, 'montant', e.montant,
          'recu', e.montant_recu, 'rendu', e.rendu, 'payeur', e.payeur) order by e.sequence)
        from public.paiements_commandes pc join public.encaissements e on e.id = pc.encaissement_id
        join public.moyens_paiement mp on mp.id = e.moyen_paiement_id
        where pc.commande_id = commande), '[]'),
      'paye', c.montant_paye - c.montant_rembourse)
    into contenu_ticket from public.restaurants r where r.id = c.restaurant_id;
  end if;
  sequence_suivante := caisse.sequence_tickets + 1;
  nouvelle_empreinte := prive.empreinte(caisse.empreinte_tickets, concat_ws('|',
    nouvel_id, sequence_suivante, commande, numero_ticket, type_emis, contenu_ticket::text));
  insert into public.tickets (id, restaurant_id, sequence, commande_id, numero, type, contenu, emis_par,
    empreinte, empreinte_precedente)
  values (nouvel_id, c.restaurant_id, sequence_suivante, commande, numero_ticket, type_emis, contenu_ticket,
    auth.uid(), nouvelle_empreinte, caisse.empreinte_tickets);
  update public.compteurs_caisse set sequence_tickets = sequence_suivante, empreinte_tickets = nouvelle_empreinte,
    dernier_ticket = greatest(dernier_ticket, numero_ticket)
  where restaurant_id = c.restaurant_id;
  return nouvel_id;
end;
$$;

-- Vérifie la chaîne des encaissements d'un restaurant : vrai si rien n'a été altéré.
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
  for e in select en.*, (select pc.commande_id from public.paiements_commandes pc
                         where pc.encaissement_id = en.id limit 1) as commande
           from public.encaissements en where en.restaurant_id = restaurant order by en.sequence loop
    if e.empreinte_precedente <> precedente then
      return false;
    end if;
    attendue := case when e.annule_encaissement_id is null
      then prive.empreinte(precedente, concat_ws('|', e.id, e.sequence, e.moyen_paiement_id, e.montant,
        e.montant_recu, e.rendu, e.commande, e.enregistre_par, e.cle_idempotence))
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

revoke execute on function prive.empreinte(text, text) from public;
revoke execute on function prive.verrouiller_caisse(uuid) from public;
revoke execute on function prive.actualiser_paiement(uuid) from public;
revoke execute on function public.enregistrer_encaissement(uuid, uuid, integer, text, text, text) from public, anon;
revoke execute on function public.annuler_encaissement(uuid, text) from public, anon;
revoke execute on function public.rembourser_commande(uuid, uuid, integer, text) from public, anon;
revoke execute on function public.appliquer_remise(uuid, public.type_remise, integer, text) from public, anon;
revoke execute on function public.emettre_ticket(uuid) from public, anon;
revoke execute on function public.verifier_chaine_encaissements(uuid) from public, anon;
grant execute on function public.enregistrer_encaissement(uuid, uuid, integer, text, text, text) to authenticated;
grant execute on function public.annuler_encaissement(uuid, text) to authenticated;
grant execute on function public.rembourser_commande(uuid, uuid, integer, text) to authenticated;
grant execute on function public.appliquer_remise(uuid, public.type_remise, integer, text) to authenticated;
grant execute on function public.emettre_ticket(uuid) to authenticated;
grant execute on function public.verifier_chaine_encaissements(uuid) to authenticated;

-- Totaux déclarés par moyen de paiement pour une journée de service (écran Caisse).
create or replace function public.totaux_caisse_jour(restaurant uuid, jour date default null)
returns table (moyen_id uuid, libelle text, nombre integer, total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  journee date := coalesce(jour, public.jour_service(restaurant));
  debut timestamptz;
begin
  if not prive.voit_caisse(restaurant) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  select (journee + r.heure_debut_journee) at time zone r.fuseau_horaire into debut
  from public.restaurants r where r.id = restaurant;
  return query
  select mp.id, mp.libelle, count(e.id) filter (where e.montant > 0)::integer, coalesce(sum(e.montant), 0)::bigint
  from public.moyens_paiement mp
  left join public.encaissements e on e.moyen_paiement_id = mp.id
    and e.enregistre_le >= debut and e.enregistre_le < debut + interval '1 day'
  where mp.restaurant_id = restaurant
  group by mp.id, mp.libelle, mp.position
  having count(e.id) > 0 or bool_or(mp.actif)
  order by mp.position;
end;
$$;
revoke execute on function public.totaux_caisse_jour(uuid, date) from public, anon;
grant execute on function public.totaux_caisse_jour(uuid, date) to authenticated;
