# Mise en production

Ce guide décrit, dans l'ordre, comment mettre Restoeat en ligne. Les étapes marquées **(irréversible ou payant)** demandent l'accord du fondateur avant d'être faites.

Toutes les clés vont dans le fichier `restoeat.env` (jamais dans le dépôt, jamais affichées). Avant chaque mise en production :

```bash
node scripts/production/verifier-env.mjs restoeat.env
```

Le script dit quelles clés manquent ou sont mal formées, sans jamais montrer une valeur.

## 1. Environnements

| Environnement | Base Supabase | Application | Usage |
| --- | --- | --- | --- |
| Local | `supabase start` (Docker) | `pnpm dev` | Développement |
| Test | Projet Supabase « restoeat-test » | Vercel, déploiements d'aperçu (chaque PR) | Recette, comptes de test, données de démonstration |
| Production | Projet Supabase « restoeat-prod » | Vercel, branche `main` | Restaurants réels, aucune donnée de démonstration |

Les deux projets Supabase sont séparés : aucune clé de production n'est utilisée en test, et inversement.

## 2. Supabase (production) **(payant)**

1. Créer le projet « restoeat-prod » en région **UE (Francfort ou Paris)**, formule **Pro** (sauvegardes quotidiennes gardées 7 jours, option de restauration à un instant donné).
2. Noter dans `restoeat.env` : `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, et `SUPABASE_DB_URL` (connexion directe, pour les sauvegardes).
3. Appliquer les migrations : `pnpm exec supabase link --project-ref <ref>` puis `pnpm exec supabase db push`. **Ne jamais lancer `seed.sql` en production.**
4. Authentification (tableau de bord Supabase > Authentication) :
   - Site URL : `https://<domaine>` ; URL de redirection autorisées : `https://<domaine>/**`.
   - Confirmation de l'e-mail obligatoire ; mot de passe de 10 caractères au moins avec lettres et chiffres.
   - Double authentification (TOTP) activée.
   - Envoi des e-mails par SMTP Resend (section 5) ; reprendre les modèles de `supabase/templates/` (confirmation, réinitialisation, invitation) en remplaçant `{{ .SiteURL }}`.
5. Stockage : vérifier que le compartiment « images » créé par les migrations existe (photos des produits et de la vitrine, lecture publique).
6. Vérifier dans Advisors (Security et Performance) qu'aucune alerte n'est ouverte.

## 3. Application (Vercel) **(payant selon l'usage)**

1. Importer le dépôt GitHub dans Vercel, dossier racine `apps/web` (Next.js détecté, pnpm).
2. Région des fonctions : Paris (`cdg1`, fixé par `apps/web/vercel.json`).
3. Variables d'environnement de production : toutes celles de `restoeat.env` sauf `SUPABASE_DB_URL` (réservée aux sauvegardes). Les variables `NEXT_PUBLIC_*` sont visibles dans le navigateur : n'y mettre aucune clé secrète.
4. Domaine : ajouter le domaine dans Vercel, puis chez le registraire l'enregistrement indiqué par Vercel (A ou CNAME). Le certificat HTTPS est créé et renouvelé automatiquement ; l'en-tête HSTS est déjà envoyé par l'application.
5. `NEXT_PUBLIC_APP_URL` = `https://<domaine>` (utilisée dans les e-mails et les QR codes : à fixer **avant** d'imprimer les QR codes).

## 4. Stripe en mode réel **(irréversible pour les paiements)**

1. Activer le compte Stripe (identité, compte bancaire).
2. Créer une clé restreinte ou secrète **live** → `STRIPE_SECRET_KEY` (`sk_live_…` ou `rk_live_…`).
3. Déclarer le webhook `https://<domaine>/api/webhooks/stripe`, événement `invoice.paid` → `STRIPE_WEBHOOK_SECRET` (`whsec_…`).
4. Créer les prix des formules en euros dans Stripe et coller leur identifiant (`price_…`) dans Administration > Abonnements, pour chaque formule.
5. Faire un paiement réel de petit montant, vérifier qu'il apparaît dans Restoeat, puis le rembourser.

Sans clés Stripe, seul le paiement manuel (Orange Money, Wave, virement) est proposé : c'est suffisant pour démarrer en franc CFA.

## 5. E-mails (Resend)

1. Le domaine des e-mails est **eatresto.com** (déjà vérifié dans Resend, région UE). Il est défini à un seul endroit, `DOMAINE_EMAIL_PAR_DEFAUT` dans `packages/shared/src/emails.ts`, et peut être remplacé sans toucher au code par la variable `EMAIL_DOMAINE`.
2. `RESEND_API_KEY` (obligatoire). `EMAIL_FROM` est facultative : sans elle, l'expéditeur est `Restoeat <bonjour@eatresto.com>` (nom affiché réglable avec `EMAIL_FROM_NAME`). Si elle est définie, elle doit utiliser le même domaine.
3. Configurer le SMTP de Supabase avec Resend (hôte `smtp.resend.com`, port 465, utilisateur `resend`, mot de passe = clé API, expéditeur `bonjour@eatresto.com`, nom `Restoeat`) : les e-mails de confirmation, d'invitation et de mot de passe partent alors de la même adresse.
4. Boîtes de réception (à créer chez votre hébergeur de messagerie ou en redirection) :

| Adresse | Reçoit |
| --- | --- |
| `bonjour@eatresto.com` | adresse générale, expéditeur par défaut, messages des clients |
| `restaurants@eatresto.com` | messages des restaurants, réponses au chiffre du jour, support de l'espace restaurant |
| `recrutement@eatresto.com` | candidatures |
| `commande@eatresto.com` | questions sur une commande (expéditeur et « Répondre à » des confirmations de commande) |

Le formulaire public `/contact` envoie chaque message à la bonne boîte selon l'objet choisi, avec l'adresse du visiteur en « Répondre à » (au plus 3 messages par adresse et par jour, 60 par heure au total).

## 6. Suivi des erreurs (Sentry, facultatif)

Créer un projet Next.js dans Sentry (région UE), puis `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENVIRONMENT=production`. Aucune donnée personnelle n'est envoyée ; côté navigateur, les rapports ne partent qu'après accord (bandeau de consentement).

## 7. Premier Super Admin

```bash
node scripts/production/creer-super-admin.mjs <email> <prénom> <nom> restoeat.env
```

Puis, sur le site : « Mot de passe oublié » pour choisir le mot de passe, et activation de la double authentification à la première connexion (obligatoire). Compléter ensuite **Administration > Paramètres** : contact du support, coordonnées de paiement, **informations légales** (raison sociale, siège, registre, identifiant fiscal, directeur de la publication).

## 8. Sauvegardes

- Automatiques : Supabase (formule Pro), chaque jour.
- Copie supplémentaire hors Supabase : `scripts/sauvegarde.sh restoeat.env` (planifiée chaque nuit sur un ordinateur de confiance ; exports gardés 30 jours, droits 600).
- Restauration à tester une fois par trimestre sur une base vide : `pg_restore --dbname=<base> --no-owner --clean <fichier>`.

## 9. Vérifications avant ouverture

- [ ] `verifier-env.mjs` sans problème.
- [ ] Inscription, e-mail de confirmation reçu, connexion, double authentification du Super Admin.
- [ ] Création d'un restaurant, mise en service complète (10 étapes), commande de test imprimée.
- [ ] Commande en ligne et par QR code depuis un téléphone, alerte reçue dans l'espace restaurant.
- [ ] Print Bridge appairé et ticket imprimé sur l'imprimante du restaurant pilote.
- [ ] Pages légales complètes (plus aucun « à compléter ») et relues par un juriste.
- [ ] Sauvegarde manuelle faite et relue.
- [ ] Purge des données lancée une première fois (Administration > Données personnelles).

## 10. Comptes de test (environnement de test uniquement)

`supabase/seed.sql` crée les comptes listés dans `docs/TESTS.md` (un par rôle). Leurs mots de passe sont dans le fichier de clés local, jamais dans le dépôt. Ces comptes n'existent **jamais** en production.
