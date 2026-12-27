-- =============================================================================
-- Parcours client de la borne (R17.23)
-- Sur place ou à emporter, sans compte ni coordonnées obligatoires. La commande se paie au comptoir :
-- son ticket s'imprime tout de suite et elle part en préparation dès qu'elle est payée.
-- Additive : aucune donnée supprimée. L'application déjà en ligne continue de fonctionner.
-- =============================================================================

-- Comment le client de la borne compte payer ; null pour les autres commandes.
alter table public.commandes
  add column paiement_prevu text check (paiement_prevu in ('comptoir', 'carte'));

-- Borne d'un restaurant : la clé qui autorise un appareil à commander, et son imprimante.
create table public.bornes (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  jeton text not null unique default prive.nouveau_jeton_qr(),
  -- null : imprimante choisie automatiquement.
  imprimante_id uuid,
  cree_le timestamptz not null default now(),
  foreign key (restaurant_id, imprimante_id) references public.imprimantes (restaurant_id, id)
    on delete set null (imprimante_id)
);
alter table public.bornes enable row level security;
create policy bornes_gestion on public.bornes for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'materiel.gerer')))
  with check ((select prive.a_permission(restaurant_id, 'materiel.gerer')));
revoke all on public.bornes from anon, authenticated;
grant select on public.bornes to authenticated;
grant update (imprimante_id) on public.bornes to authenticated;
grant select, insert, update, delete on public.bornes to service_role;

insert into public.bornes (restaurant_id) select r.id from public.restaurants r;

create or replace function prive.borne_nouveau_restaurant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.bornes (restaurant_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
revoke execute on function prive.borne_nouveau_restaurant() from public;
create trigger restaurants_borne after insert on public.restaurants
  for each row execute function prive.borne_nouveau_restaurant();

-- L'appareil est-il une borne de ce restaurant ? Il a la clé, ou un employé y est connecté.
create or replace function prive.borne_autorisee(restaurant uuid, jeton_borne text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.bornes b where b.restaurant_id = restaurant and b.jeton = jeton_borne)
    or coalesce(prive.a_permission(restaurant, 'commandes.creer'), false);
$$;
revoke execute on function prive.borne_autorisee(uuid, text) from public;

-- Adresse du restaurant derrière la clé d'une borne (null si la clé n'est pas valable).
create or replace function public.borne_restaurant(jeton_borne text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select r.slug from public.bornes b join public.restaurants r on r.id = b.restaurant_id where b.jeton = jeton_borne;
$$;
revoke execute on function public.borne_restaurant(text) from public;
grant execute on function public.borne_restaurant(text) to anon, authenticated;

-- Ce que la borne doit savoir pour son parcours.
create or replace function public.reglages_borne(slug_restaurant text, jeton_borne text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'autorisee', prive.borne_autorisee(r.id, jeton_borne),
    'fidelite', p.fidelite_depuis is not null,
    'moyens', coalesce((select jsonb_agg(m.code order by m.position) from public.moyens_paiement m
                        where m.restaurant_id = r.id and m.actif), '[]'::jsonb))
  from public.restaurants r join public.parametres_restaurants p on p.restaurant_id = r.id
  where r.slug = slug_restaurant and prive.visible_marketplace(r.id);
$$;
revoke execute on function public.reglages_borne(text, text) from public;
grant execute on function public.reglages_borne(text, text) to anon, authenticated;

-- Un mode est ouvert à la borne pendant ses horaires ; sans horaires propres, pendant ceux du restaurant.
create or replace function prive.borne_ouverte(restaurant uuid, mode_choisi public.mode_commande)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (select 1 from public.horaires_restaurants h
                           where h.restaurant_id = restaurant and h.mode = mode_choisi)
    then public.restaurant_ouvert(restaurant, mode_choisi, now())
    else prive.ouvert_maintenant(restaurant) end;
$$;
revoke execute on function prive.borne_ouverte(uuid, public.mode_commande) from public;

-- Ticket du client, imprimé dès la validation, sans attendre le paiement ni la préparation.
-- Rend vrai si une imprimante est prête à le sortir (Print Bridge connecté).
create or replace function prive.imprimer_ticket_borne(commande uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c record;
  imprimante record;
  regle uuid;
begin
  select co.restaurant_id, co.paiement_prevu into c from public.commandes co where co.id = commande;
  -- L'imprimante de la borne, sinon celle qui sort déjà les bons des clients, sinon la première.
  select i.id, i.pont_id into imprimante
  from public.imprimantes i
  left join public.bornes b on b.restaurant_id = i.restaurant_id and b.imprimante_id = i.id
  where i.restaurant_id = c.restaurant_id and i.usage = 'ticket' and prive.imprimante_utilisable(i.id)
    and (i.impression_auto or b.imprimante_id is not null)
  order by (b.imprimante_id is not null) desc,
    exists (select 1 from public.regles_impression rg
            where rg.imprimante_id = i.id and rg.actif and rg.document = 'ticket_client') desc, i.cree_le, i.id
  limit 1;
  if not found then
    return false;
  end if;
  -- Même identifiant que le bon automatique de cette imprimante : il ne sortira pas une seconde fois
  -- quand la commande partira en préparation.
  select rg.id into regle from public.regles_impression rg
  where rg.imprimante_id = imprimante.id and rg.actif and rg.document = 'ticket_client'
    and rg.declencheur = 'commande_validee' and rg.poste_id is null and rg.categorie_id is null
  order by rg.cree_le limit 1;
  insert into public.files_impression (restaurant_id, imprimante_id, commande_id, regle_id, document, contenu,
    cle_unicite, cree_par)
  values (c.restaurant_id, imprimante.id, commande, regle, 'ticket_client',
    prive.contenu_bon(commande, 'ticket_client') || jsonb_build_object('paiement_prevu', c.paiement_prevu),
    case when regle is null then 'borne:' || commande else 'auto:' || commande || ':' || regle || ':1' end, null)
  on conflict (cle_unicite) do nothing;
  return exists (select 1 from public.appareils a
    where a.restaurant_id = c.restaurant_id and a.type = 'pont_impression' and a.revoque_le is null
      and (imprimante.pont_id is null or a.id = imprimante.pont_id)
      and a.derniere_activite_le > now() - interval '2 minutes');
end;
$$;
revoke execute on function prive.imprimer_ticket_borne(uuid) from public;

-- Commande passée sur la borne.
-- contenu : { "cle", "mode": "sur_place" ou "emporter", "paiement": "comptoir" ou "carte",
--             "client": { "telephone", "email" }, "carte_fidelite", "code_promo", "lignes" }
create or replace function public.commander_a_la_borne(slug_restaurant text, jeton_borne text, contenu jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.restaurants;
  mode_choisi public.mode_commande;
  paiement text := contenu ->> 'paiement';
  telephone_saisi text;
  email_saisi text;
  carte text;
  refus text;
  resultat record;
  c record;
  client uuid;
begin
  select * into r from public.restaurants x where x.slug = slug_restaurant;
  if r.id is null or not prive.visible_marketplace(r.id) then
    raise exception 'Restaurant introuvable' using errcode = 'P0002';
  end if;
  if not prive.borne_autorisee(r.id, jeton_borne) then
    raise exception 'Cette borne n''est pas activée. Adressez-vous au comptoir' using errcode = '22023';
  end if;
  if r.commandes_en_ligne_fermees_jusqu_au > now() then
    raise exception 'La borne est momentanément fermée. Adressez-vous au comptoir' using errcode = '22023';
  end if;

  if contenu ->> 'mode' = 'sur_place' then
    mode_choisi := 'sur_place';
  elsif contenu ->> 'mode' = 'emporter' then
    -- « À emporter » de la caisse, sinon celui du menu en ligne : c'est le même pour le client.
    select m.mode into mode_choisi from public.modes_commande m
    where m.restaurant_id = r.id and m.actif and m.mode in ('emporter', 'click_collect')
    order by prive.borne_ouverte(r.id, m.mode) desc, m.mode = 'emporter' desc limit 1;
  end if;
  if mode_choisi is null or not exists (select 1 from public.modes_commande m
      where m.restaurant_id = r.id and m.mode = mode_choisi and m.actif) then
    raise exception 'Ce mode de commande n''est pas disponible à la borne' using errcode = '22023';
  end if;
  if not prive.borne_ouverte(r.id, mode_choisi) then
    raise exception 'Le restaurant est fermé à cette heure-là' using errcode = '22023';
  end if;

  if paiement is null or paiement not in ('comptoir', 'carte') then
    raise exception 'Choisissez le mode de paiement' using errcode = '22023';
  end if;
  if paiement = 'carte' and not exists (select 1 from public.moyens_paiement m
      where m.restaurant_id = r.id and m.actif and m.code = 'carte_bancaire') then
    raise exception 'Le paiement par carte n''est pas disponible' using errcode = '22023';
  end if;

  telephone_saisi := nullif(btrim(regexp_replace(coalesce(contenu -> 'client' ->> 'telephone', ''), '\s+', ' ', 'g')), '');
  if telephone_saisi is not null and telephone_saisi !~ '^\+?[0-9 ]{6,20}$' then
    raise exception 'Indiquez un numéro de téléphone valide' using errcode = '22023';
  end if;
  email_saisi := nullif(lower(btrim(coalesce(contenu -> 'client' ->> 'email', ''))), '');
  if email_saisi is not null and (char_length(email_saisi) > 254
      or email_saisi !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
  end if;
  if exists (select 1 from public.parametres_restaurants p
             where p.restaurant_id = r.id and p.fidelite_depuis is not null) then
    carte := nullif(upper(btrim(regexp_replace(coalesce(contenu ->> 'carte_fidelite', ''), '\s+', ' ', 'g'))), '');
  end if;

  -- Une borne laissée sans surveillance ne remplit pas la file du restaurant.
  if (select count(*) from public.commandes x
      where x.restaurant_id = r.id and x.origine = 'borne' and x.statut = 'en_attente'
        and x.statut_paiement = 'non_payee' and x.cree_le > now() - interval '10 minutes') >= 40 then
    raise exception 'Trop de commandes en attente. Adressez-vous au comptoir' using errcode = '22023';
  end if;

  if nullif(btrim(coalesce(contenu ->> 'code_promo', '')), '') is not null then
    refus := prive.essayer_code_promo(r.id, contenu ->> 'code_promo');
    if refus is not null then
      return jsonb_build_object('erreur', refus);
    end if;
  end if;

  -- Seuls ces champs passent : ni table, ni livraison, ni heure, ni points depuis la borne.
  select * into resultat from prive.enregistrer_commande(r.id,
    jsonb_build_object('cle', contenu ->> 'cle', 'mode', mode_choisi,
      'client', jsonb_build_object('telephone', telephone_saisi),
      'carte_fidelite', carte, 'code_promo', contenu ->> 'code_promo', 'lignes', contenu -> 'lignes'),
    'borne');

  select x.client_id, x.paiement_prevu into c from public.commandes x where x.id = resultat.id for update;
  -- Une validation déjà enregistrée (double envoi) n'est pas modifiée une seconde fois.
  if c.paiement_prevu is null then
    client := c.client_id;
    if client is null and email_saisi is not null then
      select cl.id into client from public.clients cl
      where cl.restaurant_id = r.id and cl.anonymise_le is null and lower(cl.email) = email_saisi
      order by cl.cree_le limit 1;
      if client is null then
        insert into public.clients (restaurant_id, email) values (r.id, email_saisi) returning id into client;
      end if;
    end if;
    -- Carte jamais vue et client inconnu : elle ouvre une fiche, comme à la caisse (R16.6). Une carte
    -- n'est pas rattachée ici à un client déjà connu : son numéro saisi ne prouve pas que c'est lui.
    if client is null and carte is not null then
      insert into public.clients (restaurant_id, carte_fidelite) values (r.id, carte)
      on conflict (restaurant_id, carte_fidelite) where carte_fidelite is not null
      do update set carte_fidelite = excluded.carte_fidelite returning id into client;
    end if;
    -- « cree_par » vide : la commande est celle du client, pas de l'employé connecté sur la borne.
    update public.commandes set client_id = client, paiement_prevu = paiement, email_client = email_saisi,
      cree_par = null where id = resultat.id;
    perform prive.solder_commande_offerte(resultat.id);
  end if;

  return jsonb_build_object('numero', resultat.numero, 'code_suivi', resultat.code_suivi,
    'numero_affiche', (select x.numero_affiche from public.commandes x where x.id = resultat.id),
    'restaurant', r.nom, 'email', email_saisi, 'ticket', prive.imprimer_ticket_borne(resultat.id));
end;
$$;
revoke execute on function public.commander_a_la_borne(text, text, jsonb) from public;
grant execute on function public.commander_a_la_borne(text, text, jsonb) to anon, authenticated;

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
      -- Payée au comptoir, la commande de la borne part en préparation, quelle que soit la politique (R8.6).
      ('prive.actualiser_paiement(uuid)', 'and nouveau = ''payee''));',
        'and nouveau = ''payee'')
    or (c.origine::text = ''borne'' and nouveau = ''payee''));'),
      ('prive.solder_commande_offerte(uuid)', 'if c.origine = ''caisse'' then',
        'if c.origine::text in (''caisse'', ''borne'') then'),
      -- La carte saisie à la borne désigne le client ; le compte connecté sur l'appareil, jamais.
      ('prive.appliquer_avantages(uuid, jsonb)', 'if c.origine = ''caisse'' or client is null then',
        'if c.origine::text in (''caisse'', ''borne'') or client is null then'),
      ('prive.appliquer_avantages(uuid, jsonb)', '  if c.origine <> ''caisse'' then
    client := coalesce(prive.client_connecte',
        '  if c.origine::text not in (''caisse'', ''borne'') then
    client := coalesce(prive.client_connecte')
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
