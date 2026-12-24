-- =============================================================================
-- Points de fidélité (R16.7)
-- Chaque tranche de 10 € (ou 6 500 FCFA) payée donne 10 points au client.
-- 100 points donnent 10 € (ou 6 500 FCFA) de réduction sur une commande suivante.
-- Additive : aucune donnée supprimée. L'application déjà en ligne continue de fonctionner.
-- =============================================================================

-- Date depuis laquelle les commandes donnent des points ; null : fidélité désactivée.
alter table public.parametres_restaurants add column fidelite_depuis timestamptz default now();
grant update (fidelite_depuis) on public.parametres_restaurants to authenticated;

alter table public.clients
  add column carte_fidelite text check (char_length(carte_fidelite) between 3 and 30);
create unique index clients_carte_fidelite on public.clients (restaurant_id, carte_fidelite)
  where carte_fidelite is not null;
create index clients_telephone_chiffres on public.clients (restaurant_id, (regexp_replace(telephone, '\D', '', 'g')));
create index clients_utilisateur on public.clients (utilisateur_id, restaurant_id) where utilisateur_id is not null;

-- « remise » comprend la réduction des points ; remise_points en donne la part.
alter table public.commandes
  add column points_utilises integer not null default 0 check (points_utilises >= 0),
  add column remise_points integer not null default 0 check (remise_points >= 0);

-- Le solde d'un client est la somme de ses mouvements : rien n'est jamais écrasé.
create table public.mouvements_fidelite (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  client_id uuid not null,
  commande_id uuid not null,
  type text not null check (type in ('gain', 'utilisation')),
  points integer not null check (points <> 0),
  le timestamptz not null default now(),
  foreign key (restaurant_id, client_id) references public.clients (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, commande_id) references public.commandes (restaurant_id, id) on delete cascade
);
create index mouvements_fidelite_client on public.mouvements_fidelite (restaurant_id, client_id);
create index mouvements_fidelite_commande on public.mouvements_fidelite (restaurant_id, commande_id);
alter table public.mouvements_fidelite enable row level security;
create policy mouvements_fidelite_lecture on public.mouvements_fidelite for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'clients.gerer'))
      or (select prive.a_permission(restaurant_id, 'commandes.creer')));
revoke all on public.mouvements_fidelite from anon, authenticated;
grant select on public.mouvements_fidelite to authenticated;
grant select, insert, update, delete on public.mouvements_fidelite to service_role;

-- Montant d'une tranche (10 points), et valeur de 100 points, dans l'unité minimale de la devise.
-- Même table que MONTANTS_FIDELITE (packages/shared).
create or replace function prive.montant_fidelite(devise text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case devise when 'EUR' then 1000 when 'MAD' then 10000 else 6500 end;
$$;
revoke execute on function prive.montant_fidelite(text) from public;

create or replace function prive.points_client(client uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(coalesce(sum(m.points), 0), 0)::integer from public.mouvements_fidelite m where m.client_id = client;
$$;
revoke execute on function prive.points_client(uuid) from public;

-- Fiche du client connecté dans ce restaurant : fiche liée à son compte, ou fiche où l'équipe a noté
-- son adresse e-mail, si elle est confirmée. Le téléphone saisi en ligne ne prouve rien : il ne suffit pas.
create or replace function prive.client_connecte(restaurant uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cl.id from public.clients cl
  where cl.restaurant_id = restaurant and cl.anonymise_le is null and (select auth.uid()) is not null
    and (cl.utilisateur_id = (select auth.uid())
      or (cl.utilisateur_id is null and lower(cl.email) = (select lower(u.email) from auth.users u
            where u.id = (select auth.uid()) and u.email_confirmed_at is not null)))
  order by (cl.utilisateur_id is not null) desc, cl.cree_le
  limit 1;
$$;
revoke execute on function prive.client_connecte(uuid) from public;

-- Accorde les points d'une commande à son état : payée, annulée, remboursée, remise changée.
-- Seule la différence avec les mouvements déjà écrits est ajoutée.
create or replace function prive.actualiser_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reglage record;
  deja integer;
  cible integer := 0;
  net integer;
  utilisation record;
begin
  -- Points utilisés : rendus si la commande est annulée ou remboursée, ou si une autre remise les remplace.
  select m.client_id, -sum(m.points)::integer as points into utilisation
  from public.mouvements_fidelite m
  where m.restaurant_id = new.restaurant_id and m.commande_id = new.id and m.type = 'utilisation'
  group by m.client_id;
  if found and utilisation.points > 0
     and (new.statut = 'annulee' or new.statut_paiement = 'remboursee' or new.points_utilises = 0) then
    insert into public.mouvements_fidelite (restaurant_id, client_id, commande_id, type, points)
    values (new.restaurant_id, utilisation.client_id, new.id, 'utilisation', utilisation.points);
  end if;

  if new.client_id is null then
    return null;
  end if;
  select p.fidelite_depuis, prive.montant_fidelite(r.devise) as tranche into reglage
  from public.restaurants r join public.parametres_restaurants p on p.restaurant_id = r.id
  where r.id = new.restaurant_id;
  select coalesce(sum(m.points), 0)::integer into deja from public.mouvements_fidelite m
  where m.restaurant_id = new.restaurant_id and m.commande_id = new.id and m.type = 'gain';
  -- Ce que le client a payé pour les produits, sans les frais de livraison.
  if new.statut <> 'annulee' and (new.statut_paiement = 'payee' or new.montant_rembourse > 0) then
    net := new.total - new.remise;
    if new.montant_rembourse > 0 then
      net := least(net, new.montant_paye - new.montant_rembourse);
    end if;
    cible := greatest(net - new.frais_livraison, 0) / reglage.tranche * 10;
  end if;
  if new.test or reglage.fidelite_depuis is null or new.cree_le < reglage.fidelite_depuis then
    cible := least(cible, deja);
  end if;
  if cible = deja then
    return null;
  end if;
  insert into public.mouvements_fidelite (restaurant_id, client_id, commande_id, type, points)
  values (new.restaurant_id, new.client_id, new.id, 'gain', cible - deja);

  -- Première commande en ligne payée d'un compte : la fiche lui revient si elle n'a servi qu'à lui.
  if cible > 0 and new.origine <> 'caisse' and new.cree_par is not null then
    update public.clients cl set utilisateur_id = new.cree_par
    where cl.id = new.client_id and cl.utilisateur_id is null and cl.anonymise_le is null
      and cl.carte_fidelite is null
      and not exists (select 1 from public.commandes c where c.client_id = cl.id
                      and (c.origine = 'caisse' or c.cree_par is distinct from new.cree_par))
      and not exists (select 1 from public.clients autre where autre.restaurant_id = new.restaurant_id
                      and autre.utilisateur_id = new.cree_par);
  end if;
  return null;
end;
$$;
revoke execute on function prive.actualiser_points() from public;
create trigger commandes_points_fidelite
  after update of statut, statut_paiement, total, remise, frais_livraison, montant_paye, montant_rembourse,
    points_utilises, client_id on public.commandes
  for each row execute function prive.actualiser_points();

-- La carte s'efface avec les coordonnées (R16.5).
create or replace function prive.effacer_carte_anonymisee()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.anonymise_le is not null then
    new.carte_fidelite := null;
  end if;
  return new;
end;
$$;
revoke execute on function prive.effacer_carte_anonymisee() from public;
create trigger clients_carte_anonymisee before update of anonymise_le on public.clients
  for each row execute function prive.effacer_carte_anonymisee();

-- Carte de fidélité, code promo puis points, posés avant l'impression des bons.
create or replace function prive.appliquer_avantages(commande uuid, contenu jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c record;
  promo record;
  code_saisi text := nullif(btrim(coalesce(contenu ->> 'code_promo', '')), '');
  carte text := nullif(upper(btrim(regexp_replace(coalesce(contenu ->> 'carte_fidelite', ''), '\s+', ' ', 'g'))), '');
  avec_points boolean := coalesce(contenu ->> 'utiliser_points', '') = 'true';
  refus text;
  reduction integer := 0;
  reduction_points integer := 0;
  motifs text[] := '{}';
  client uuid;
  proprietaire_carte uuid;
  depuis timestamptz;
  solde integer;
begin
  select co.restaurant_id, co.total, co.client_id, co.origine, co.prenom_client, co.nom_client, r.devise into c
  from public.commandes co join public.restaurants r on r.id = co.restaurant_id where co.id = commande;
  client := c.client_id;

  if carte is not null then
    if carte !~ '^[A-Z0-9][A-Z0-9 -]{2,29}$' then
      raise exception 'Code de carte de fidélité invalide' using errcode = '22023';
    end if;
    update public.commandes set carte_fidelite = carte where id = commande;
    select cl.id into proprietaire_carte from public.clients cl
    where cl.restaurant_id = c.restaurant_id and cl.carte_fidelite = carte;
    if proprietaire_carte is not null then
      -- À la caisse, la carte présentée désigne le client.
      if c.origine = 'caisse' or client is null then
        client := proprietaire_carte;
      end if;
    elsif c.origine = 'caisse' then
      if client is null then
        insert into public.clients (restaurant_id, prenom, nom, carte_fidelite)
        values (c.restaurant_id, c.prenom_client, c.nom_client, carte) returning id into client;
      else
        update public.clients set carte_fidelite = carte where id = client;
      end if;
    end if;
  end if;
  -- En ligne, la commande d'un compte connu va sur sa fiche, quel que soit le téléphone saisi.
  if c.origine <> 'caisse' then
    client := coalesce(prive.client_connecte(c.restaurant_id), client);
  end if;
  if client is distinct from c.client_id then
    update public.commandes set client_id = client where id = commande;
  end if;

  if code_saisi is not null then
    refus := prive.refus_code_promo(c.restaurant_id, code_saisi);
    if refus is not null then
      raise exception '%', refus using errcode = '22023';
    end if;
    select cp.id, cp.code, cp.pourcentage into promo from public.codes_promo cp
    where cp.restaurant_id = c.restaurant_id and cp.code = code_saisi;
    reduction := round(c.total::numeric * promo.pourcentage / 100)::integer;
    motifs := motifs || format('Code promo %s (%s %%)', promo.code, promo.pourcentage);
    update public.commandes set code_promo_id = promo.id, code_promo = promo.code,
      code_promo_pourcentage = promo.pourcentage where id = commande;
  end if;

  if avec_points then
    select p.fidelite_depuis into depuis from public.parametres_restaurants p where p.restaurant_id = c.restaurant_id;
    if depuis is null then
      raise exception 'Les points de fidélité ne sont pas activés' using errcode = '22023';
    end if;
    -- En ligne, seul le titulaire connecté dépense ses points.
    if c.origine <> 'caisse' then
      client := prive.client_connecte(c.restaurant_id);
    end if;
    if client is null then
      raise exception '%', case when c.origine = 'caisse' then 'Choisissez le client pour utiliser ses points'
        else 'Connectez-vous pour utiliser vos points' end using errcode = '22023';
    end if;
    -- Deux commandes en même temps ne dépensent pas deux fois les mêmes points.
    perform 1 from public.clients cl where cl.id = client for update;
    solde := prive.points_client(client);
    if solde < 100 then
      raise exception 'Il faut 100 points pour la réduction (solde : %)', solde using errcode = '22023';
    end if;
    reduction_points := prive.montant_fidelite(c.devise);
    if c.total - reduction < reduction_points then
      raise exception 'La commande est trop petite pour utiliser 100 points' using errcode = '22023';
    end if;
    insert into public.mouvements_fidelite (restaurant_id, client_id, commande_id, type, points)
    values (c.restaurant_id, client, commande, 'utilisation', -100);
    motifs := motifs || '100 points de fidélité'::text;
  end if;

  if cardinality(motifs) > 0 then
    update public.commandes set remise = reduction + reduction_points,
      motif_remise = array_to_string(motifs, ' + '),
      points_utilises = case when avec_points then 100 else 0 end, remise_points = reduction_points,
      total_tva = (select coalesce(sum(round(l.prix_unitaire::numeric * l.quantite
        * (c.total - reduction - reduction_points) / nullif(c.total, 0) * l.tva_pdm / (10000 + l.tva_pdm))), 0)::integer
        from public.lignes_commande l where l.commande_id = commande)
    where id = commande;
  end if;
end;
$$;
revoke execute on function prive.appliquer_avantages(uuid, jsonb) from public;

-- Caisse : retrouver un client par nom, téléphone ou carte, avec ses points.
create or replace function public.chercher_clients(restaurant uuid, recherche text)
returns table (id uuid, prenom text, nom text, telephone text, carte_fidelite text, points integer)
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
  select cl.id, cl.prenom, cl.nom, cl.telephone, cl.carte_fidelite, prive.points_client(cl.id)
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

-- En ligne : règle active ou non, et points du client connecté (null si sa fiche n'est pas reconnue).
create or replace function public.mes_points_fidelite(restaurant uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('points', case when moi.id is not null then prive.points_client(moi.id) end)
  from public.parametres_restaurants p, (select prive.client_connecte(restaurant) as id) moi
  where p.restaurant_id = restaurant and p.fidelite_depuis is not null and prive.visible_marketplace(restaurant);
$$;
revoke execute on function public.mes_points_fidelite(uuid) from public;
grant execute on function public.mes_points_fidelite(uuid) to anon, authenticated;

-- Fiche d'une commande : solde du client et points de cette commande.
create or replace function public.points_commande(commande uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('solde', prive.points_client(c.client_id),
    'gagnes', coalesce((select sum(m.points) from public.mouvements_fidelite m
                        where m.commande_id = c.id and m.type = 'gain'), 0))
  from public.commandes c join public.parametres_restaurants p on p.restaurant_id = c.restaurant_id
  where c.id = commande and c.client_id is not null
    and (p.fidelite_depuis is not null or c.points_utilises > 0
      or exists (select 1 from public.mouvements_fidelite m where m.commande_id = c.id))
    and (prive.a_permission(c.restaurant_id, 'commandes.creer') or prive.a_permission(c.restaurant_id, 'clients.gerer')
      or prive.voit_caisse(c.restaurant_id));
$$;
revoke execute on function public.points_commande(uuid) from public, anon;
grant execute on function public.points_commande(uuid) to authenticated;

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
      -- « 77 123 45 67 » et « 771234567 » sont le même client.
      ('prive.enregistrer_commande(uuid, jsonb, public.origine_commande)',
        '      insert into public.clients as cl (restaurant_id, prenom, nom, telephone)',
        '      telephone_saisi := coalesce((select x.telephone from public.clients x
        where x.restaurant_id = restaurant
          and regexp_replace(x.telephone, ''\D'', '''', ''g'') = regexp_replace(telephone_saisi, ''\D'', '''', ''g'')
        order by (x.telephone = telephone_saisi) desc, x.cree_le limit 1), telephone_saisi);
      insert into public.clients as cl (restaurant_id, prenom, nom, telephone)'),
      ('prive.enregistrer_commande(uuid, jsonb, public.origine_commande)',
        'where c.id = nouvelle_commande and c.code_promo is not null;',
        'where c.id = nouvelle_commande and (c.code_promo is not null or c.points_utilises > 0);'),
      ('public.appliquer_remise(uuid, public.type_remise, integer, text)',
        'code_promo_pourcentage = null,', 'code_promo_pourcentage = null, points_utilises = 0, remise_points = 0,'),
      ('public.emettre_ticket(uuid)', '''carte_fidelite'', c.carte_fidelite,',
        '''carte_fidelite'', c.carte_fidelite, ''remise_points'', c.remise_points, ''points_utilises'', c.points_utilises,
      ''points'', public.points_commande(c.id),'),
      ('prive.contenu_bon(uuid, public.document_impression, uuid, uuid)',
        '''code_promo'', case when document = ''ticket_client'' then c.code_promo end,',
        '''code_promo'', case when document = ''ticket_client'' then c.code_promo end,
    ''remise_points'', case when document = ''ticket_client'' and c.remise_points > 0 then c.remise_points end,
    ''points_utilises'', case when document = ''ticket_client'' and c.points_utilises > 0 then c.points_utilises end,'),
      ('public.suivi_commande(text)', '''code_promo'', c.code_promo,',
        '''code_promo'', c.code_promo, ''remise_points'', c.remise_points, ''points_utilises'', c.points_utilises,
    ''points_gagnes'', coalesce((select sum(m.points) from public.mouvements_fidelite m
                                where m.commande_id = c.id and m.type = ''gain''), 0),'),
      ('public.fiche_client(uuid)', '''compte_connecte'', cl.utilisateur_id is not null,',
        '''compte_connecte'', cl.utilisateur_id is not null, ''carte_fidelite'', cl.carte_fidelite,
    ''points'', prive.points_client(cl.id),'),
      ('public.mes_donnees()', '''consentement_marketing'', cl.consentement_marketing)',
        '''consentement_marketing'', cl.consentement_marketing, ''carte_fidelite'', cl.carte_fidelite,
        ''points_fidelite'', prive.points_client(cl.id))')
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
