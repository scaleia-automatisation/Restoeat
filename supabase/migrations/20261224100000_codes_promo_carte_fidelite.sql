-- =============================================================================
-- Codes promo (R9.19) et carte de fidélité (R16.6)
-- Le propriétaire crée des codes à 4 chiffres avec un pourcentage et des dates de validité.
-- La réduction porte sur les produits (pas sur les frais de livraison) et s'enregistre comme
-- une remise : « total » reste le montant avant remise, le client paie total - remise.
-- =============================================================================

create table public.codes_promo (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  code text not null check (code ~ '^[0-9]{4}$'),
  pourcentage smallint not null check (pourcentage between 1 and 100),
  -- Jours inclus, dans le fuseau du restaurant.
  debut_le date not null,
  fin_le date not null,
  actif boolean not null default true,
  cree_par uuid references public.utilisateurs (id) on delete set null default auth.uid(),
  cree_le timestamptz not null default now(),
  unique (restaurant_id, code),
  check (fin_le >= debut_le)
);

alter table public.codes_promo enable row level security;
create policy codes_promo_gestion on public.codes_promo for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));
revoke all on public.codes_promo from anon, authenticated;
grant select, delete on public.codes_promo to authenticated;
grant insert (restaurant_id, code, pourcentage, debut_le, fin_le) on public.codes_promo to authenticated;
grant update (actif) on public.codes_promo to authenticated;
grant select, insert, update, delete on public.codes_promo to service_role;

-- La commande garde une copie du code : elle reste lisible si le code est supprimé.
alter table public.commandes
  add column code_promo_id uuid references public.codes_promo (id) on delete set null,
  add column code_promo text check (code_promo ~ '^[0-9]{4}$'),
  add column code_promo_pourcentage smallint check (code_promo_pourcentage between 1 and 100),
  add column carte_fidelite text check (char_length(carte_fidelite) between 3 and 30);
create index commandes_code_promo on public.commandes (code_promo_id) where code_promo_id is not null;
create index commandes_carte_fidelite on public.commandes (restaurant_id, carte_fidelite)
  where carte_fidelite is not null;

-- Codes erronés saisis en ligne : il n'y a que 10 000 codes possibles, on limite les essais.
create table public.essais_codes_promo (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  le timestamptz not null default now()
);
create index essais_codes_promo_restaurant on public.essais_codes_promo (restaurant_id, le);
alter table public.essais_codes_promo enable row level security;
revoke all on public.essais_codes_promo from anon, authenticated;
grant select, insert, delete on public.essais_codes_promo to service_role;

-- Pourquoi un code ne peut pas servir aujourd'hui, ou null s'il est valable.
create or replace function prive.refus_code_promo(restaurant uuid, code_saisi text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p record;
begin
  select cp.actif, cp.debut_le, cp.fin_le, (now() at time zone r.fuseau_horaire)::date as aujourdhui into p
  from public.codes_promo cp join public.restaurants r on r.id = cp.restaurant_id
  where cp.restaurant_id = restaurant and cp.code = btrim(code_saisi);
  return case
    when not found then 'Code promo inconnu'
    when not p.actif or p.aujourdhui > p.fin_le then 'Ce code promo n''est plus valable'
    when p.aujourdhui < p.debut_le then 'Ce code promo n''est pas encore valable'
  end;
end;
$$;
revoke execute on function prive.refus_code_promo(uuid, text) from public;

-- Même réponse pour un client en ligne, avec au plus 30 essais ratés par restaurant en 10 minutes.
create or replace function prive.essayer_code_promo(restaurant uuid, code_saisi text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  refus text;
begin
  if (select count(*) from public.essais_codes_promo e
      where e.restaurant_id = restaurant and e.le > now() - interval '10 minutes') >= 30 then
    return 'Trop de codes essayés : réessayez dans quelques minutes';
  end if;
  refus := prive.refus_code_promo(restaurant, code_saisi);
  if refus is not null then
    delete from public.essais_codes_promo e where e.restaurant_id = restaurant and e.le < now() - interval '1 day';
    insert into public.essais_codes_promo (restaurant_id) values (restaurant);
  end if;
  return refus;
end;
$$;
revoke execute on function prive.essayer_code_promo(uuid, text) from public;

-- Vérifie un code avant de valider la commande, pour montrer la réduction dans le panier.
-- Rend {"pourcentage": 10} ou {"erreur": "…"}.
create or replace function public.verifier_code_promo(restaurant uuid, code_saisi text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  refus text;
begin
  if prive.a_permission(restaurant, 'commandes.creer') then
    refus := prive.refus_code_promo(restaurant, code_saisi);
  elsif prive.visible_marketplace(restaurant) then
    refus := prive.essayer_code_promo(restaurant, code_saisi);
  else
    raise exception 'Restaurant introuvable' using errcode = 'P0002';
  end if;
  if refus is not null then
    return jsonb_build_object('erreur', refus);
  end if;
  return (select jsonb_build_object('pourcentage', cp.pourcentage) from public.codes_promo cp
          where cp.restaurant_id = restaurant and cp.code = btrim(code_saisi));
end;
$$;
revoke execute on function public.verifier_code_promo(uuid, text) from public;
grant execute on function public.verifier_code_promo(uuid, text) to anon, authenticated;

-- Carte de fidélité et réduction du code promo, posées par prive.enregistrer_commande juste après le
-- calcul du total : les bons imprimés à la création portent déjà le bon montant.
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
  refus text;
  reduction integer;
begin
  if carte is not null then
    if carte !~ '^[A-Z0-9][A-Z0-9 -]{2,29}$' then
      raise exception 'Code de carte de fidélité invalide' using errcode = '22023';
    end if;
    update public.commandes set carte_fidelite = carte where id = commande;
  end if;
  if code_saisi is null then
    return;
  end if;

  select co.restaurant_id, co.total into c from public.commandes co where co.id = commande;
  refus := prive.refus_code_promo(c.restaurant_id, code_saisi);
  if refus is not null then
    raise exception '%', refus using errcode = '22023';
  end if;
  select cp.id, cp.code, cp.pourcentage into promo from public.codes_promo cp
  where cp.restaurant_id = c.restaurant_id and cp.code = code_saisi;
  reduction := round(c.total::numeric * promo.pourcentage / 100)::integer;
  update public.commandes set remise = reduction,
    motif_remise = format('Code promo %s (%s %%)', promo.code, promo.pourcentage),
    code_promo_id = promo.id, code_promo = promo.code, code_promo_pourcentage = promo.pourcentage,
    total_tva = (select coalesce(sum(round(l.prix_unitaire::numeric * l.quantite * (c.total - reduction)
      / nullif(c.total, 0) * l.tva_pdm / (10000 + l.tva_pdm))), 0)::integer
      from public.lignes_commande l where l.commande_id = commande)
  where id = commande;
end;
$$;
revoke execute on function prive.appliquer_avantages(uuid, jsonb) from public;

-- Réduction de 100 % : plus rien à payer. À la caisse, la politique d'envoi en préparation s'applique
-- (R8.6) ; en ligne, le restaurant doit encore accepter la commande (R17.8).
create or replace function prive.solder_commande_offerte(commande uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select co.origine into c from public.commandes co
  where co.id = commande and co.remise > 0 and co.remise >= co.total and co.statut_paiement = 'non_payee';
  if not found then
    return;
  end if;
  if c.origine = 'caisse' then
    perform prive.actualiser_paiement(commande);
  else
    update public.commandes set statut_paiement = 'payee' where id = commande;
  end if;
end;
$$;
revoke execute on function prive.solder_commande_offerte(uuid) from public;

-- Enregistrement d'une commande : seule la fin change (avantages, historique de la remise).
CREATE OR REPLACE FUNCTION prive.enregistrer_commande(restaurant uuid, contenu jsonb, origine origine_commande)
 RETURNS TABLE(id uuid, numero integer, code_suivi text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  cle text := btrim(coalesce(contenu ->> 'cle', ''));
  mode_choisi public.mode_commande;
  programmee timestamptz := nullif(contenu ->> 'programmee_pour', '')::timestamptz;
  instant timestamptz;
  table_choisie uuid := nullif(contenu ->> 'table_id', '')::uuid;
  chevalet_choisi uuid := nullif(contenu ->> 'chevalet_id', '')::uuid;
  emplacement_lisible text;
  reglages record;
  client jsonb := coalesce(contenu -> 'client', 'null'::jsonb);
  prenom_saisi text;
  nom_saisi text;
  telephone_saisi text;
  client_trouve uuid;
  ligne jsonb;
  option_choisie jsonb;
  produit record;
  variante_id uuid;
  variante_nom text;
  variante_prix integer;
  choix record;
  etape record;
  indisponibles uuid[];
  quantite integer;
  quantite_option integer;
  montant_option integer;
  prix integer;
  tva integer;
  montant bigint;
  total_commande bigint := 0;
  total_tva_commande bigint := 0;
  vus uuid[];
  rang integer := 0;
  nouvelle_commande uuid;
  nouvelle_ligne uuid;
  attribue record;
  statut_initial public.statut_commande;
  livraison jsonb := coalesce(contenu -> 'livraison', 'null'::jsonb);
  adresse_saisie text;
  indications_saisies text;
  heure timestamptz;
begin
  if char_length(cle) not between 8 and 100 then
    raise exception 'Identifiant de validation manquant' using errcode = '22023';
  end if;
  -- Les validations en ligne ont leur propre espace de clés.
  if origine <> 'caisse' then
    cle := 'web:' || cle;
  end if;

  -- Double clic ou renvoi réseau : on rend la commande déjà enregistrée (R8.7).
  return query select c.id, c.numero, c.code_suivi from public.commandes c
    where c.restaurant_id = restaurant and c.cle_idempotence = cle;
  if found then
    return;
  end if;

  begin
    mode_choisi := (contenu ->> 'mode')::public.mode_commande;
  exception when invalid_text_representation then
    raise exception 'Mode de commande inconnu' using errcode = '22023';
  end;
  if mode_choisi is null or not exists (select 1 from public.modes_commande m
      where m.restaurant_id = restaurant and m.mode = mode_choisi and m.actif) then
    raise exception 'Ce mode de commande n''est pas activé' using errcode = '22023';
  end if;

  select p.politique_preparation, p.commandes_programmees_actives, p.delai_max_programmation_jours
  into reglages from public.parametres_restaurants p where p.restaurant_id = restaurant;

  -- Commande programmée (R8.2).
  if programmee is not null then
    -- À la caisse, l'employé peut toujours noter un retrait ou une livraison pour un autre jour (R8.11).
    if not coalesce(reglages.commandes_programmees_actives, false)
       and not (origine = 'caisse' and mode_choisi <> 'sur_place') then
      raise exception 'Les commandes programmées ne sont pas activées' using errcode = '22023';
    end if;
    if programmee <= now() or programmee > now() + make_interval(days => reglages.delai_max_programmation_jours) then
      raise exception 'Heure de programmation invalide' using errcode = '22023';
    end if;
  end if;
  instant := coalesce(programmee, now());

  -- Caisse : adresse de livraison et heure souhaitée (R8.11). En ligne, public.commander_en_ligne
  -- s'occupe de l'adresse et du créneau. Une version qui n'envoie pas « livraison » reste acceptée.
  if origine = 'caisse' and mode_choisi <> 'sur_place' then
    if mode_choisi = 'livraison' and contenu ? 'livraison' then
      adresse_saisie := nullif(btrim(coalesce(livraison ->> 'adresse', '')), '');
      if adresse_saisie is null or char_length(adresse_saisie) not between 5 and 300 then
        raise exception 'Indiquez l''adresse de livraison' using errcode = '22023';
      end if;
      indications_saisies := nullif(left(btrim(coalesce(livraison ->> 'indications', '')), 300), '');
    end if;
    -- Une commande programmée porte déjà son heure.
    if programmee is null then
      begin
        heure := nullif(contenu ->> 'heure_souhaitee', '')::timestamptz;
      exception when others then
        raise exception 'Heure souhaitée invalide' using errcode = '22023';
      end;
      if heure < now() - interval '5 minutes' then
        raise exception 'L''heure souhaitée est déjà passée : choisissez-en une autre' using errcode = '22023';
      elsif heure > now() + interval '24 hours' then
        raise exception 'Heure souhaitée invalide' using errcode = '22023';
      end if;
    end if;
  end if;

  -- Table ou chevalet : sur place seulement (R13.2), en Premium.
  if table_choisie is not null or chevalet_choisi is not null then
    if mode_choisi <> 'sur_place' then
      raise exception 'La table ou le chevalet ne concerne que le sur place' using errcode = '22023';
    end if;
    if not prive.fonctionnalite_active(restaurant, 'tables_chevalets') then
      raise exception 'Les tables et chevalets sont réservés à la formule Premium' using errcode = '42501';
    end if;
  end if;
  if table_choisie is not null then
    select t.nom into emplacement_lisible from public.tables_restaurant t
    where t.id = table_choisie and t.restaurant_id = restaurant and t.actif;
    if emplacement_lisible is null then
      raise exception 'Table inconnue' using errcode = '22023';
    end if;
    emplacement_lisible := 'Table ' || emplacement_lisible;
  end if;
  if chevalet_choisi is not null then
    select coalesce(emplacement_lisible || ' · ', '') || 'Chevalet ' || ch.numero into emplacement_lisible
    from public.chevalets ch where ch.id = chevalet_choisi and ch.restaurant_id = restaurant and ch.actif;
    if not found then
      raise exception 'Chevalet inconnu' using errcode = '22023';
    end if;
  end if;

  -- Client : retrouvé par son téléphone, sinon créé.
  if jsonb_typeof(client) = 'object' then
    prenom_saisi := nullif(btrim(client ->> 'prenom'), '');
    nom_saisi := nullif(btrim(client ->> 'nom'), '');
    telephone_saisi := nullif(regexp_replace(coalesce(client ->> 'telephone', ''), '\s+', ' ', 'g'), '');
    telephone_saisi := btrim(telephone_saisi);
    if telephone_saisi is not null then
      if telephone_saisi !~ '^\+?[0-9 ]{6,20}$' then
        raise exception 'Numéro de téléphone invalide' using errcode = '22023';
      end if;
      insert into public.clients as cl (restaurant_id, prenom, nom, telephone)
      values (restaurant, prenom_saisi, nom_saisi, telephone_saisi)
      on conflict (restaurant_id, telephone) where telephone is not null
      do update set prenom = case when origine = 'caisse' then coalesce(excluded.prenom, cl.prenom)
                                  else coalesce(cl.prenom, excluded.prenom) end,
                    nom = case when origine = 'caisse' then coalesce(excluded.nom, cl.nom)
                               else coalesce(cl.nom, excluded.nom) end
      returning cl.id, case when origine = 'caisse' then cl.prenom else prenom_saisi end,
        case when origine = 'caisse' then cl.nom else nom_saisi end
      into client_trouve, prenom_saisi, nom_saisi;
    end if;
  end if;

  if jsonb_typeof(contenu -> 'lignes') <> 'array'
     or jsonb_array_length(contenu -> 'lignes') not between 1 and 100 then
    raise exception 'La commande est vide' using errcode = '22023';
  end if;

  select coalesce(array_agg(e.cible_id), '{}') into indisponibles
  from prive.elements_indisponibles(restaurant, instant) e;

  statut_initial := case
    when programmee is not null then 'en_attente'
    when reglages.politique_preparation = 'immediate' then 'nouvelle'
    else 'en_attente' end;

  begin
    select * into attribue from prive.prochain_numero_commande(restaurant, now());
    insert into public.commandes (restaurant_id, numero, jour_service, mode, origine, programmee_pour, statut,
      client_id, prenom_client, nom_client, telephone_client, table_id, chevalet_id, emplacement,
      total, total_tva, instructions, cle_idempotence, cree_par,
      adresse_livraison, indications_livraison, heure_souhaitee)
    values (restaurant, attribue.numero, attribue.jour, mode_choisi, origine, programmee, statut_initial,
      client_trouve, prenom_saisi, nom_saisi, telephone_saisi, table_choisie, chevalet_choisi, emplacement_lisible,
      0, 0, nullif(left(btrim(coalesce(contenu ->> 'instructions', '')), 500), ''), cle, auth.uid(),
      adresse_saisie, indications_saisies, heure)
    returning commandes.id into nouvelle_commande;
  exception when unique_violation then
    -- Même validation reçue deux fois en même temps : la première l'emporte.
    return query select c.id, c.numero, c.code_suivi from public.commandes c
      where c.restaurant_id = restaurant and c.cle_idempotence = cle;
    return;
  end;

  for ligne in select value from jsonb_array_elements(contenu -> 'lignes') loop
    rang := rang + 1;
    quantite := coalesce((ligne ->> 'quantite')::integer, 0);
    if quantite not between 1 and 99 then
      raise exception 'Quantité invalide' using errcode = '22023';
    end if;
    select p.id, p.nom, p.prix, p.categorie_id, p.tva_sur_place_pdm, p.tva_emporter_pdm into produit
    from public.produits p
    where p.id = nullif(ligne ->> 'produit_id', '')::uuid and p.restaurant_id = restaurant
      and p.actif and p.archive_le is null and (origine in ('caisse', 'qr_code') or p.visible_marketplace);
    if produit.id is null then
      raise exception 'Un produit n''est plus à la carte' using errcode = '22023';
    end if;
    if produit.id = any(indisponibles) then
      raise exception 'Indisponible : %', produit.nom using errcode = '22023';
    end if;

    variante_id := null;
    variante_nom := null;
    variante_prix := null;
    if nullif(ligne ->> 'variante_id', '') is not null then
      select v.id, v.nom, v.prix into variante_id, variante_nom, variante_prix from public.variantes_produits v
      where v.id = (ligne ->> 'variante_id')::uuid and v.produit_id = produit.id and v.actif;
      if variante_id is null then
        raise exception 'Variante inconnue pour %', produit.nom using errcode = '22023';
      end if;
      if variante_id = any(indisponibles) then
        raise exception 'Indisponible : % (%)', produit.nom, variante_nom using errcode = '22023';
      end if;
    end if;

    prix := coalesce(variante_prix, produit.prix);
    tva := case when mode_choisi = 'sur_place' then produit.tva_sur_place_pdm else produit.tva_emporter_pdm end;

    insert into public.lignes_commande (restaurant_id, commande_id, produit_id, variante_id, categorie_id,
      nom_produit, nom_variante, prix_unitaire, tva_pdm, quantite, instructions, position)
    values (restaurant, nouvelle_commande, produit.id, variante_id, produit.categorie_id,
      produit.nom, variante_nom, prix, tva, quantite,
      nullif(left(btrim(coalesce(ligne ->> 'instructions', '')), 200), ''), rang)
    returning lignes_commande.id into nouvelle_ligne;

    -- Choix de composition : connus, disponibles, quantités et bornes par étape (R5.5, R5.6).
    vus := '{}';
    for option_choisie in select value from jsonb_array_elements(coalesce(ligne -> 'options', '[]'::jsonb)) loop
      quantite_option := coalesce((option_choisie ->> 'quantite')::integer, 1);
      select c.id, c.nom, c.prix_supplement, c.quantite_max, c.produit_lie_id, c.quantite_incluse,
        c.prix_quantite_sup, c.seuil_supplement, e.titre into choix
      from public.choix_composition c join public.etapes_composition e on e.id = c.etape_id
      where c.id = nullif(option_choisie ->> 'choix_id', '')::uuid and e.produit_id = produit.id and c.actif;
      if choix.id is null then
        raise exception 'Un choix n''existe plus pour %', produit.nom using errcode = '22023';
      end if;
      if choix.id = any(vus) then
        raise exception 'Choix en double pour %', produit.nom using errcode = '22023';
      end if;
      vus := vus || choix.id;
      if choix.id = any(indisponibles) then
        raise exception 'Indisponible : % (%)', choix.nom, produit.nom using errcode = '22023';
      end if;
      if quantite_option < choix.quantite_incluse then
        raise exception '« % » : % au minimum', choix.nom, choix.quantite_incluse using errcode = '22023';
      end if;
      if quantite_option > choix.quantite_max then
        raise exception '« % » : % au maximum', choix.nom, choix.quantite_max using errcode = '22023';
      end if;
      montant_option := prive.prix_choix(choix.prix_supplement, choix.prix_quantite_sup, choix.seuil_supplement,
        quantite_option);
      prix := prix + montant_option;
      insert into public.options_lignes_commande (restaurant_id, ligne_id, etape_titre, choix_id, produit_lie_id,
        nom_choix, prix_supplement, quantite, montant)
      values (restaurant, nouvelle_ligne, choix.titre, choix.id, choix.produit_lie_id, choix.nom,
        choix.prix_supplement, quantite_option, montant_option);
    end loop;

    for etape in
      select e.titre, greatest(e.choix_min, case when e.obligatoire then 1 else 0 end) as minimum, e.choix_max,
        coalesce((select sum(case when c.prix_quantite_sup is null then o.quantite else 1 end)
                  from public.options_lignes_commande o
                  join public.choix_composition c on c.id = o.choix_id
                  where o.ligne_id = nouvelle_ligne and c.etape_id = e.id), 0) as total
      from public.etapes_composition e where e.produit_id = produit.id
    loop
      if etape.total < etape.minimum then
        if etape.minimum = 1 then
          raise exception '« % » : faites un choix pour %', etape.titre, produit.nom using errcode = '22023';
        end if;
        raise exception '« % » : % choix au minimum pour %', etape.titre, etape.minimum, produit.nom
          using errcode = '22023';
      end if;
      if etape.choix_max is not null and etape.total > etape.choix_max then
        raise exception '« % » : % choix au maximum', etape.titre, etape.choix_max using errcode = '22023';
      end if;
    end loop;

    update public.lignes_commande set prix_unitaire = prix where lignes_commande.id = nouvelle_ligne;
    montant := prix::bigint * quantite;
    total_commande := total_commande + montant;
    -- Prix TTC : la TVA est comprise dans le prix (R5.4).
    total_tva_commande := total_tva_commande + round(montant * tva / (10000.0 + tva));
  end loop;

  if total_commande > 1000000000000 then
    raise exception 'Montant trop élevé' using errcode = '22023';
  end if;
  update public.commandes set total = total_commande, total_tva = total_tva_commande
  where commandes.id = nouvelle_commande;
  perform prive.appliquer_avantages(nouvelle_commande, contenu);
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, nouveau)
  values (restaurant, nouvelle_commande, 'creation', statut_initial::text);
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau, le)
  select restaurant, c.id, 'remise', '0', c.remise || ' · ' || c.motif_remise, clock_timestamp()
  from public.commandes c where c.id = nouvelle_commande and c.code_promo is not null;
  if origine = 'caisse' then
    perform prive.solder_commande_offerte(nouvelle_commande);
  end if;

  return query select c.id, c.numero, c.code_suivi from public.commandes c where c.id = nouvelle_commande;
end;
$function$;

create or replace function public.commander_en_ligne(slug_restaurant text, contenu jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.restaurants;
  mode_choisi public.mode_commande;
  reglage public.modes_commande;
  programmee timestamptz;
  client jsonb := coalesce(contenu -> 'client', 'null'::jsonb);
  prenom_saisi text;
  telephone_saisi text;
  resultat record;
  livraison jsonb := coalesce(contenu -> 'livraison', 'null'::jsonb);
  adresse_saisie text;
  indications_saisies text;
  latitude_client numeric;
  longitude_client numeric;
  distance numeric;
  sous_total integer;
  email_saisi text;
  refus text;
begin
  select * into r from public.restaurants x where x.slug = slug_restaurant;
  if r.id is null or not prive.visible_marketplace(r.id) then
    raise exception 'Restaurant introuvable' using errcode = 'P0002';
  end if;
  if r.presence_marketplace <> 'commande' then
    raise exception 'Ce restaurant ne prend pas de commande en ligne' using errcode = '22023';
  end if;
  if r.commandes_en_ligne_fermees_jusqu_au > now() then
    raise exception 'Les commandes en ligne sont momentanément fermées' using errcode = '22023';
  end if;

  begin
    mode_choisi := (contenu ->> 'mode')::public.mode_commande;
  exception when invalid_text_representation then
    raise exception 'Mode de commande inconnu' using errcode = '22023';
  end;
  if mode_choisi is null or mode_choisi not in ('click_collect', 'livraison') then
    raise exception 'Choisissez le retrait ou la livraison' using errcode = '22023';
  end if;
  select * into reglage from public.modes_commande m
  where m.restaurant_id = r.id and m.mode = mode_choisi and m.actif;
  if not found then
    raise exception 'Ce mode de commande n''est pas activé' using errcode = '22023';
  end if;

  -- Livraison : adresse obligatoire, dans la zone quand le rayon et la position sont connus (R17.15).
  if mode_choisi = 'livraison' then
    adresse_saisie := nullif(btrim(livraison ->> 'adresse'), '');
    indications_saisies := nullif(left(btrim(coalesce(livraison ->> 'indications', '')), 300), '');
    if adresse_saisie is null or char_length(adresse_saisie) not between 5 and 300 then
      raise exception 'Indiquez l''adresse de livraison' using errcode = '22023';
    end if;
    begin
      latitude_client := nullif(livraison ->> 'latitude', '')::numeric;
      longitude_client := nullif(livraison ->> 'longitude', '')::numeric;
    exception when others then
      latitude_client := null;
      longitude_client := null;
    end;
    if latitude_client is not null and longitude_client is not null
       and abs(latitude_client) <= 90 and abs(longitude_client) <= 180
       and reglage.rayon_livraison_km is not null and r.latitude is not null and r.longitude is not null then
      distance := 6371 * 2 * asin(sqrt(
        power(sin(radians((r.latitude - latitude_client) / 2)), 2)
        + cos(radians(latitude_client)) * cos(radians(r.latitude))
          * power(sin(radians((r.longitude - longitude_client) / 2)), 2)));
      if distance > reglage.rayon_livraison_km then
        raise exception 'Cette adresse est hors de la zone de livraison' using errcode = '22023';
      end if;
    else
      latitude_client := null;
      longitude_client := null;
    end if;
  end if;

  -- Coordonnées obligatoires : prénom et téléphone (R17.7).
  prenom_saisi := nullif(btrim(client ->> 'prenom'), '');
  telephone_saisi := btrim(regexp_replace(coalesce(client ->> 'telephone', ''), '\s+', ' ', 'g'));
  if prenom_saisi is null or char_length(prenom_saisi) > 60 then
    raise exception 'Indiquez votre prénom' using errcode = '22023';
  end if;
  if telephone_saisi !~ '^\+?[0-9 ]{6,20}$' then
    raise exception 'Indiquez un numéro de téléphone valide' using errcode = '22023';
  end if;

  -- E-mail facultatif, pour la confirmation et le lien de suivi (B20).
  email_saisi := nullif(lower(btrim(coalesce(client ->> 'email', ''))), '');
  if email_saisi is not null and (char_length(email_saisi) > 254
      or email_saisi !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
  end if;

  -- Créneau : dès que possible ou programmé, toujours dans les horaires du mode (R17.6).
  begin
    programmee := nullif(contenu ->> 'programmee_pour', '')::timestamptz;
  exception when others then
    raise exception 'Créneau invalide' using errcode = '22023';
  end;
  if programmee is not null and programmee < now() + make_interval(mins => reglage.delai_minimum_minutes) then
    raise exception 'Ce créneau est trop proche : choisissez-en un autre' using errcode = '22023';
  end if;
  if not public.restaurant_ouvert(r.id, mode_choisi, coalesce(programmee, now())) then
    raise exception 'Le restaurant est fermé à cette heure-là' using errcode = '22023';
  end if;

  -- Pas plus de trois commandes en cours par téléphone en 30 minutes (R17.13).
  if (select count(*) from public.commandes c
      where c.restaurant_id = r.id and c.origine = 'marketplace' and c.telephone_client = telephone_saisi
        and c.cree_le > now() - interval '30 minutes'
        and c.statut not in ('servie', 'recuperee', 'annulee')) >= 3 then
    raise exception 'Trop de commandes en cours avec ce numéro : appelez le restaurant' using errcode = '22023';
  end if;

  -- Code promo : vérifié avant d'enregistrer, pour compter les essais ratés (R9.19).
  if nullif(btrim(coalesce(contenu ->> 'code_promo', '')), '') is not null then
    refus := prive.essayer_code_promo(r.id, contenu ->> 'code_promo');
    if refus is not null then
      return jsonb_build_object('erreur', refus);
    end if;
  end if;

  select * into resultat from prive.enregistrer_commande(r.id,
    (contenu - 'table_id' - 'chevalet_id') || jsonb_build_object('client', jsonb_build_object(
      'prenom', prenom_saisi, 'nom', nullif(btrim(client ->> 'nom'), ''), 'telephone', telephone_saisi)),
    'marketplace');
  if mode_choisi = 'livraison' then
    -- Une validation déjà enregistrée (double envoi) n'est pas modifiée une seconde fois.
    select c.total into sous_total from public.commandes c
    where c.id = resultat.id and c.adresse_livraison is null;
    if found then
      if sous_total < reglage.minimum_commande then
        raise exception 'Le minimum de commande pour la livraison n''est pas atteint' using errcode = '22023';
      end if;
      update public.commandes set adresse_livraison = adresse_saisie,
        indications_livraison = indications_saisies,
        latitude_livraison = latitude_client, longitude_livraison = longitude_client,
        frais_livraison = reglage.frais_livraison, total = total + reglage.frais_livraison
      where id = resultat.id;
    end if;
  end if;
  update public.commandes set email_client = email_saisi
  where id = resultat.id and email_client is null and email_saisi is not null;
  perform prive.solder_commande_offerte(resultat.id);
  return jsonb_build_object('numero', resultat.numero, 'code_suivi', resultat.code_suivi,
    'restaurant', r.nom, 'email', email_saisi);
end;
$$;

create or replace function public.commander_par_qr(jeton text, contenu jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e record;
  r public.restaurants;
  client jsonb := coalesce(contenu -> 'client', 'null'::jsonb);
  prenom_saisi text;
  telephone_saisi text;
  email_saisi text;
  refus text;
  resultat record;
begin
  select * into e from prive.emplacement_qr(jeton) limit 1;
  select * into r from public.restaurants x where x.id = e.restaurant_id;
  if r.id is null or not prive.visible_marketplace(r.id)
     or not prive.fonctionnalite_active(r.id, 'tables_chevalets') then
    raise exception 'Ce QR code n''est plus valable' using errcode = 'P0002';
  end if;
  if r.commandes_en_ligne_fermees_jusqu_au > now() then
    raise exception 'Les commandes en ligne sont momentanément fermées' using errcode = '22023';
  end if;
  if not exists (select 1 from public.modes_commande m
                 where m.restaurant_id = r.id and m.mode = 'sur_place' and m.actif) then
    raise exception 'Ce mode de commande n''est pas activé' using errcode = '22023';
  end if;
  if not public.restaurant_ouvert(r.id, 'sur_place', now()) then
    raise exception 'Le restaurant est fermé à cette heure-là' using errcode = '22023';
  end if;

  prenom_saisi := nullif(btrim(client ->> 'prenom'), '');
  if prenom_saisi is null or char_length(prenom_saisi) > 60 then
    raise exception 'Indiquez votre prénom' using errcode = '22023';
  end if;
  telephone_saisi := nullif(btrim(regexp_replace(coalesce(client ->> 'telephone', ''), '\s+', ' ', 'g')), '');
  if telephone_saisi is not null and telephone_saisi !~ '^\+?[0-9 ]{6,20}$' then
    raise exception 'Indiquez un numéro de téléphone valide' using errcode = '22023';
  end if;
  email_saisi := nullif(lower(btrim(coalesce(client ->> 'email', ''))), '');
  if email_saisi is not null and (char_length(email_saisi) > 254
      or email_saisi !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
  end if;

  -- Pas plus de cinq commandes en cours par emplacement en 10 minutes.
  if (select count(*) from public.commandes c
      where c.restaurant_id = r.id and c.origine = 'qr_code'
        and (c.table_id = e.table_id or c.chevalet_id = e.chevalet_id)
        and c.cree_le > now() - interval '10 minutes'
        and c.statut not in ('servie', 'recuperee', 'annulee')) >= 5 then
    raise exception 'Trop de commandes en cours à cette table : appelez un serveur' using errcode = '22023';
  end if;

  -- Code promo : vérifié avant d'enregistrer, pour compter les essais ratés (R9.19).
  if nullif(btrim(coalesce(contenu ->> 'code_promo', '')), '') is not null then
    refus := prive.essayer_code_promo(r.id, contenu ->> 'code_promo');
    if refus is not null then
      return jsonb_build_object('erreur', refus);
    end if;
  end if;

  select * into resultat from prive.enregistrer_commande(r.id,
    (contenu - 'livraison' - 'programmee_pour') || jsonb_build_object(
      'mode', 'sur_place', 'table_id', e.table_id, 'chevalet_id', e.chevalet_id,
      'client', jsonb_build_object('prenom', prenom_saisi, 'nom', nullif(btrim(client ->> 'nom'), ''),
                                   'telephone', telephone_saisi)),
    'qr_code');
  update public.commandes set email_client = email_saisi
  where id = resultat.id and email_client is null and email_saisi is not null;
  perform prive.solder_commande_offerte(resultat.id);
  return jsonb_build_object('numero', resultat.numero, 'code_suivi', resultat.code_suivi,
    'restaurant', r.nom, 'email', email_saisi);
end;
$$;

-- La remise accordée à la main remplace celle du code promo.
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
    code_promo_id = null, code_promo = null, code_promo_pourcentage = null,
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

-- Ticket de caisse : code promo et carte de fidélité.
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
      'total', c.total, 'remise', c.remise, 'code_promo', c.code_promo,
      'code_promo_pourcentage', c.code_promo_pourcentage, 'carte_fidelite', c.carte_fidelite, 'a_payer', c.total - c.remise,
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

-- Bon du client : la remise est imprimée au-dessus du total.
CREATE OR REPLACE FUNCTION prive.contenu_bon(commande uuid, document document_impression, poste uuid DEFAULT NULL::uuid, categorie uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'document', document,
    'restaurant', r.nom,
    'fuseau', r.fuseau_horaire,
    'devise', r.devise,
    'numero', c.numero,
    'mode', c.mode,
    'emplacement', c.emplacement,
    'prenom', c.prenom_client,
    'nom', c.nom_client,
    'telephone', case when c.mode <> 'sur_place' then c.telephone_client end,
    'instructions', c.instructions,
    'livraison', case when c.mode = 'livraison' then jsonb_build_object(
      'adresse', c.adresse_livraison, 'indications', c.indications_livraison,
      'telephone', c.telephone_client,
      'frais', case when document = 'ticket_client' then c.frais_livraison end) end,
    'cree_le', c.validee_le,
    'pour_le', coalesce(c.programmee_pour, c.heure_souhaitee),
    'poste', (select p.nom from public.postes_preparation p where p.id = poste),
    'remise', case when document = 'ticket_client' and c.remise > 0 then c.remise end,
    'code_promo', case when document = 'ticket_client' then c.code_promo end,
    'code_promo_pourcentage', case when document = 'ticket_client' then c.code_promo_pourcentage end,
    'carte_fidelite', case when document = 'ticket_client' then c.carte_fidelite end,
    'total', case when document = 'ticket_client' then c.total - c.remise end,
    'lignes', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quantite', l.quantite, 'nom', l.nom_produit, 'variante', l.nom_variante,
          'instructions', l.instructions,
          'prix', case when document = 'ticket_client' then l.prix_unitaire * l.quantite end,
          'options', coalesce((select jsonb_agg(jsonb_build_object('nom', o.nom_choix, 'quantite', o.quantite)
                                order by o.etape_titre, o.nom_choix)
                               from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb))
        order by l.position)
      from public.lignes_commande l
      where l.commande_id = c.id and l.statut <> 'annulee'
        and (poste is null or exists (select 1 from public.taches_preparation t
                                      where t.ligne_id = l.id and t.poste_id = poste))
        and (categorie is null or l.categorie_id = categorie)), '[]'::jsonb))
  from public.commandes c join public.restaurants r on r.id = c.restaurant_id
  where c.id = commande;
$function$;

-- Suivi du client.
CREATE OR REPLACE FUNCTION public.suivi_commande(code text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'restaurant', jsonb_build_object('nom', r.nom, 'slug', r.slug, 'telephone', r.telephone,
                                     'adresse', concat_ws(', ', r.adresse, r.ville), 'devise', r.devise,
                                     'fuseau', r.fuseau_horaire),
    'numero', c.numero, 'mode', c.mode, 'origine', c.origine, 'statut', c.statut,
    'statut_paiement', c.statut_paiement, 'prenom', c.prenom_client,
    'programmee_pour', coalesce(c.programmee_pour, c.heure_souhaitee), 'cree_le', c.cree_le, 'prete_le', c.prete_le,
    'temps_estime_minutes', c.temps_estime_minutes, 'motif_annulation', c.motif_annulation,
    'total', c.total, 'remise', c.remise, 'code_promo', c.code_promo,
    'code_promo_pourcentage', c.code_promo_pourcentage, 'carte_fidelite', c.carte_fidelite, 'montant_paye', c.montant_paye,
    'instructions', c.instructions,
    'adresse_livraison', c.adresse_livraison, 'frais_livraison', c.frais_livraison,
    'emplacement', c.emplacement,
    'lignes', coalesce((select jsonb_agg(jsonb_build_object(
                 'quantite', l.quantite, 'nom', l.nom_produit, 'variante', l.nom_variante,
                 'prix', l.prix_unitaire * l.quantite, 'annulee', l.statut = 'annulee',
                 'options', coalesce((select jsonb_agg(o.nom_choix order by o.etape_titre, o.nom_choix)
                                      from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb))
               order by l.position)
               from public.lignes_commande l where l.commande_id = c.id), '[]'::jsonb))
  from public.commandes c join public.restaurants r on r.id = c.restaurant_id
  where code ~ '^[0-9a-f]{32}$' and c.code_suivi = code;
$function$;

-- Données personnelles : la carte de fidélité est effacée et exportée avec les coordonnées (R16.5, R23).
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
    latitude_livraison = null, longitude_livraison = null, carte_fidelite = null
  where client_id = client;
end;
$$;

create or replace function public.supprimer_mon_compte()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  moi uuid := (select auth.uid());
begin
  if moi is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  if exists (select 1 from public.utilisateurs_roles ur where ur.utilisateur_id = moi
             and ur.role in ('super_admin', 'support_plateforme')) then
    raise exception 'Un compte de l''équipe Restoeat ne peut pas être supprimé ainsi'
      using errcode = '42501';
  end if;
  if exists (select 1 from public.utilisateurs_roles ur
             join public.restaurants r on r.organisation_id = ur.organisation_id
             where ur.utilisateur_id = moi and ur.role = 'proprietaire_organisation'
               and r.statut <> 'resilie') then
    raise exception 'Vous êtes propriétaire de restaurants encore actifs : résiliez leur abonnement avant de supprimer votre compte'
      using errcode = '55000';
  end if;

  -- Coordonnées de client : commandes passées en ligne ou par QR code, fiches clients liées.
  update public.commandes set prenom_client = null, nom_client = null, telephone_client = null,
    email_client = null, adresse_livraison = null, indications_livraison = null,
    latitude_livraison = null, longitude_livraison = null, carte_fidelite = null
  where cree_par = moi and origine <> 'caisse';
  update public.commandes c set prenom_client = null, nom_client = null, telephone_client = null,
    email_client = null, adresse_livraison = null, indications_livraison = null,
    latitude_livraison = null, longitude_livraison = null, carte_fidelite = null
  where c.client_id in (select cl.id from public.clients cl where cl.utilisateur_id = moi);
  update public.clients set prenom = null, nom = null, telephone = null, email = null, preferences = null,
    utilisateur_id = null, consentement_marketing = false, consentement_le = null, anonymise_le = now()
  where utilisateur_id = moi;

  -- Accès : plus aucun restaurant ni rôle d'organisation.
  update public.employes set actif = false, code_pin_hash = null where utilisateur_id = moi;
  delete from public.utilisateurs_roles where utilisateur_id = moi;

  -- Profil anonymisé : le nom n'apparaît plus nulle part (tickets et journaux gardent l'identifiant technique).
  update public.utilisateurs set prenom = '', nom = 'Compte supprimé', telephone = null, identifiant = null,
    supprime_le = now()
  where id = moi;

  insert into public.journaux_activite (acteur_id, acteur_type, action, cible_table, cible_id)
  values (moi, 'utilisateur', 'compte.supprime', 'utilisateurs', moi);
end;
$$;

create or replace function public.admin_purger_donnees()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  n_tentatives integer;
  n_echecs integer;
  n_codes integer;
  n_clients integer;
  n_commandes integer;
  n_demandes integer;
  bilan jsonb;
begin
  if not prive.est_super_admin() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  delete from public.tentatives_connexion where cree_le < now() - interval '90 days';
  get diagnostics n_tentatives = row_count;
  delete from public.echecs_appairage where le < now() - interval '90 days';
  get diagnostics n_echecs = row_count;
  delete from public.codes_appairage where expire_le < now() - interval '30 days';
  get diagnostics n_codes = row_count;

  update public.clients cl set prenom = null, nom = null, telephone = null, email = null, preferences = null,
    utilisateur_id = null, consentement_marketing = false, consentement_le = null, anonymise_le = now()
  where cl.anonymise_le is null and cl.cree_le < now() - interval '3 years'
    and not exists (select 1 from public.commandes c where c.client_id = cl.id
                    and c.cree_le > now() - interval '3 years');
  get diagnostics n_clients = row_count;

  update public.commandes set prenom_client = null, nom_client = null, telephone_client = null,
    email_client = null, adresse_livraison = null, indications_livraison = null,
    latitude_livraison = null, longitude_livraison = null, carte_fidelite = null
  where cree_le < now() - interval '3 years'
    and (prenom_client is not null or nom_client is not null or telephone_client is not null
         or email_client is not null or adresse_livraison is not null
         or carte_fidelite is not null);
  get diagnostics n_commandes = row_count;

  delete from public.demandes_rgpd where statut in ('traitee', 'refusee')
    and traitee_le < now() - interval '3 years';
  get diagnostics n_demandes = row_count;

  bilan := jsonb_build_object('tentatives_connexion', n_tentatives, 'echecs_appairage', n_echecs,
    'codes_appairage', n_codes, 'clients_anonymises', n_clients, 'commandes_anonymisees', n_commandes,
    'demandes_rgpd', n_demandes);
  insert into public.journaux_activite (acteur_id, acteur_type, action, details)
  values ((select auth.uid()), 'super_admin', 'rgpd.purge', bilan);
  return bilan;
end;
$$;

create or replace function public.mes_donnees()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  moi uuid := (select auth.uid());
begin
  if moi is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'exporte_le', now(),
    'compte', (select jsonb_build_object('email', au.email, 'cree_le', u.cree_le, 'prenom', u.prenom,
        'nom', u.nom, 'telephone', u.telephone, 'identifiant', u.identifiant, 'type', u.type,
        'cgu_version', u.cgu_version, 'cgu_acceptees_le', u.cgu_acceptees_le)
      from public.utilisateurs u join auth.users au on au.id = u.id where u.id = moi),
    'roles_plateforme', coalesce((select jsonb_agg(jsonb_build_object('role', ur.role, 'depuis', ur.cree_le))
      from public.utilisateurs_roles ur where ur.utilisateur_id = moi), '[]'::jsonb),
    'restaurants', coalesce((select jsonb_agg(jsonb_build_object('restaurant', r.nom, 'role', ro.nom,
        'actif', e.actif, 'depuis', e.cree_le) order by e.cree_le)
      from public.employes e join public.restaurants r on r.id = e.restaurant_id
      join public.roles ro on ro.id = e.role_id where e.utilisateur_id = moi), '[]'::jsonb),
    'commandes', coalesce((select jsonb_agg(jsonb_build_object('restaurant', r.nom, 'numero', c.numero,
        'date', c.cree_le, 'mode', c.mode, 'statut', c.statut, 'total', c.total - c.remise, 'devise', r.devise,
        'prenom', c.prenom_client, 'telephone', c.telephone_client, 'email', c.email_client,
        'adresse_livraison', c.adresse_livraison, 'carte_fidelite', c.carte_fidelite) order by c.cree_le desc)
      from public.commandes c join public.restaurants r on r.id = c.restaurant_id
      where c.cree_par = moi and c.origine <> 'caisse'), '[]'::jsonb),
    'fiches_clients', coalesce((select jsonb_agg(jsonb_build_object('restaurant', r.nom, 'prenom', cl.prenom,
        'nom', cl.nom, 'telephone', cl.telephone, 'email', cl.email, 'preferences', cl.preferences,
        'consentement_marketing', cl.consentement_marketing))
      from public.clients cl join public.restaurants r on r.id = cl.restaurant_id
      where cl.utilisateur_id = moi), '[]'::jsonb),
    'demandes_rgpd', coalesce((select jsonb_agg(jsonb_build_object('type', d.type, 'statut', d.statut,
        'cree_le', d.cree_le, 'reponse', d.reponse) order by d.cree_le)
      from public.demandes_rgpd d where d.utilisateur_id = moi), '[]'::jsonb)
  );
end;
$$;
