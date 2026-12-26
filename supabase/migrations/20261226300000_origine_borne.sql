-- Commandes passées par le client sur la borne du restaurant (R17.23).
-- Seule dans sa migration : PostgreSQL n'accepte pas d'utiliser une nouvelle valeur dans la
-- transaction qui l'ajoute.
alter type public.origine_commande add value if not exists 'borne';
