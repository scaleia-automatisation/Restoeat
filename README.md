# Restoeat

Plateforme SaaS de gestion des commandes et des opérations des restaurants : prise de commande, encaissement, écrans de cuisine, impression, équipe, statistiques et marketplace publique.

> **État actuel : phase de cadrage.** Aucune fonctionnalité n'est encore développée. Ce dépôt contient uniquement les documents de référence. Le développement commencera après validation du plan par le fondateur.

## Les trois espaces

| Espace | Pour qui | Adresse prévue |
|---|---|---|
| Super Admin | Le propriétaire de Restoeat | `/admin` |
| Espace restaurant | Gérants, caissiers, serveurs, cuisine | `/app/[restaurant]` |
| Marketplace publique | Les clients finaux | `/` et `/r/[restaurant]` |
| Écrans (cuisine, comptoir, statut) | Tablettes, TV, PC du restaurant | `/ecran/[id]` |

## Offres

| Offre | Prix | Contenu |
|---|---|---|
| ESSENTIELLE | 49,90 € / mois / restaurant | voir `docs/BUSINESS_RULES.md` §2 |
| PREMIUM | 99,90 € / mois / restaurant | voir `docs/BUSINESS_RULES.md` §2 |

## Pile technique (résumé)

Next.js 16 (App Router) · React · TypeScript strict · Tailwind CSS · Supabase (PostgreSQL, Auth, Realtime, Storage) · Stripe Billing · Print Bridge local en Node.js. Détails dans [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Documents de référence

| Document | Contenu |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Diagnostic, architecture, structure des dossiers, temps réel, impression |
| [`docs/DATABASE.md`](docs/DATABASE.md) | Modèle de données, tables, relations, conventions, migrations |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Multi-tenant, RLS, rôles, sessions, suspension, secrets |
| [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) | Règles métier par module |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Découpage en blocs, ordre de construction, risques, décisions à valider |
| [`docs/TESTS.md`](docs/TESTS.md) | Stratégie de tests et critères de validation d'un bloc |

## Règles du projet

- Les clés et mots de passe ne sont **jamais** commités. Le fichier local de clés est ignoré par git (`.gitignore`). Seul un fichier `.env.example` sans valeurs sera versionné.
- Base de données : noms de tables et colonnes en français, `snake_case`, sans accents.
- Chaque bloc est développé, testé, corrigé et documenté avant de passer au suivant.
- Aucune fonctionnalité simulée : ce qui n'est pas disponible est signalé comme tel.

## Installation

Sera rédigée au bloc 0 (socle technique) : prérequis, variables d'environnement, lancement local, base Supabase locale, tests.
