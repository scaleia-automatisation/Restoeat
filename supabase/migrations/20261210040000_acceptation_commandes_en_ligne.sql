-- =============================================================================
-- Acceptation manuelle des commandes en ligne (R17.8, tranché le 10 décembre 2026)
-- -----------------------------------------------------------------------------
-- Une commande passée sur la marketplace ou par QR code arrive « En attente » : elle ne part
-- ni en cuisine ni à l'impression tant que le restaurant ne l'a pas acceptée (passage à
-- « Nouvelle », bouton « Accepter »). Refuser = annuler avec un motif. Les commandes de caisse
-- ne changent pas.
-- =============================================================================

create or replace function prive.commande_en_ligne_a_accepter()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.origine <> 'caisse' and new.statut = 'nouvelle' then
    new.statut := 'en_attente';
  end if;
  return new;
end;
$$;

create trigger commandes_en_ligne_a_accepter before insert on public.commandes
  for each row execute function prive.commande_en_ligne_a_accepter();

-- L'historique de création reprend le statut réellement enregistré.
create or replace function prive.historique_creation_statut_reel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.evenement = 'creation' then
    select c.statut::text into new.nouveau from public.commandes c where c.id = new.commande_id;
  end if;
  return new;
end;
$$;

create trigger historique_commandes_creation_statut before insert on public.historique_commandes
  for each row execute function prive.historique_creation_statut_reel();

revoke execute on function prive.commande_en_ligne_a_accepter() from public;
revoke execute on function prive.historique_creation_statut_reel() from public;
