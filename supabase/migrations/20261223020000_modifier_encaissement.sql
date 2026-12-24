-- =============================================================================
-- Correction d'un encaissement (R9.7) : modifier le moyen ou le montant, supprimer.
-- Un encaissement reste inaltérable : « supprimer » le contre-passe, « modifier » le
-- contre-passe puis enregistre le bon, dans une seule transaction.
-- =============================================================================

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
  select en.id, en.restaurant_id, en.montant, en.moyen_paiement_id, en.regroupement_id into e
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
  -- Même ordre de verrouillage qu'à l'encaissement : groupe, commandes, caisse.
  if e.regroupement_id is not null then
    perform 1 from public.regroupements_commandes g where g.id = e.regroupement_id for update;
  end if;
  perform 1 from public.commandes co
  where co.id in (select pc.commande_id from public.paiements_commandes pc where pc.encaissement_id = encaissement)
  order by co.id for update;
  if exists (select 1 from public.paiements_commandes pc join public.commandes co on co.id = pc.commande_id
             where pc.encaissement_id = encaissement and co.montant_paye - pc.montant < co.montant_rembourse) then
    raise exception 'Cette commande a déjà été remboursée : cet encaissement ne peut plus être changé' using errcode = '22023';
  end if;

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
  -- Un groupe soldé redevient encaissable dès qu'il reste à payer.
  update public.regroupements_commandes set statut = 'ouvert' where id = e.regroupement_id and statut = 'solde';
  return nouvel_id;
end;
$$;

-- Tout ou rien : si le nouvel encaissement est refusé, l'ancien reste en place.
create or replace function public.modifier_encaissement(encaissement uuid, moyen uuid, montant integer,
  motif text, cle text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  existant uuid;
  commande uuid;
begin
  select en.id, en.restaurant_id, en.regroupement_id, en.payeur, en.reference_externe, en.moyen_paiement_id into e
  from public.encaissements en where en.id = encaissement;
  if e.id is null or not prive.a_permission(e.restaurant_id, 'encaissements.corriger') then
    raise exception 'Vous n''avez pas le droit de modifier un encaissement' using errcode = '42501';
  end if;
  select en.id into existant from public.encaissements en
  where en.restaurant_id = e.restaurant_id and en.cle_idempotence = cle;
  if existant is not null then
    return existant;
  end if;
  perform public.annuler_encaissement(encaissement, motif);
  -- La référence (n° Wave…) n'a de sens que pour le moyen d'origine.
  if moyen is distinct from e.moyen_paiement_id then
    e.reference_externe := null;
  end if;
  if e.regroupement_id is not null then
    return public.encaisser_regroupement(e.regroupement_id, moyen, montant, cle, e.payeur, e.reference_externe);
  end if;
  select pc.commande_id into commande from public.paiements_commandes pc where pc.encaissement_id = encaissement;
  return public.enregistrer_encaissement(commande, moyen, montant, cle, e.payeur, e.reference_externe);
end;
$$;

revoke execute on function public.modifier_encaissement(uuid, uuid, integer, text, text) from public, anon;
grant execute on function public.modifier_encaissement(uuid, uuid, integer, text, text) to authenticated;

notify pgrst, 'reload schema';
