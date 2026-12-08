# Guide des imprimantes

Restoeat imprime les bons de préparation (cuisine, bar), les bons client, les tickets de caisse et les étiquettes. Les impressions passent par le **Print Bridge**, un petit programme installé sur l'ordinateur de la caisse, qui les reçoit de Restoeat et les envoie aux imprimantes du restaurant.

## 1. Imprimantes compatibles

| Type | Langage | Exemples | Branchement |
| --- | --- | --- | --- |
| Tickets 80 mm ou 58 mm | ESC/POS | Epson TM-T20, TM-T88, Xprinter, Rongta, Bixolon | Réseau (recommandé) ou USB |
| Tickets Epson réseau | Epson ePOS | Epson TM-m30, TM-T88VI | Réseau |
| Étiquettes | TSPL ou ZPL | TSC, Xprinter étiquettes, Zebra | Réseau ou USB |

Les accents et le symbole € sont pris en charge (page de code PC858). Le texte s'adapte à la largeur : 48 caractères en 80 mm, 32 en 58 mm.

> Important : l'encodage suit la documentation des fabricants et est vérifié par des tests automatiques, mais il doit être essayé sur l'imprimante du restaurant pilote avant l'ouverture (impression de test ci-dessous).

## 2. Brancher l'imprimante

**En réseau (conseillé)** : brancher l'imprimante sur la box (câble Ethernet) ou la connecter au Wi-Fi. Imprimer la page de configuration de l'imprimante (bouton FEED maintenu à l'allumage sur la plupart des modèles) pour lire son **adresse IP**. Demander à la box de toujours lui donner la même adresse (bail fixe / DHCP statique).

**En USB** : installer le pilote du fabricant sous Windows, puis partager l'imprimante (Paramètres > Imprimantes > Propriétés > Partage) avec un nom simple, par exemple `ticket`.

## 3. Installer le Print Bridge (Windows)

1. Installer Node.js 22 LTS (nodejs.org).
2. Copier dans un dossier les fichiers `pont.mjs` et `installer.ps1` fournis par Restoeat.
3. Dans Restoeat, menu **Imprimantes**, carte « Print Bridge » > « Créer un code pour le Print Bridge » : un code s'affiche pendant 10 minutes.
4. Clic droit sur `installer.ps1` > « Exécuter avec PowerShell », puis saisir l'adresse de Restoeat et le code.
5. Le Print Bridge démarre avec Windows. Il doit rester allumé pendant le service.

Pour le retirer : « Révoquer » dans le menu Imprimantes ; il est coupé immédiatement.

## 4. Déclarer les imprimantes dans Restoeat

Menu **Imprimantes** :

1. « Nouvelle imprimante » : nom (par exemple « Cuisine »), langage (ESC/POS, ePOS, TSPL, ZPL), largeur du papier, et l'adresse IP et le port (9100 en général) ou le nom de partage USB.
2. « Impression automatique » : choisir si les commandes sortent sur papier, à l'écran ou les deux, puis ajouter une règle par document : ce que chaque imprimante reçoit (bons d'un poste de préparation, bons client, tickets de caisse, étiquettes) et le nombre d'exemplaires.
3. « Imprimer un test » : vérifier les accents, le symbole de la devise et la coupe du papier.

## 5. En cas de problème

| Ce que vous voyez | Que faire |
| --- | --- |
| L'imprimante passe « en alerte » dans Restoeat | Vérifier papier, capot, câble ou Wi-Fi. Restoeat réessaie 5 fois, puis le travail attend une réimpression manuelle. |
| Rien ne sort, aucune alerte | Vérifier que l'ordinateur du Print Bridge est allumé et connecté. Le menu Imprimantes indique sa dernière activité. |
| Caractères bizarres à la place des accents | Vérifier que le langage choisi correspond à l'imprimante (ESC/POS ou ePOS). |
| Texte coupé ou trop étroit | Vérifier la largeur du papier (58 ou 80 mm). |
| Un ticket est sorti deux fois après une coupure | Normal : au redémarrage, les travaux non confirmés passent « à vérifier » au lieu d'être réimprimés automatiquement. Vérifiez avant de relancer. |
