-- =============================================================================
-- Remises à la caisse et au comptoir (R9.21)
-- Le propriétaire règle des motifs et des profils (famille, pro, fidèle, ambassadeur, employé…),
-- chacun avec sa remise en pourcentage ou en montant. L'employé accorde soit la remise d'un profil,
-- soit 5, 10, 15 ou 20 % avec un motif. Profil employé : une commande par employé et par jour.
-- Additive : aucune donnée supprimée. L'application déjà en ligne continue de fonctionner.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Permission : accorder ces remises, sans pouvoir corriger ou rembourser un encaissement
-- -----------------------------------------------------------------------------
insert into public.permissions (code, libelle, module) values ('remises.accorder', 'Accorder des remises', 'caisse');
insert into public.roles_permissions (role_id, permission_code)
select r.id, 'remises.accorder' from public.roles r
where (r.restaurant_id is null and r.code in ('proprietaire', 'administrateur_restaurant', 'responsable', 'caissier'))
   -- Un rôle personnalisé qui accordait déjà des remises garde ce droit.
   or (r.restaurant_id is not null and exists (select 1 from public.roles_permissions rp
         where rp.role_id = r.id and rp.permission_code = 'encaissements.corriger'));

-- -----------------------------------------------------------------------------
-- Réglages
-- -----------------------------------------------------------------------------
create table public.motifs_remise (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  libelle text not null check (char_length(btrim(libelle)) between 3 and 60),
  cree_le timestamptz not null default clock_timestamp()
);
create unique index motifs_remise_libelle on public.motifs_remise (restaurant_id, lower(btrim(libelle)));

create table public.profils_remise (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 2 and 40),
  type public.type_remise not null default 'pourcentage',
  -- Pourcentage entier, ou montant en unités mineures. 0 : pas encore réglé, donc pas proposé à la caisse.
  valeur integer not null default 0 check (valeur between 0 and 1000000000),
  actif boolean not null default true,
  -- Profil employé : l'équipe choisit l'employé, une commande par jour chacun.
  employe boolean not null default false,
  cree_le timestamptz not null default clock_timestamp(),
  unique (restaurant_id, id),
  check (type <> 'pourcentage' or valeur <= 100)
);
create unique index profils_remise_nom on public.profils_remise (restaurant_id, lower(btrim(nom)));
create unique index profils_remise_employe on public.profils_remise (restaurant_id) where employe;

alter table public.motifs_remise enable row level security;
alter table public.profils_remise enable row level security;
create policy motifs_remise_lecture on public.motifs_remise for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'remises.accorder'))
      or (select prive.a_permission(restaurant_id, 'parametres.modifier')));
create policy motifs_remise_ajout on public.motifs_remise for insert to authenticated
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));
create policy motifs_remise_suppression on public.motifs_remise for delete to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')));
create policy profils_remise_lecture on public.profils_remise for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'remises.accorder'))
      or (select prive.a_permission(restaurant_id, 'clients.gerer'))
      or (select prive.a_permission(restaurant_id, 'parametres.modifier')));
create policy profils_remise_ajout on public.profils_remise for insert to authenticated
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));
create policy profils_remise_modification on public.profils_remise for update to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));
-- Le profil employé se désactive, il ne se supprime pas : sa règle d'un repas par jour lui est propre.
create policy profils_remise_suppression on public.profils_remise for delete to authenticated
  using (not employe and (select prive.a_permission(restaurant_id, 'parametres.modifier')));
revoke all on public.motifs_remise, public.profils_remise from anon, authenticated;
grant select, delete on public.motifs_remise, public.profils_remise to authenticated;
grant insert (restaurant_id, libelle) on public.motifs_remise to authenticated;
grant insert (restaurant_id, nom, type, valeur) on public.profils_remise to authenticated;
grant update (nom, type, valeur, actif) on public.profils_remise to authenticated;
grant select, insert, update, delete on public.motifs_remise, public.profils_remise to service_role;

create or replace function prive.creer_remises_par_defaut(restaurant uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.motifs_remise (restaurant_id, libelle)
  select restaurant, l from unnest(array['Geste commercial', 'Attente trop longue', 'Erreur de commande',
    'Client mécontent', 'Promotion du jour']) l
  on conflict do nothing;
  insert into public.profils_remise (restaurant_id, nom, employe)
  select restaurant, n, n = 'Employé' from unnest(array['Famille', 'Pro', 'Fidèle', 'Ambassadeur', 'Employé']) n
  on conflict do nothing;
$$;
revoke execute on function prive.creer_remises_par_defaut(uuid) from public;

create or replace function prive.remises_nouveau_restaurant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform prive.creer_remises_par_defaut(new.id);
  return new;
end;
$$;
revoke execute on function prive.remises_nouveau_restaurant() from public;
create trigger restaurants_remises after insert on public.restaurants
  for each row execute function prive.remises_nouveau_restaurant();
select prive.creer_remises_par_defaut(r.id) from public.restaurants r;

-- -----------------------------------------------------------------------------
-- Profil d'un client, et remise gardée sur la commande
-- -----------------------------------------------------------------------------
alter table public.clients add column profil_remise_id uuid references public.profils_remise (id) on delete set null;
create index clients_profil_remise on public.clients (profil_remise_id) where profil_remise_id is not null;

-- « remise_libelle » est ce que le client lit sur son ticket ; « motif_remise » reste interne.
alter table public.commandes
  add column remise_libelle text check (char_length(remise_libelle) between 1 and 80),
  add column remise_profil_id uuid references public.profils_remise (id) on delete set null,
  add column remise_employe_id uuid references public.employes (id) on delete set null;
create index commandes_remise_profil on public.commandes (remise_profil_id) where remise_profil_id is not null;
create index commandes_remise_employe on public.commandes (remise_employe_id) where remise_employe_id is not null;
-- Un seul repas par employé et par jour, même si deux caisses valident en même temps.
create unique index commandes_repas_employe on public.commandes (restaurant_id, remise_employe_id, jour_service)
  where remise_employe_id is not null and statut <> 'annulee';

-- -----------------------------------------------------------------------------
-- Calcul et pose d'une remise
-- choix : {"profil_id", "employe_id"} ou {"pourcentage": 5|10|15|20, "motif_id"}
-- -----------------------------------------------------------------------------
create or replace function prive.calculer_remise(commande uuid, choix jsonb, produits integer,
  out montant integer, out motif text, out libelle text, out profil uuid, out employe uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c record;
  p record;
  e record;
  taux integer;
  motif_choisi text;
begin
  select co.restaurant_id, co.jour_service into c from public.commandes co where co.id = commande;
  if not prive.a_permission(c.restaurant_id, 'remises.accorder') then
    raise exception 'Vous n''avez pas le droit d''accorder une remise' using errcode = '42501';
  end if;

  if nullif(choix ->> 'profil_id', '') is null then
    taux := (choix ->> 'pourcentage')::integer;
    if taux is null or taux not in (5, 10, 15, 20) then
      raise exception 'Choisissez une remise de 5, 10, 15 ou 20 %%' using errcode = '22023';
    end if;
    select m.libelle into motif_choisi from public.motifs_remise m
    where m.id = nullif(choix ->> 'motif_id', '')::uuid and m.restaurant_id = c.restaurant_id;
    if motif_choisi is null then
      raise exception 'Choisissez le motif de la remise' using errcode = '22023';
    end if;
    montant := round(produits::numeric * taux / 100)::integer;
    motif := format('%s (%s %%)', motif_choisi, taux);
    libelle := format('Remise (-%s %%)', taux);
    return;
  end if;

  select pr.id, pr.nom, pr.type, pr.valeur, pr.employe into p from public.profils_remise pr
  where pr.id = (choix ->> 'profil_id')::uuid and pr.restaurant_id = c.restaurant_id and pr.actif and pr.valeur > 0;
  if not found then
    raise exception 'Ce profil de remise n''est plus disponible' using errcode = '22023';
  end if;
  profil := p.id;
  montant := case p.type when 'pourcentage' then round(produits::numeric * p.valeur / 100)::integer
    else least(p.valeur, produits) end;
  libelle := 'Remise ' || p.nom || case when p.type = 'pourcentage' then format(' (-%s %%)', p.valeur) else '' end;
  motif := 'Profil ' || p.nom || case when p.type = 'pourcentage' then format(' (%s %%)', p.valeur) else '' end;

  if p.employe then
    -- La ligne de l'employé est verrouillée : deux caisses ne passent pas ensemble.
    select em.id, btrim(concat_ws(' ', u.prenom, u.nom)) as nom into e
    from public.employes em join public.utilisateurs u on u.id = em.utilisateur_id
    where em.id = nullif(choix ->> 'employe_id', '')::uuid and em.restaurant_id = c.restaurant_id and em.actif
    for update of em;
    if not found then
      raise exception 'Choisissez l''employé qui prend ce repas' using errcode = '22023';
    end if;
    if exists (select 1 from public.commandes co where co.restaurant_id = c.restaurant_id
        and co.remise_employe_id = e.id and co.jour_service = c.jour_service and co.statut <> 'annulee'
        and co.id <> commande) then
      raise exception '% a déjà eu son repas employé aujourd''hui : un seul par jour', coalesce(nullif(e.nom, ''), 'Cet employé')
        using errcode = '22023';
    end if;
    employe := e.id;
    motif := concat_ws(' · ', motif, nullif(e.nom, ''));
  end if;
end;
$$;
revoke execute on function prive.calculer_remise(uuid, jsonb, integer) from public;

-- Pose une remise sur une commande déjà enregistrée : elle remplace le code promo, les points et
-- l'ancienne remise.
create or replace function prive.poser_remise(commande uuid, montant integer, motif text, libelle text default null,
  profil uuid default null, employe uuid default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select co.restaurant_id, co.statut, co.total, co.remise, co.montant_paye, co.montant_rembourse into c
  from public.commandes co where co.id = commande for update;
  if c.statut = 'annulee' then
    raise exception 'Cette commande est annulée' using errcode = '22023';
  end if;
  if montant is null or montant < 0 or montant > c.total then
    raise exception 'Remise invalide' using errcode = '22023';
  end if;
  if c.total - montant < c.montant_paye - c.montant_rembourse then
    raise exception 'La remise dépasse ce qui reste à payer' using errcode = '22023';
  end if;
  update public.commandes set remise = montant, motif_remise = motif, corrigee = true,
    code_promo_id = null, code_promo = null, code_promo_pourcentage = null, points_utilises = 0, remise_points = 0,
    remise_libelle = libelle, remise_profil_id = profil, remise_employe_id = employe,
    total_tva = (select coalesce(sum(round(l.prix_unitaire::numeric * l.quantite * (c.total - montant) / nullif(c.total, 0)
      * l.tva_pdm / (10000 + l.tva_pdm))), 0)::integer
      from public.lignes_commande l where l.commande_id = commande and l.statut <> 'annulee')
  where id = commande;
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
  values (c.restaurant_id, commande, 'remise', c.remise::text, montant::text || ' · ' || motif);
  perform prive.actualiser_paiement(commande);
end;
$$;
revoke execute on function prive.poser_remise(uuid, integer, text, text, uuid, uuid) from public;

-- Remise libre du responsable (R9.11) : mêmes règles qu'avant.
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
  select co.restaurant_id, co.total into c from public.commandes co where co.id = commande for update;
  if c.restaurant_id is null or not prive.a_permission(c.restaurant_id, 'encaissements.corriger') then
    raise exception 'Vous n''avez pas le droit d''accorder une remise' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(motif, ''))) not between 3 and 200 then
    raise exception 'Indiquez le motif de la remise' using errcode = '22023';
  end if;
  -- Pourcentage en pour dix mille (1000 = 10 %).
  nouvelle := case type_remise
    when 'pourcentage' then case when valeur between 0 and 10000 then round(c.total * valeur / 10000.0)::integer end
    else valeur end;
  perform prive.poser_remise(commande, nouvelle, btrim(motif));
  return nouvelle;
end;
$$;

-- Fiche commande et comptoir : remise d'un profil, ou pourcentage avec motif ; null la retire.
create or replace function public.accorder_remise(commande uuid, choix jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  r record;
begin
  select co.restaurant_id, co.total, co.frais_livraison into c from public.commandes co where co.id = commande for update;
  if c.restaurant_id is null or not prive.a_permission(c.restaurant_id, 'remises.accorder') then
    raise exception 'Vous n''avez pas le droit d''accorder une remise' using errcode = '42501';
  end if;
  if choix is null or jsonb_typeof(choix) = 'null' then
    perform prive.poser_remise(commande, 0, 'Remise retirée');
    return 0;
  end if;
  -- Les frais de livraison ne sont pas réduits.
  select * into r from prive.calculer_remise(commande, choix, c.total - c.frais_livraison);
  perform prive.poser_remise(commande, r.montant, r.motif, r.libelle, r.profil, r.employe);
  return r.montant;
end;
$$;
revoke execute on function public.accorder_remise(uuid, jsonb) from public, anon;
grant execute on function public.accorder_remise(uuid, jsonb) to authenticated;

-- Équipe proposée pour le repas employé, avec ceux qui l'ont déjà pris aujourd'hui.
create or replace function public.employes_remise(restaurant uuid)
returns table (id uuid, nom text, repas_pris boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not prive.a_permission(restaurant, 'remises.accorder') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return query
  select e.id, coalesce(nullif(btrim(concat_ws(' ', u.prenom, u.nom)), ''), u.identifiant, 'Sans nom'),
    exists (select 1 from public.commandes c where c.restaurant_id = restaurant and c.remise_employe_id = e.id
      and c.jour_service = public.jour_service(restaurant) and c.statut <> 'annulee')
  from public.employes e join public.utilisateurs u on u.id = e.utilisateur_id
  where e.restaurant_id = restaurant and e.actif and u.type <> 'appareil'
  order by 2;
end;
$$;
revoke execute on function public.employes_remise(uuid) from public, anon;
grant execute on function public.employes_remise(uuid) to authenticated;

-- Profil de remise d'un client, choisi sur sa fiche ; null l'enlève.
create or replace function public.definir_profil_client(client uuid, profil uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  du_restaurant uuid;
begin
  select cl.restaurant_id into du_restaurant from public.clients cl where cl.id = client and cl.anonymise_le is null;
  if du_restaurant is null or not prive.a_permission(du_restaurant, 'clients.gerer') then
    raise exception 'Client introuvable' using errcode = '42501';
  end if;
  -- Le repas employé se choisit à la caisse, employé par employé.
  if profil is not null and not exists (select 1 from public.profils_remise p
      where p.id = profil and p.restaurant_id = du_restaurant and not p.employe) then
    raise exception 'Profil inconnu' using errcode = '22023';
  end if;
  update public.clients set profil_remise_id = profil where id = client;
end;
$$;
revoke execute on function public.definir_profil_client(uuid, uuid) from public, anon;
grant execute on function public.definir_profil_client(uuid, uuid) to authenticated;

-- La carte et le profil s'effacent avec les coordonnées (R16.5).
create or replace function prive.effacer_carte_anonymisee()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.anonymise_le is not null then
    new.carte_fidelite := null;
    new.profil_remise_id := null;
  end if;
  return new;
end;
$$;

-- Recherche de client à la caisse : avec son profil de remise. Seule la colonne « profil_remise_id » est nouvelle.
drop function public.chercher_clients(uuid, text);
create function public.chercher_clients(restaurant uuid, recherche text)
returns table (id uuid, prenom text, nom text, telephone text, carte_fidelite text, points integer, profil_remise_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  texte text := lower(btrim(regexp_replace(coalesce(recherche, ''), '\s+', ' ', 'g')));
  chiffres text := regexp_replace(coalesce(recherche, ''), '\D', '', 'g');
begin
  if not prive.a_permission(restaurant, 'commandes.creer') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if char_length(texte) < 2 then
    return;
  end if;
  return query
  select cl.id, cl.prenom, cl.nom, cl.telephone, cl.carte_fidelite, prive.points_client(cl.id), cl.profil_remise_id
  from public.clients cl
  where cl.restaurant_id = restaurant and cl.anonymise_le is null
    and (position(texte in lower(concat_ws(' ', cl.prenom, cl.nom))) > 0
      or position(texte in lower(concat_ws(' ', cl.nom, cl.prenom))) > 0
      or position(texte in lower(cl.carte_fidelite)) > 0
      or (char_length(chiffres) >= 3 and texte ~ '^[+0-9 .-]+$'
          and position(chiffres in regexp_replace(cl.telephone, '\D', '', 'g')) > 0))
  order by (lower(cl.carte_fidelite) = texte) desc nulls last,
    (select max(c.cree_le) from public.commandes c where c.client_id = cl.id) desc nulls last, cl.cree_le desc
  limit 6;
end;
$$;
revoke execute on function public.chercher_clients(uuid, text) from public, anon;
grant execute on function public.chercher_clients(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Ajouts aux fonctions en place : le reste de chaque fonction ne change pas.
-- La migration s'arrête si le texte attendu n'y est pas.
-- -----------------------------------------------------------------------------
do $migration$
declare
  ajout record;
  definition text;
begin
  for ajout in
    select * from (values
      ('prive.appliquer_avantages(uuid, jsonb)', '  solde integer;
begin', '  solde integer;
  accordee record;
begin'),
      -- Remise choisie à la caisse ; une commande en ligne ne peut pas en demander.
      ('prive.appliquer_avantages(uuid, jsonb)', '  if avec_points then
    select p.fidelite_depuis', '  if c.origine = ''caisse'' and jsonb_typeof(contenu -> ''remise'') = ''object'' then
    if code_saisi is not null then
      raise exception ''Code promo ou remise : une seule réduction par commande'' using errcode = ''22023'';
    end if;
    select * into accordee from prive.calculer_remise(commande, contenu -> ''remise'', c.total);
    reduction := accordee.montant;
    motifs := motifs || accordee.motif;
    update public.commandes set remise_libelle = accordee.libelle, remise_profil_id = accordee.profil,
      remise_employe_id = accordee.employe where id = commande;
  end if;

  if avec_points then
    select p.fidelite_depuis'),
      ('prive.enregistrer_commande(uuid, jsonb, public.origine_commande)',
        '(c.code_promo is not null or c.points_utilises > 0)', 'c.remise > 0'),
      ('public.emettre_ticket(uuid)', '''remise_points'', c.remise_points,',
        '''remise_libelle'', c.remise_libelle, ''remise_points'', c.remise_points,'),
      ('prive.contenu_bon(uuid, public.document_impression, uuid, uuid)', '''remise_points'', case when document',
        '''remise_libelle'', case when document = ''ticket_client'' then c.remise_libelle end,
    ''remise_points'', case when document'),
      ('public.suivi_commande(text)', '''remise_points'', c.remise_points,',
        '''remise_libelle'', c.remise_libelle, ''remise_points'', c.remise_points,'),
      ('public.fiche_client(uuid)', '''carte_fidelite'', cl.carte_fidelite,',
        '''carte_fidelite'', cl.carte_fidelite, ''profil_remise_id'', cl.profil_remise_id,
    ''profil_remise'', (select p.nom from public.profils_remise p where p.id = cl.profil_remise_id),')
    ) as a (fonction, avant, apres)
  loop
    definition := pg_get_functiondef(ajout.fonction::regprocedure);
    if position(ajout.avant in definition) = 0 then
      raise exception 'Texte introuvable dans %', ajout.fonction;
    end if;
    execute replace(definition, ajout.avant, ajout.apres);
  end loop;
end;
$migration$;
