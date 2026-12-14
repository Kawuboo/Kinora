# Kinora

Site de test pour regarder une vidéo entre amis. Ouvrir [Kinora](https://kawuboo.github.io/Kinora/) après activation de GitHub Pages.

## Premier essai

1. Depuis un ordinateur, choisir une vidéo de test au format MP4 (H.264 et AAC) ou un fichier MKV ou WebM compatible avec les deux navigateurs.
2. Cliquer sur **Inviter**, copier le lien dans une conversation privée et laisser l’onglet ouvert. Le lien d’invitation contient une clé aléatoire. L’adresse de la page d’accueil seule ne permet pas de rejoindre le salon.
3. Depuis un autre navigateur, ouvrir cette invitation, saisir un pseudo et rejoindre la séance. Si le navigateur bloque la lecture automatique, cliquer sur **Activer la lecture**.
4. Vérifier le son, la pause, le déplacement dans la vidéo, le passage à la vidéo suivante et le verrouillage du salon. Seul l’hôte décide de la position commune. Chaque spectateur peut régler son volume et charger localement un fichier SRT ou VTT.

## Vérifier la résolution

Sous le lecteur, **Hôte** affiche les dimensions détectées par le navigateur de la personne qui partage le fichier. **Toi** indique celles du lecteur du spectateur. Les valeurs se mettent à jour au chargement et en cas de changement de dimensions. Cliquer dessus pour voir le détail. Si les deux indiquent une hauteur de 480 pixels, vérifier la copie exacte ouverte par l’hôte. Le transfert conserve la piste vidéo sans réencodage.

L’hôte peut aussi consulter l’état de chaque lecteur dans la liste des spectateurs. « Image chargée » confirme qu’une première image est disponible dans le navigateur. Cela ne garantit pas la compatibilité du son ou des sous-titres. Une alerte de format concerne le fichier en cours.

## Fichiers MKV

L’hôte sélectionne un MKV et attend la fin de l’analyse locale. Le fichier original reste intact. Avant le début de la lecture, Kinora prépare automatiquement le **Mode MP4** pour une vidéo H.264 avec une piste AAC compatible ou sans son. Le bouton reste disponible pour les autres cas pris en charge. Ce changement de conteneur (remuxage) conserve les données vidéo et ne corrige pas un codec vidéo non pris en charge. L’image reste encodée en H.264 ou HEVC. Un décodeur compatible reste nécessaire pour chaque navigateur, en particulier pour HEVC ou la vidéo 10 bits.

- **Son** permet à l’hôte de changer de piste pour toute la séance. Essayer d’abord une piste AAC. Le mode MP4 peut aussi reprendre le MP3 ou Opus selon le navigateur. Si le son reste absent, l’option **AAC stéréo** demande confirmation avant de charger FFmpeg depuis jsDelivr et de convertir uniquement le son sur l’appareil de l’hôte. Cette option expérimentale peut être lente ou échouer par manque de mémoire.
- Chaque spectateur choisit ses **Sous-titres**. Kinora extrait les textes UTF-8, ASS, SSA et WebVTT, y compris certaines pistes compressées en zlib. Les styles et effets ASS sont simplifiés. Kinora affiche les images PGS par-dessus la vidéo et demande chaque dialogue à l’hôte selon la position de lecture. Certaines compositions complexes ou réparties sur plusieurs instants peuvent ne pas s’afficher. Les pistes VobSub et les pistes illisibles sont signalées dans la liste.
- Si aucune piste ne convient, l’hôte peut cliquer sur **Partager des sous-titres** et choisir un fichier SRT, VTT, ASS ou SSA en UTF-8. Ce fichier devient disponible pour les invités actuels et ceux qui rejoignent la séance. Chacun choisit ensuite sa piste dans le menu. L’option **Importer pour moi** conserve les sous-titres sur l’appareil de la personne qui les importe. Le partage vaut pour la vidéo en cours.
- L’analyse lit le MKV par blocs et peut prendre du temps. Un changement de piste reconstruit l’index MP4 et recharge le lecteur des participants. Le fichier MKV original entier reste accessible aux invités dans les données du MP4. Partager seulement avec des personnes de confiance.

## Hébergement et limites

Dans les [réglages Pages](https://github.com/Kawuboo/Kinora/settings/pages), choisir **Deploy from a branch**, puis **main**, **/ (root)** et **Save**. Les fichiers sont prêts à servir en HTTPS sans compilation. Ouvrir directement index.html sur disque permet uniquement de tester le lecteur local.

La découverte des pairs utilise PeerJS Cloud, le client PeerJS 1.5.5 servi par jsDelivr et les serveurs STUN de Google et Cloudflare. Le service worker transmet les requêtes de plages d’octets du lecteur à l’onglet invité. Celui-ci demande les morceaux à l’hôte sur un canal de données WebRTC. Le code ne dépose aucune vidéo sur GitHub. Le débit montant nécessaire augmente avec le nombre de spectateurs. Aucun relais TURN dans cette version. Certains réseaux ou codecs peuvent empêcher la lecture.

Utiliser uniquement des vidéos dont le partage est autorisé et des invitations privées entre personnes de confiance. Les pairs peuvent connaître leur adresse IP respective et un invité peut conserver le fichier. Exclure une personne coupe sa connexion actuelle. Verrouiller le salon empêche les nouvelles entrées. La fermeture de l’onglet hôte termine la séance.

## Vérifications

Avec Node.js 22 ou plus récent, lancer `node tests/transfer.cjs` puis `node tests/matroska.cjs` et `node tests/subtitles.cjs` depuis la racine du dépôt. Le test simule le transport et les lecteurs, vérifie les plages HTTP et les octets reçus et contrôle le rôle de l’hôte. Un essai réel sur deux réseaux reste nécessaire pour valider la connectivité.