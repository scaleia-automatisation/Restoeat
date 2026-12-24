-- Caisse (R8.11) : adresse et heure souhaitée pour une livraison, heure de retrait pour une commande
-- à emporter. L'heure est une information pour l'équipe : contrairement à `programmee_pour`, elle ne
-- retarde pas l'envoi en préparation.
alter table public.commandes add column heure_souhaitee timestamptz;

comment on column public.commandes.heure_souhaitee is
  'Heure de retrait ou de livraison demandée par le client à la caisse (nul : dès que possible).';

-- Enregistre l'adresse et l'heure avec la commande, avant l'impression des bons.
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
    if not coalesce(reglages.commandes_programmees_actives, false) then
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
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, nouveau)
  values (restaurant, nouvelle_commande, 'creation', statut_initial::text);

  return query select c.id, c.numero, c.code_suivi from public.commandes c where c.id = nouvelle_commande;
end;
$function$;

-- Bons imprimés.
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
    'instructions', c.instructions,
    'livraison', case when c.mode = 'livraison' then jsonb_build_object(
      'adresse', c.adresse_livraison, 'indications', c.indications_livraison,
      'telephone', c.telephone_client,
      'frais', case when document = 'ticket_client' then c.frais_livraison end) end,
    'cree_le', c.validee_le,
    'pour_le', coalesce(c.programmee_pour, c.heure_souhaitee),
    'poste', (select p.nom from public.postes_preparation p where p.id = poste),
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
    'total', c.total, 'remise', c.remise, 'montant_paye', c.montant_paye,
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

-- « À emporter » (caisse) et « click_collect » (en ligne) sont un seul mode pour le restaurant (R8.2).
-- Quand un seul des deux a des horaires, l'autre les reprend ; des horaires déjà saisis ne changent pas.
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select h.restaurant_id, autre.mode, h.jour_semaine, h.heure_ouverture, h.heure_fermeture
from public.horaires_restaurants h
cross join lateral (select case h.mode when 'emporter' then 'click_collect' else 'emporter' end::public.mode_commande as mode) autre
where h.mode in ('emporter', 'click_collect')
  and not exists (select 1 from public.horaires_restaurants x
                  where x.restaurant_id = h.restaurant_id and x.mode = autre.mode);
