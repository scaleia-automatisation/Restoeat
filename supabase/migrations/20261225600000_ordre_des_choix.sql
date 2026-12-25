-- =============================================================================
-- Les choix d'un produit suivent l'ordre des étapes configurées, partout (R5.17).
-- Les bons, les étiquettes et le suivi les triaient par ordre alphabétique du titre de l'étape :
-- « CHOISIS TA BOISSON » passait avant « CHOISIS TA VIANDE ». Le ticket de caisse n'avait pas d'ordre.
-- - À l'enregistrement, les choix sont rangés par étape, puis par position dans l'étape :
--   `options_lignes_commande.ordre` devient ce rang, figé même si le produit change ensuite.
-- - Tous les documents et écrans lisent `ordre`.
-- Aucune donnée n'est modifiée ; les tickets déjà émis restent tels quels.
-- =============================================================================

-- Enregistrement d'une commande (caisse, en ligne, QR code).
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
  nom_quartier text;
  frais_quartier integer;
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
      -- Le quartier fixe le prix de la livraison et ouvre l'adresse : il figure ainsi sur les bons (R17.21).
      select q.nom, q.prix into nom_quartier, frais_quartier
      from prive.quartier_choisi(restaurant, livraison) q;
      adresse_saisie := left(concat_ws(' · ', nom_quartier, adresse_saisie), 300);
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
      telephone_saisi := coalesce((select x.telephone from public.clients x
        where x.restaurant_id = restaurant
          and regexp_replace(x.telephone, '\D', '', 'g') = regexp_replace(telephone_saisi, '\D', '', 'g')
        order by (x.telephone = telephone_saisi) desc, x.cree_le limit 1), telephone_saisi);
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
    -- Rangés par étape puis par position, quel que soit l'ordre reçu : c'est l'ordre des bons et des écrans.
    for option_choisie in
      select recu.value
      from jsonb_array_elements(coalesce(ligne -> 'options', '[]'::jsonb)) with ordinality as recu (value, rang_recu)
      left join public.choix_composition cc on cc.id = nullif(recu.value ->> 'choix_id', '')::uuid
      left join public.etapes_composition ec on ec.id = cc.etape_id
      order by ec.position, cc.position, recu.rang_recu
    loop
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
  -- Après les réductions : elles portent sur les produits, jamais sur la livraison (R9.19).
  if frais_quartier > 0 then
    update public.commandes set frais_livraison = frais_quartier, total = total + frais_quartier
    where commandes.id = nouvelle_commande;
  end if;
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, nouveau)
  values (restaurant, nouvelle_commande, 'creation', statut_initial::text);
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau, le)
  select restaurant, c.id, 'remise', '0', c.remise || ' · ' || c.motif_remise, clock_timestamp()
  from public.commandes c where c.id = nouvelle_commande and (c.code_promo is not null or c.points_utilises > 0);
  if origine = 'caisse' then
    perform prive.solder_commande_offerte(nouvelle_commande);
  end if;

  return query select c.id, c.numero, c.code_suivi from public.commandes c where c.id = nouvelle_commande;
end;
$function$;

-- Bon du client et bon de préparation.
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
    'numero', c.numero, 'numero_affiche', c.numero_affiche,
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
    'remise_points', case when document = 'ticket_client' and c.remise_points > 0 then c.remise_points end,
    'points_utilises', case when document = 'ticket_client' and c.points_utilises > 0 then c.points_utilises end,
    'code_promo_pourcentage', case when document = 'ticket_client' then c.code_promo_pourcentage end,
    'carte_fidelite', case when document = 'ticket_client' then c.carte_fidelite end,
    'total', case when document = 'ticket_client' then c.total - c.remise end,
    'lignes', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quantite', l.quantite, 'nom', l.nom_produit, 'variante', l.nom_variante,
          'instructions', l.instructions,
          'prix', case when document = 'ticket_client' then l.prix_unitaire * l.quantite end,
          'options', coalesce((select jsonb_agg(jsonb_build_object('nom', o.nom_choix, 'quantite', o.quantite)
                                order by o.ordre)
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

-- Étiquettes.
CREATE OR REPLACE FUNCTION prive.contenu_etiquettes(commande uuid, poste uuid DEFAULT NULL::uuid, categorie uuid DEFAULT NULL::uuid, tout boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with lignes as (
    select l.id, l.nom_produit, l.nom_variante, l.instructions, l.quantite, l.position,
      coalesce((select jsonb_agg(jsonb_build_object('nom', o.nom_choix, 'quantite', o.quantite)
                order by o.ordre)
               from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb) as options
    from public.lignes_commande l
    left join public.produits p on p.id = l.produit_id
    where l.commande_id = commande and l.statut <> 'annulee'
      and (tout
        or (poste is null and categorie is null and coalesce(p.imprime_etiquette, false))
        or (poste is not null and exists (select 1 from public.taches_preparation t
                                          where t.ligne_id = l.id and t.poste_id = poste))
        or (categorie is not null and l.categorie_id = categorie))
  ),
  unites as (
    select lignes.*, n, row_number() over (order by lignes.position, n) as rang
    from lignes cross join generate_series(1, lignes.quantite) n
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'document', 'etiquette',
      'cle', u.id || ':' || u.n,
      'restaurant', r.nom,
      'fuseau', r.fuseau_horaire,
      'numero', c.numero, 'numero_affiche', c.numero_affiche,
      'mode', c.mode,
      'emplacement', c.emplacement,
      'prenom', c.prenom_client,
      'cree_le', c.validee_le,
      'nom', u.nom_produit,
      'variante', u.nom_variante,
      'options', u.options,
      'instructions', u.instructions,
      'rang', u.rang,
      'total', (select count(*) from unites))
    order by u.rang), '[]'::jsonb)
  from unites u
  cross join public.commandes c
  join public.restaurants r on r.id = c.restaurant_id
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
    'numero', c.numero, 'numero_affiche', c.numero_affiche, 'mode', c.mode, 'origine', c.origine, 'statut', c.statut,
    'statut_paiement', c.statut_paiement, 'prenom', c.prenom_client,
    'programmee_pour', coalesce(c.programmee_pour, c.heure_souhaitee), 'cree_le', c.cree_le, 'prete_le', c.prete_le,
    'temps_estime_minutes', c.temps_estime_minutes, 'motif_annulation', c.motif_annulation,
    'total', c.total, 'remise', c.remise, 'code_promo', c.code_promo, 'remise_points', c.remise_points, 'points_utilises', c.points_utilises,
    'points_gagnes', coalesce((select sum(m.points) from public.mouvements_fidelite m
                                where m.commande_id = c.id and m.type = 'gain'), 0),
    'code_promo_pourcentage', c.code_promo_pourcentage, 'carte_fidelite', c.carte_fidelite, 'montant_paye', c.montant_paye,
    'instructions', c.instructions,
    'adresse_livraison', c.adresse_livraison, 'frais_livraison', c.frais_livraison,
    'emplacement', c.emplacement,
    'lignes', coalesce((select jsonb_agg(jsonb_build_object(
                 'quantite', l.quantite, 'nom', l.nom_produit, 'variante', l.nom_variante,
                 'prix', l.prix_unitaire * l.quantite, 'annulee', l.statut = 'annulee',
                 'options', coalesce((select jsonb_agg(o.nom_choix order by o.ordre)
                                      from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb))
               order by l.position)
               from public.lignes_commande l where l.commande_id = c.id), '[]'::jsonb))
  from public.commandes c join public.restaurants r on r.id = c.restaurant_id
  where code ~ '^[0-9a-f]{32}$' and c.code_suivi = code;
$function$;

-- Ticket de caisse.
CREATE OR REPLACE FUNCTION public.emettre_ticket(commande uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      'commande', jsonb_build_object('numero', c.numero, 'numero_affiche', c.numero_affiche, 'mode', c.mode, 'emplacement', c.emplacement,
        'prenom_client', c.prenom_client, 'cree_le', c.cree_le),
      'lignes', coalesce((select jsonb_agg(jsonb_build_object('nom', l.nom_produit, 'variante', l.nom_variante,
          'quantite', l.quantite, 'prix_unitaire', l.prix_unitaire, 'tva_pdm', l.tva_pdm,
          'options', coalesce((select jsonb_agg(jsonb_build_object('nom', o.nom_choix, 'quantite', o.quantite,
              'prix_supplement', o.prix_supplement) order by o.ordre) from public.options_lignes_commande o where o.ligne_id = l.id), '[]'))
          order by l.position)
        from public.lignes_commande l where l.commande_id = commande and l.statut <> 'annulee'), '[]'),
      'total', c.total, 'remise', c.remise, 'code_promo', c.code_promo,
      'code_promo_pourcentage', c.code_promo_pourcentage, 'carte_fidelite', c.carte_fidelite, 'remise_points', c.remise_points, 'points_utilises', c.points_utilises,
      'points', public.points_commande(c.id), 'a_payer', c.total - c.remise,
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
$function$;
