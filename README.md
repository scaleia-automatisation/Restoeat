# Restoeat

Plateforme SaaS de gestion des commandes et des opérations des restaurants : prise de commande, encaissement, écrans de cuisine, impression, équipe, statistiques et marketplace publique.

> **État actuel : blocs B0 à B25 terminés, B26 (mise en production) préparé.** Avancement détaillé dans [`docs/ROADMAP.md`](docs/ROADMAP.md), mise en ligne dans [`docs/DEPLOIEMENT.md`](docs/DEPLOIEMENT.md).

## Les trois espaces

| Espace                             | Pour qui                              | Adresse prévue                     |
| ---------------------------------- | ------------------------------------- | ---------------------------------- |
| Super Admin                        | Le propriétaire de Restoeat           | `/admin`                           |
| Espace restaurant                  | Gérants, caissiers, serveurs, cuisine | `/app/[restaurant]`                |
| Marketplace publique               | Les clients finaux                    | `/` et `/restaurants/[restaurant]` |
| Écrans (cuisine, comptoir, statut) | Tablettes, TV, PC du restaurant       | `/ecran/[id]`                      |

## Offres

| Offre | Prix                            | Contenu                          |
| ----- | ------------------------------- | -------------------------------- |
| BASIC | 24 900 FCFA / mois / restaurant | voir `docs/BUSINESS_RULES.md` §2 |
| PRO   | 39 900 FCFA / mois / restaurant | voir `docs/BUSINESS_RULES.md` §2 |

## Pile technique (résumé)

Next.js 16 (App Router) · React · TypeScript strict · Tailwind CSS · Supabase (PostgreSQL, Auth, Realtime, Storage) · Stripe Billing · Print Bridge local en Node.js. Détails dans [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Documents de référence

| Document                                                       | Contenu                                                                      |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)                 | Diagnostic, architecture, structure des dossiers, temps réel, impression     |
| [`docs/DATABASE.md`](docs/DATABASE.md)                         | Modèle de données, tables, relations, conventions, migrations                |
| [`docs/SECURITY.md`](docs/SECURITY.md)                         | Multi-tenant, RLS, rôles, sessions, suspension, secrets                      |
| [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md)             | Règles métier par module                                                     |
| [`docs/ROADMAP.md`](docs/ROADMAP.md)                           | Découpage en blocs, ordre de construction, risques, décisions à valider      |
| [`docs/TESTS.md`](docs/TESTS.md)                               | Stratégie de tests et critères de validation d'un bloc                       |
| [`docs/DEPLOIEMENT.md`](docs/DEPLOIEMENT.md)                   | Mise en production : Supabase, Vercel, domaine, Stripe, e-mails, sauvegardes |
| [`docs/guides/PRISE_EN_MAIN.md`](docs/guides/PRISE_EN_MAIN.md) | Guide de prise en main pour les restaurants                                  |
| [`docs/guides/INSTALLATION.md`](docs/guides/INSTALLATION.md)   | Installation du matériel : tablettes, écrans, QR codes                       |
| [`docs/guides/IMPRIMANTES.md`](docs/guides/IMPRIMANTES.md)     | Imprimantes compatibles, Print Bridge, dépannage                             |

## Règles du projet

- Les clés et mots de passe ne sont **jamais** commités. Le fichier local de clés est ignoré par git (`.gitignore`). Seul un fichier `.env.example` sans valeurs sera versionné.
- Base de données : noms de tables et colonnes en français, `snake_case`, sans accents.
- Chaque bloc est développé, testé, corrigé et documenté avant de passer au suivant.
- Aucune fonctionnalité simulée : ce qui n'est pas disponible est signalé comme tel.
- E-mails : un seul chemin d'envoi (Resend, dans la requête), expéditeur obligatoirement `@eatresto.com`. Voir `docs/DEPLOIEMENT.md`, section 5.

## Installation

### Prérequis

- Node.js 22 (voir `.nvmrc`) et pnpm 10 (`corepack enable`).
- Docker, pour la base Supabase locale.

### Démarrer

```bash
pnpm install
cp .env.example apps/web/.env.local   # puis remplir les valeurs
pnpm db:start                         # base Supabase locale (Docker)
pnpm dev                              # http://localhost:3000
```

`pnpm db:start` affiche l'URL et les clés de la base locale à copier dans `apps/web/.env.local`.

### Vérifier

| Commande                         | Rôle                                                                    |
| -------------------------------- | ----------------------------------------------------------------------- |
| `pnpm lint`                      | Règles de code                                                          |
| `pnpm typecheck`                 | Vérification des types TypeScript                                       |
| `pnpm test`                      | Tests unitaires (Vitest)                                                |
| `pnpm test:e2e`                  | Parcours dans le navigateur (Playwright : ordinateur, tablette, mobile) |
| `pnpm test:db`                   | Tests de la base (pgTAP), base locale démarrée                          |
| `scripts/test-db-sans-docker.sh` | Même chose sur un PostgreSQL simple, quand Docker n'est pas disponible  |

La page interne `/systeme-design` présente les composants de l'interface. Elle est désactivée en production.

### Organisation du code

```
apps/web/          Application Next.js (les 3 espaces + écrans)
packages/shared/   Code partagé : montants, erreurs, règles métier
supabase/          Configuration, migrations SQL, tests de la base
docs/              Documents de référence
```
