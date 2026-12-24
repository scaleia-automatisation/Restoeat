-- =============================================================================
-- Libérer une table : depuis le plan de salle (R13.6) ou automatiquement au paiement (R13.7)
-- -----------------------------------------------------------------------------
-- Une table est occupée tant qu'elle a une commande non terminée. La libérer termine ses
-- commandes : elles passent à « Servie » et restent dans l'historique avec leur table. Le
-- paiement ne change pas : une commande non payée reste à encaisser.
-- =============================================================================

-- Termine une commande sur place : ses lignes sont closes et l'historique garde la trace.
create or replace function prive.servir_commande_table(commande uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select co.restaurant_id, co.statut into c from public.commandes co where co.id = commande;
  update public.commandes set statut = 'servie', terminee_le = now() where id = commande;
  update public.lignes_commande set statut = 'prete' where commande_id = commande and statut <> 'annulee';
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
  values (c.restaurant_id, commande, 'statut', c.statut::text, 'servie');
end;
$$;
revoke execute on function prive.servir_commande_table(uuid) from public;

-- `commandes_vues` : les commandes montrées à l'employé avant qu'il confirme. Une commande
-- arrivée entre-temps n'est jamais terminée sans avoir été vue.
create or replace function public.liberer_table(table_choisie uuid, commandes_vues uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  salle uuid;
  c record;
  nombre integer := 0;
begin
  select t.restaurant_id into salle from public.tables_restaurant t where t.id = table_choisie;
  if salle is null or not prive.a_permission(salle, 'parametres.modifier') then
    raise exception 'Table introuvable' using errcode = 'P0002';
  end if;

  for c in
    select co.id, co.statut, co.numero_affiche from public.commandes co
    where co.table_id = table_choisie and co.restaurant_id = salle
      and co.statut not in ('servie', 'recuperee', 'annulee')
    order by co.cree_le, co.id
    for update
  loop
    if not (c.id = any (coalesce(commandes_vues, '{}'))) then
      raise exception 'Une nouvelle commande vient d''arriver sur cette table. Vérifiez puis recommencez.'
        using errcode = '22023';
    end if;
    -- Pas encore partie en cuisine : la dire « servie » la ferait disparaître sans être préparée.
    if c.statut = 'en_attente' then
      raise exception 'La commande % est en attente : acceptez-la ou annulez-la avant de libérer la table.',
        c.numero_affiche using errcode = '22023';
    end if;
    perform prive.servir_commande_table(c.id);
    nombre := nombre + 1;
  end loop;
  return nombre;
end;
$$;

revoke execute on function public.liberer_table(uuid, uuid[]) from public, anon;
grant execute on function public.liberer_table(uuid, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- Libération automatique après paiement (R13.7), pour les restaurants où le client paie après
-- avoir mangé. Désactivée par défaut.
-- -----------------------------------------------------------------------------
alter table public.parametres_restaurants
  add column liberation_auto_tables boolean not null default false;
grant update (liberation_auto_tables) on public.parametres_restaurants to authenticated;

create or replace function prive.liberer_table_payee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.parametres_restaurants p
                 where p.restaurant_id = new.restaurant_id and p.liberation_auto_tables) then
    return null;
  end if;
  -- Payée dès la prise de commande (« Encaisser la commande » de la caisse, dont la clé vient de
  -- celle de la commande) : le client n'a pas encore mangé, la cuisine doit garder la commande.
  if exists (select 1 from public.encaissements e
             where e.restaurant_id = new.restaurant_id and e.cle_idempotence = new.cle_idempotence || '-paiement') then
    return null;
  end if;
  perform prive.servir_commande_table(new.id);
  return null;
end;
$$;
revoke execute on function prive.liberer_table_payee() from public;

-- `montant_paye > 0` : une commande offerte par un code promo est soldée dès sa création.
create trigger commandes_table_payee after update of statut_paiement on public.commandes
  for each row
  when (new.statut_paiement = 'payee' and old.statut_paiement is distinct from new.statut_paiement
    and new.table_id is not null and new.mode = 'sur_place' and new.montant_paye > 0
    and new.statut in ('nouvelle', 'en_preparation', 'prete'))
  execute function prive.liberer_table_payee();
