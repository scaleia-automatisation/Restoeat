-- Formulaire de contact public : chaque envoi est noté pour limiter les abus.
-- Seuls l'adresse e-mail, l'objet et l'heure sont gardés (le message part par e-mail),
-- et chaque ligne est effacée au bout de 30 jours.

create table public.envois_contact (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  sujet text not null check (sujet in ('client', 'restaurant', 'candidature', 'commande')),
  cree_le timestamptz not null default now()
);
create index envois_contact_email on public.envois_contact (email, cree_le);
create index envois_contact_date on public.envois_contact (cree_le);

alter table public.envois_contact enable row level security;
-- Aucun accès direct : écriture par la fonction ci-dessous uniquement.
revoke all on public.envois_contact from anon, authenticated;

-- Enregistre un envoi. Au plus 3 messages par adresse et par jour,
-- et 60 messages par heure pour toute la plateforme.
create or replace function public.noter_envoi_contact(email text, sujet text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  adresse text := lower(trim(email));
begin
  if adresse is null or adresse !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(adresse) > 254 then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
  end if;
  if sujet is null or sujet not in ('client', 'restaurant', 'candidature', 'commande') then
    raise exception 'Objet du message invalide' using errcode = '22023';
  end if;
  delete from public.envois_contact e where e.cree_le < now() - interval '30 days';
  if (select count(*) from public.envois_contact e
      where e.email = adresse and e.cree_le > now() - interval '1 day') >= 3 then
    raise exception 'Vous avez déjà envoyé plusieurs messages aujourd''hui. Réessayez demain.'
      using errcode = '54000';
  end if;
  if (select count(*) from public.envois_contact e where e.cree_le > now() - interval '1 hour') >= 60 then
    raise exception 'Trop de messages en ce moment. Réessayez dans une heure.' using errcode = '54000';
  end if;
  insert into public.envois_contact (email, sujet) values (adresse, noter_envoi_contact.sujet);
end;
$$;

revoke all on function public.noter_envoi_contact(text, text) from public, anon;
grant execute on function public.noter_envoi_contact(text, text) to anon, authenticated;
