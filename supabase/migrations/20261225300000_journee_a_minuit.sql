-- La journée commence à minuit, heure du restaurant (R1.4) : une commande passée à 00 h 19 est
-- une commande du jour, et la numérotation repart à 1. Le réglage reste modifiable par restaurant.
alter table public.restaurants alter column heure_debut_journee set default '00:00';

-- Les restaurants existants passent à minuit, et ce qui a été pris entre minuit et l'ancienne heure
-- rejoint sa vraie date. Rien n'est supprimé. Une date déjà clôturée ne change pas.
do $migration$
declare
  concernes uuid[];
  c record;
  rang integer;
  nouvelle_lettre text;
begin
  select array_agg(id) into concernes from public.restaurants where heure_debut_journee <> '00:00';
  update public.restaurants set heure_debut_journee = '00:00' where id = any(concernes);

  -- Du jour le plus récent au plus ancien : un numéro libéré peut resservir à la bonne commande.
  for c in
    select co.id, co.restaurant_id, co.numero, co.numero_affiche, co.mode, j.jour,
      j.jour = public.jour_service(co.restaurant_id) as en_cours
    from public.commandes co
    cross join lateral (select public.jour_service(co.restaurant_id, co.cree_le) as jour) j
    where co.restaurant_id = any(concernes) and co.jour_service <> j.jour
      and not exists (select 1 from public.clotures_caisse cl where cl.restaurant_id = co.restaurant_id
        and (co.jour_service between cl.periode_debut and cl.periode_fin
          or j.jour between cl.periode_debut and cl.periode_fin))
    order by j.jour desc, co.cree_le, co.numero
  loop
    -- Un jour passé garde ses numéros quand ils sont libres ; le jour en cours repart à 1.
    if c.en_cours or exists (select 1 from public.commandes a where a.restaurant_id = c.restaurant_id
        and a.jour_service = c.jour and a.numero = c.numero) then
      select min(n) into c.numero from generate_series(1, 100000) n
      where not exists (select 1 from public.commandes a where a.restaurant_id = c.restaurant_id
        and a.jour_service = c.jour and a.numero = n);
    end if;
    if c.en_cours or exists (select 1 from public.commandes a where a.restaurant_id = c.restaurant_id
        and a.jour_service = c.jour and a.numero_affiche = c.numero_affiche) then
      nouvelle_lettre := prive.lettre_commande(c.mode);
      select min(n) into rang from generate_series(1, 100000) n
      where not exists (select 1 from public.commandes a where a.restaurant_id = c.restaurant_id
        and a.jour_service = c.jour and a.numero_affiche = nouvelle_lettre || n);
      c.numero_affiche := nouvelle_lettre || rang;
    end if;
    update public.commandes set jour_service = c.jour, numero = c.numero, numero_affiche = c.numero_affiche
    where id = c.id;
  end loop;

  -- Les compteurs suivent, sans jamais reculer : aucun numéro ne peut ressortir.
  insert into public.compteurs_commandes as k (restaurant_id, jour_service, dernier_numero)
  select co.restaurant_id, co.jour_service, max(co.numero) from public.commandes co
  where co.restaurant_id = any(concernes) group by 1, 2
  on conflict (restaurant_id, jour_service) do update
    set dernier_numero = greatest(k.dernier_numero, excluded.dernier_numero);
  insert into public.compteurs_commandes_modes as k (restaurant_id, jour_service, lettre, dernier_rang)
  select co.restaurant_id, co.jour_service, left(co.numero_affiche, 1), max(substr(co.numero_affiche, 2)::integer)
  from public.commandes co where co.restaurant_id = any(concernes) group by 1, 2, 3
  on conflict (restaurant_id, jour_service, lettre) do update
    set dernier_rang = greatest(k.dernier_rang, excluded.dernier_rang);

  -- Les caisses ouvertes entre minuit et l'ancienne heure.
  update public.sessions_caisse s set jour = public.jour_service(s.restaurant_id, s.ouverte_le)
  where s.restaurant_id = any(concernes) and s.jour <> public.jour_service(s.restaurant_id, s.ouverte_le)
    and not exists (select 1 from public.clotures_caisse cl where cl.restaurant_id = s.restaurant_id
      and (s.jour between cl.periode_debut and cl.periode_fin
        or public.jour_service(s.restaurant_id, s.ouverte_le) between cl.periode_debut and cl.periode_fin));

  -- Écran comptoir : à minuit, une commande prise il y a moins de 3 heures et pas encore remise reste
  -- dans « Aujourd'hui », comme sur l'écran cuisine (R11.17).
  declare
    definition text := pg_get_functiondef('public.jours_comptoir(uuid)'::regprocedure);
    avant constant text := 'greatest(c.jour_service, h.jour) < aujourdhui as est_hier';
  begin
    if position(avant in definition) = 0 then
      raise exception 'Règle « Hier » introuvable dans jours_comptoir';
    end if;
    execute replace(definition, avant, 'greatest(c.jour_service, h.jour) < aujourdhui
      and not (c.statut in (''nouvelle'', ''en_preparation'', ''prete'')
        and coalesce(c.validee_le, c.cree_le) > now() - interval ''3 hours'') as est_hier');
  end;
end;
$migration$;
