-- =============================================================================
-- Numéro affiché d'une commande : une lettre selon le mode, puis un rang (R8.1).
--   L1, L2… livraison · E1, E2… à emporter (en ligne ou non) · S1, S2… sur place.
-- Le rang repart à 1 à chaque journée de service, par restaurant et par lettre.
-- `commandes.numero` reste le rang de la commande dans la journée, tous modes confondus :
-- il sert à trier, il ne s'affiche plus.
-- Aucune commande supprimée ni renumérotée : les anciennes gardent leur numéro, précédé
-- de la lettre (la 3, à emporter, devient E3), pour rester reconnaissables sur leurs tickets.
-- =============================================================================

create or replace function prive.lettre_commande(mode public.mode_commande)
returns text
language sql
immutable
set search_path = ''
as $$
  select case mode when 'livraison' then 'L' when 'sur_place' then 'S' else 'E' end;
$$;
revoke execute on function prive.lettre_commande(public.mode_commande) from public;

-- Compteur par restaurant, journée et lettre. Il ne s'écrit que par le déclencheur ci-dessous.
create table public.compteurs_commandes_modes (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  jour_service date not null,
  lettre text not null check (lettre in ('L', 'E', 'S')),
  dernier_rang integer not null check (dernier_rang > 0),
  primary key (restaurant_id, jour_service, lettre)
);
alter table public.compteurs_commandes_modes enable row level security;
create policy compteurs_commandes_modes_lecture on public.compteurs_commandes_modes
  for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
revoke all on public.compteurs_commandes_modes from anon, authenticated;
grant select on public.compteurs_commandes_modes to authenticated;
grant select, insert, update, delete on public.compteurs_commandes_modes to service_role;

alter table public.commandes add column numero_affiche text;
update public.commandes set numero_affiche = prive.lettre_commande(mode) || numero;
insert into public.compteurs_commandes_modes (restaurant_id, jour_service, lettre, dernier_rang)
select restaurant_id, jour_service, prive.lettre_commande(mode), max(numero)
from public.commandes group by 1, 2, 3;
alter table public.commandes
  alter column numero_affiche set not null,
  add constraint commandes_numero_affiche_unique unique (restaurant_id, jour_service, numero_affiche);

-- Attribué par la base à chaque nouvelle commande, sous verrou de ligne : deux commandes
-- simultanées ne reçoivent jamais le même numéro.
create or replace function prive.attribuer_numero_affiche()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  lettre_choisie text := prive.lettre_commande(new.mode);
  rang integer;
begin
  loop
    insert into public.compteurs_commandes_modes as c (restaurant_id, jour_service, lettre, dernier_rang)
    values (new.restaurant_id, new.jour_service, lettre_choisie, 1)
    on conflict (restaurant_id, jour_service, lettre) do update set dernier_rang = c.dernier_rang + 1
    returning c.dernier_rang into rang;
    new.numero_affiche := lettre_choisie || rang;
    -- Une commande d'un jour passé encore à l'écran (prise d'avance, ou juste avant le changement
    -- de journée) garde son numéro : on le saute pour ne jamais montrer deux fois le même.
    exit when not exists (
      select 1 from public.commandes a
      where a.restaurant_id = new.restaurant_id
        and a.statut not in ('servie', 'recuperee', 'annulee')
        and a.jour_service < new.jour_service
        and a.numero_affiche = new.numero_affiche
        and (a.programmee_pour is not null or a.cree_le > now() - interval '3 hours'));
  end loop;
  return new;
end;
$$;
revoke execute on function prive.attribuer_numero_affiche() from public;

create trigger commandes_numero_affiche before insert on public.commandes
  for each row execute function prive.attribuer_numero_affiche();

-- -----------------------------------------------------------------------------
-- Les fonctions qui rendent le numéro d'une commande rendent aussi `numero_affiche`.
-- Seul l'ajout est appliqué, sur la version en place : le reste de chaque fonction ne change pas.
-- La migration s'arrête si le texte attendu n'y est pas.
-- -----------------------------------------------------------------------------
do $migration$
declare
  ajout record;
  definition text;
begin
  for ajout in
    select * from (values
      ('public.flux_ecran(uuid)', '''numero'', c.numero,', '''numero'', c.numero, ''numero_affiche'', c.numero_affiche,'),
      ('prive.commandes_ecran(uuid)', '''numero'', c.numero,', '''numero'', c.numero, ''numero_affiche'', c.numero_affiche,'),
      -- L'écran des clients ne montre plus les commandes oubliées la veille, comme la cuisine.
      ('prive.commandes_ecran(uuid)', 'and c.jour_service >= public.jour_service(e.restaurant_id) - 1',
        'and c.jour_service >= public.jour_service(e.restaurant_id) - 1
    and (e.type = ''comptoir'' or c.programmee_pour is not null or c.validee_le > now() - interval ''3 hours''
      or c.jour_service >= public.jour_service(e.restaurant_id))'),
      ('public.jours_comptoir(uuid)', '''numero'', r.numero,', '''numero'', r.numero, ''numero_affiche'', r.numero_affiche,'),
      ('public.emettre_ticket(uuid)', '''numero'', c.numero,', '''numero'', c.numero, ''numero_affiche'', c.numero_affiche,'),
      ('prive.contenu_bon(uuid, public.document_impression, uuid, uuid)', '''numero'', c.numero,',
        '''numero'', c.numero, ''numero_affiche'', c.numero_affiche,'),
      ('prive.contenu_etiquettes(uuid, uuid, uuid, boolean)', '''numero'', c.numero,',
        '''numero'', c.numero, ''numero_affiche'', c.numero_affiche,'),
      ('public.mes_commandes(integer)', '''numero'', c.numero,', '''numero'', c.numero, ''numero_affiche'', c.numero_affiche,'),
      ('public.suivi_commande(text)', '''numero'', c.numero,', '''numero'', c.numero, ''numero_affiche'', c.numero_affiche,'),
      ('public.fiche_client(uuid)', '''numero'', c.numero,', '''numero'', c.numero, ''numero_affiche'', c.numero_affiche,'),
      ('public.mes_donnees()', '''numero'', c.numero,', '''numero'', c.numero, ''numero_affiche'', c.numero_affiche,'),
      ('public.commander_par_qr(text, jsonb)', '''numero'', resultat.numero,',
        '''numero'', resultat.numero, ''numero_affiche'', (select c.numero_affiche from public.commandes c where c.id = resultat.id),'),
      ('public.commander_en_ligne(text, jsonb)', '''numero'', resultat.numero,',
        '''numero'', resultat.numero, ''numero_affiche'', (select c.numero_affiche from public.commandes c where c.id = resultat.id),'),
      ('public.creer_commande_test(uuid)', '''numero'', resultat.numero)',
        '''numero'', resultat.numero, ''numero_affiche'', (select c.numero_affiche from public.commandes c where c.id = resultat.id))')
    ) as a (fonction, avant, apres)
  loop
    definition := pg_get_functiondef(ajout.fonction::regprocedure);
    if position(ajout.avant in definition) = 0 then
      raise exception 'Numéro introuvable dans %', ajout.fonction;
    end if;
    execute replace(definition, ajout.avant, ajout.apres);
  end loop;
end;
$migration$;

-- L'export gagne une colonne : le type rendu change, la fonction doit être recréée.
drop function public.export_commandes(uuid, date, date);
create function public.export_commandes(restaurant uuid, debut date, fin date)
returns table (jour_service date, numero integer, cree_le timestamptz, mode public.mode_commande,
  origine public.origine_commande, statut public.statut_commande, statut_paiement public.statut_paiement,
  client text, emplacement text, total integer, montant_paye integer, articles bigint, numero_affiche text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if restaurant is null or not prive.a_permission(restaurant, 'statistiques.voir') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if not prive.fonctionnalite_active(restaurant, 'statistiques_avancees') then
    raise exception 'L''export CSV est réservé à la formule Premium' using errcode = '42501';
  end if;
  if debut is null or fin is null or fin < debut or fin - debut > 400 then
    raise exception 'Période invalide' using errcode = '22023';
  end if;
  return query
  select c.jour_service, c.numero, c.cree_le, c.mode, c.origine, c.statut, c.statut_paiement,
    nullif(concat_ws(' ', c.prenom_client, c.nom_client), ''), c.emplacement, c.total - c.remise, c.montant_paye,
    (select coalesce(sum(l.quantite), 0) from public.lignes_commande l
     where l.commande_id = c.id and l.statut <> 'annulee'), c.numero_affiche
  from public.commandes c
  where c.restaurant_id = restaurant and c.jour_service between debut and fin and not c.test
  order by c.jour_service, c.numero
  limit 50000;
end;
$$;
revoke execute on function public.export_commandes(uuid, date, date) from public, anon;
grant execute on function public.export_commandes(uuid, date, date) to authenticated;
