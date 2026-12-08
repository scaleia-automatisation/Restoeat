-- =============================================================================
-- Bloc B18 : panier et click & collect.
-- La création d'une commande passe par une seule fonction interne,
-- prive.enregistrer_commande, utilisée par la caisse (public.creer_commande,
-- avec la permission « commandes.creer ») et par la marketplace
-- (public.commander_en_ligne, ouverte aux visiteurs avec ses propres contrôles).
-- Règles R17.3, R17.5, R17.6, R17.7, R17.12 à R17.14 (docs/BUSINESS_RULES.md).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Création d'une commande, commune à la caisse et à la marketplace
-- -----------------------------------------------------------------------------
create or replace function prive.enregistrer_commande(restaurant uuid, contenu jsonb,
  origine public.origine_commande)
returns table (id uuid, numero integer, code_suivi text)
language plpgsql
security definer
set search_path = ''
as $$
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
    if not coalesce(reglages.commandes_programmees_actives, false) then
      raise exception 'Les commandes programmées ne sont pas activées' using errcode = '22023';
    end if;
    if programmee <= now() or programmee > now() + make_interval(days => reglages.delai_max_programmation_jours) then
      raise exception 'Heure de programmation invalide' using errcode = '22023';
    end if;
  end if;
  instant := coalesce(programmee, now());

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
      total, total_tva, instructions, cle_idempotence, cree_par)
    values (restaurant, attribue.numero, attribue.jour, mode_choisi, origine, programmee, statut_initial,
      client_trouve, prenom_saisi, nom_saisi, telephone_saisi, table_choisie, chevalet_choisi, emplacement_lisible,
      0, 0, nullif(left(btrim(coalesce(contenu ->> 'instructions', '')), 500), ''), cle, auth.uid())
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
      and p.actif and p.archive_le is null and (origine = 'caisse' or p.visible_marketplace);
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
      select c.id, c.nom, c.prix_supplement, c.quantite_max, c.produit_lie_id, e.titre into choix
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
      if quantite_option not between 1 and choix.quantite_max then
        raise exception '« % » : % au maximum', choix.nom, choix.quantite_max using errcode = '22023';
      end if;
      prix := prix + choix.prix_supplement * quantite_option;
      insert into public.options_lignes_commande (restaurant_id, ligne_id, etape_titre, choix_id, produit_lie_id,
        nom_choix, prix_supplement, quantite)
      values (restaurant, nouvelle_ligne, choix.titre, choix.id, choix.produit_lie_id, choix.nom,
        choix.prix_supplement, quantite_option);
    end loop;

    for etape in
      select e.titre, greatest(e.choix_min, case when e.obligatoire then 1 else 0 end) as minimum, e.choix_max,
        coalesce((select sum(o.quantite) from public.options_lignes_commande o
                  join public.choix_composition c on c.id = o.choix_id
                  where o.ligne_id = nouvelle_ligne and c.etape_id = e.id), 0) as total
      from public.etapes_composition e where e.produit_id = produit.id
    loop
      if etape.total < etape.minimum then
        raise exception '« % » : faites un choix pour %', etape.titre, produit.nom using errcode = '22023';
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
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, nouveau)
  values (restaurant, nouvelle_commande, 'creation', statut_initial::text);

  return query select c.id, c.numero, c.code_suivi from public.commandes c where c.id = nouvelle_commande;
end;
$$;

create or replace function public.creer_commande(restaurant uuid, contenu jsonb)
returns table (id uuid, numero integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not prive.a_permission(restaurant, 'commandes.creer') then
    raise exception 'Vous n''avez pas le droit de prendre des commandes' using errcode = '42501';
  end if;
  return query select e.id, e.numero from prive.enregistrer_commande(restaurant, contenu, 'caisse') e;
end;
$$;

-- -----------------------------------------------------------------------------
-- Commande en ligne (R17.3, R17.6, R17.7, R17.12, R17.13)
-- contenu : { "cle", "mode": "click_collect", "programmee_pour": instant ou null,
--             "client": { "prenom", "nom", "telephone" }, "instructions",
--             "lignes": [ ... comme public.creer_commande ... ] }
-- -----------------------------------------------------------------------------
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
  if mode_choisi is distinct from 'click_collect' then
    raise exception 'Choisissez le click & collect' using errcode = '22023';
  end if;
  select * into reglage from public.modes_commande m
  where m.restaurant_id = r.id and m.mode = mode_choisi and m.actif;
  if not found then
    raise exception 'Ce mode de commande n''est pas activé' using errcode = '22023';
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

  select * into resultat from prive.enregistrer_commande(r.id,
    (contenu - 'table_id' - 'chevalet_id') || jsonb_build_object('client', jsonb_build_object(
      'prenom', prenom_saisi, 'nom', nullif(btrim(client ->> 'nom'), ''), 'telephone', telephone_saisi)),
    'marketplace');
  return jsonb_build_object('numero', resultat.numero, 'code_suivi', resultat.code_suivi);
end;
$$;

-- Créneaux proposés au client (toutes les 15 minutes, dans les horaires du mode, 2 jours au plus).
create or replace function public.creneaux_commande(slug_restaurant text, mode_choisi public.mode_commande)
returns table (debut timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with cadre as (
    select r.id, m.delai_minimum_minutes as delai,
      least(coalesce(p.delai_max_programmation_jours, 1), 2) as jours
    from public.restaurants r
    join public.modes_commande m on m.restaurant_id = r.id and m.mode = mode_choisi and m.actif
    join public.parametres_restaurants p on p.restaurant_id = r.id
    where r.slug = slug_restaurant and prive.visible_marketplace(r.id) and r.presence_marketplace = 'commande'
      and p.commandes_programmees_actives
  )
  select t from cadre c,
    generate_series(
      to_timestamp(ceil(extract(epoch from now() + make_interval(mins => greatest(c.delai, 15))) / 900) * 900),
      now() + make_interval(days => c.jours), interval '15 minutes') t
  where public.restaurant_ouvert(c.id, mode_choisi, t)
  order by t
  limit 192;
$$;

-- -----------------------------------------------------------------------------
-- Suivi d'une commande par son lien unique (R17.7, R17.14)
-- -----------------------------------------------------------------------------
create or replace function public.suivi_commande(code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'restaurant', jsonb_build_object('nom', r.nom, 'slug', r.slug, 'telephone', r.telephone,
                                     'adresse', concat_ws(', ', r.adresse, r.ville), 'devise', r.devise,
                                     'fuseau', r.fuseau_horaire),
    'numero', c.numero, 'mode', c.mode, 'origine', c.origine, 'statut', c.statut,
    'statut_paiement', c.statut_paiement, 'prenom', c.prenom_client,
    'programmee_pour', c.programmee_pour, 'cree_le', c.cree_le, 'prete_le', c.prete_le,
    'temps_estime_minutes', c.temps_estime_minutes, 'motif_annulation', c.motif_annulation,
    'total', c.total, 'remise', c.remise, 'montant_paye', c.montant_paye,
    'instructions', c.instructions,
    'lignes', coalesce((select jsonb_agg(jsonb_build_object(
                 'quantite', l.quantite, 'nom', l.nom_produit, 'variante', l.nom_variante,
                 'prix', l.prix_unitaire * l.quantite, 'annulee', l.statut = 'annulee',
                 'options', coalesce((select jsonb_agg(o.nom_choix order by o.etape_titre, o.nom_choix)
                                      from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb))
               order by l.position)
               from public.lignes_commande l where l.commande_id = c.id), '[]'::jsonb))
  from public.commandes c join public.restaurants r on r.id = c.restaurant_id
  where code ~ '^[0-9a-f]{32}$' and c.code_suivi = code;
$$;

-- -----------------------------------------------------------------------------
-- Droits d'exécution
-- -----------------------------------------------------------------------------
revoke execute on function prive.enregistrer_commande(uuid, jsonb, public.origine_commande) from public;
revoke execute on function public.creer_commande(uuid, jsonb) from public, anon;
grant execute on function public.creer_commande(uuid, jsonb) to authenticated;
revoke execute on function public.commander_en_ligne(text, jsonb) from public;
revoke execute on function public.creneaux_commande(text, public.mode_commande) from public;
revoke execute on function public.suivi_commande(text) from public;
grant execute on function public.commander_en_ligne(text, jsonb) to anon, authenticated;
grant execute on function public.creneaux_commande(text, public.mode_commande) to anon, authenticated;
grant execute on function public.suivi_commande(text) to anon, authenticated;
