# Print Bridge Restoeat

Petit programme installé sur l'ordinateur de la caisse. Il reçoit les impressions de Restoeat
(bons de préparation, bons client, tickets de caisse, tests) et les envoie aux imprimantes du
restaurant, même quand elles ne sont pas joignables depuis Internet.

## Fonctionnement

1. Dans Restoeat, page **Imprimantes**, on crée un code d'appairage (10 minutes, usage unique).
2. Le Print Bridge envoie ce code à `POST /api/appareils/pont`. Le serveur crée un compte technique
   limité au restaurant et renvoie sa session. La clé secrète du serveur ne quitte jamais le serveur.
3. Ensuite le Print Bridge :
   - au démarrage, signale les travaux réservés mais jamais confirmés (`pont_demarrage`), qui passent
     « à vérifier » au lieu d'être réimprimés ;
   - écoute la file en temps réel et l'interroge toutes les 5 secondes en secours ;
   - réserve chaque travail de façon atomique (`reserver_travail`), l'imprime, puis confirme
     (`terminer_travail`). En cas d'échec, l'imprimante passe en alerte dans Restoeat et le travail est
     réessayé jusqu'à 5 fois, toutes les 30 secondes au moins.
4. La révocation dans Restoeat coupe le Print Bridge immédiatement.

## Branchements pris en charge

| Branchement              | Comment                                                                    | Réglage dans Restoeat |
| ------------------------ | -------------------------------------------------------------------------- | --------------------- |
| Réseau (Ethernet, Wi-Fi) | ESC/POS brut sur le port 9100                                              | Adresse IP et port    |
| USB                      | Imprimante partagée sous Windows, copie brute vers `\\localhost\<partage>` | Nom de partage        |
| Epson ePOS               | XML ePOS-Print en HTTP                                                     | Adresse IP            |

Accents : page de code PC858 (français et €). Papier 58 mm (32 caractères) ou 80 mm (48 caractères).

## Installation (Windows)

1. Installer Node.js 22 LTS ou plus récent.
2. Copier `pont.mjs` (obtenu avec `pnpm --filter @restoeat/print-bridge build`, dossier `dist/`) et
   `installation/installer.ps1` dans un même dossier.
3. Clic droit sur `installer.ps1` > « Exécuter avec PowerShell », puis saisir l'adresse de Restoeat
   et le code d'appairage.

En ligne de commande : `node pont.mjs appairer <CODE> --serveur https://…`, puis `node pont.mjs`.
La configuration est dans `%APPDATA%\Restoeat\pont.json` (lisible par l'utilisateur seulement).

## Limites connues (risque R4)

L'encodage suit la documentation Epson (ESC/POS, ePOS-Print), mais **il n'a pas encore été essayé sur
une vraie imprimante**. Les tests automatiques vérifient le contenu, les octets envoyés sur le port 9100
et le traitement des erreurs. À valider sur le matériel du restaurant pilote avant la mise en production
(bloc B26, guide des imprimantes).

## Étiquettes

Imprimantes d'étiquettes en TSPL (TSC, Xprinter et la plupart des modèles économiques) ou ZPL (Zebra),
à 203 points par pouce. Le format (largeur × hauteur en mm) se règle dans Restoeat. Ce qui ne tient pas
sur l'étiquette est coupé plutôt que de déborder sur la suivante.
