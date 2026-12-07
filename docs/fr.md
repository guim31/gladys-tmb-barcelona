# TMB Barcelona

Les prochains bus et métros de vos arrêts barcelonais dans Gladys, en temps réel : minutes d'attente,
ligne et destination, un widget de tableau de bord, un déclencheur de scène « passage imminent » et une
phrase prête pour votre enceinte.

Les données viennent de **TMB** (Transports Metropolitans de Barcelona) par son API officielle
(`api.tmb.cat`, temps réel iBus et iMetro). Il faut un **`app_id` et une `app_key` gratuits**, donnés à
la création d'une application sur le portail développeurs de TMB. Cette intégration n'est pas affiliée
à TMB.

**Développée sans identifiants TMB : vos retours sont les bienvenus.** Elle a été testée contre un faux
serveur fidèle (formes de réponse relevées sur la vraie API, vrais arrêts, stations et lignes), pas
contre l'API en direct.

## Ce que vous obtenez

- **Un appareil par arrêt suivi**, arrêt de bus ou station de métro, filtrable par lignes et
  direction : prochain passage et passage suivant (minutes), ligne et destination du prochain
  (texte).
- **Un widget de tableau de bord** avec les huit prochains passages d'un arrêt.
- **Un déclencheur de scène** : passage imminent, dans le nombre de minutes choisi.
- **Une action de scène** qui lit les prochains passages d'un arrêt, avec une phrase prête à envoyer
  par message ou sur une enceinte.

## Prérequis

- Gladys Assistant 5.3.0 ou plus récent.
- Un `app_id` et une `app_key` TMB gratuits, voir plus bas.
- Un accès à Internet depuis la machine de Gladys (l'intégration appelle `api.tmb.cat`).

## Installation

1. Dans Gladys, ouvrez **Intégrations → Installer depuis GitHub**.
2. Collez `https://github.com/guim31/gladys-tmb-barcelona` et installez.
3. Ouvrez l'onglet **Configuration** de l'intégration.

## Configuration

### Obtenir les identifiants

1. Ouvrez le [portail développeurs de TMB](https://developer.tmb.cat) et inscrivez-vous (gratuit).
2. Créez une application : le portail affiche son **app_id** et son **app_key**.
3. Collez-les dans **app_id TMB** et **app_key TMB**, puis enregistrez.

### Réglages

- **Langue des textes** : langue des noms de fonctionnalités (fixés à la création de l'appareil), du
  widget et des phrases de scène. Les noms d'arrêts et de destinations restent en catalan, comme TMB
  les écrit.
- **Fréquence de mise à jour** : 1, 2 (par défaut), 3, 5 ou 10 minutes. Entre deux lectures, les
  comptes à rebours continuent à partir des heures prévues.

### Ajouter un arrêt

1. **Chercher un arrêt** : saisissez un nom (`Catalunya`, `Diagonal`…) ou un code, en choisissant
   éventuellement bus ou métro. La réponse liste les arrêts de bus
   (`Pl Catalunya - Portal de l'Àngel · Barcelona [1103]`) et les stations de métro avec leurs lignes
   (`Catalunya · L1, L3 [6660126]`).
2. **Ajouter un arrêt** : choisissez arrêt de bus ou station de métro, puis saisissez le code entre
   crochets (ou le nom exact s'il est unique). Le code d'un arrêt de bus est aussi écrit sur l'arrêt.
   Filtres facultatifs :
   - **Lignes** : `V15, H16` ne garde que ces lignes, telles que TMB les écrit (`L1`, `L9S`, `59`).
     Pour une station de métro, elles sont vérifiées parmi les lignes de la station.
   - **Direction** : `Fondo` ne garde que les passages dont la destination contient ce texte (accents
     et majuscules ignorés).
3. Ouvrez l'onglet **Découverte** et ajoutez l'appareil à Gladys.

Un filtre qui ne correspond à aucun véhicule annoncé pour l'instant est accepté, avec une remarque :
une ligne peut simplement n'avoir encore aucun bus en route. Le même arrêt avec d'autres filtres donne
un autre appareil : ajoutez Catalunya L1 vers Fondo et vers Hospital de Bellvitge pour suivre les deux
sens. Jusqu'à 10 arrêts peuvent être suivis.

### Retirer un arrêt, voir l'état

- **Retirer un arrêt** : saisissez son nom tel que l'affiche l'état (`Catalunya (Métro · L1)`) ou son
  code. Son appareil reste dans Gladys jusqu'à ce que vous le supprimiez.
- **Voir ce qui est suivi** : les arrêts, si leur appareil existe, la dernière lecture, la pause quand
  rien n'est annoncé, la dernière erreur et les requêtes du jour.

## Appareils

| Fonctionnalité       | Type        | Contenu                                                |
| -------------------- | ----------- | ------------------------------------------------------ |
| Prochain passage     | durée (min) | minutes avant le prochain bus ou métro (0 = il arrive) |
| Passage suivant      | durée (min) | minutes avant le suivant                               |
| Ligne et destination | texte       | `V15 → Barceloneta`, `L3 → Trinitat Nova`              |

Sans passage annoncé (la nuit), les comptes à rebours affichent 1440 minutes et le texte le dit. Seuls
les passages gardés par les filtres comptent ; une station de métro compte les deux sens sauf filtre.

## Widget de tableau de bord

**Prochains passages** : choisissez un arrêt. Le widget affiche ses huit prochains passages (ligne,
destination, minutes, heure prévue), en vert quand il arrive dans la minute. Le titre est le nom donné
à l'appareil dans Gladys. Un réglage masque la légende.

## Déclencheurs de scène

**Passage imminent** : un bus ou un métro arrive à l'arrêt choisi dans le nombre de minutes choisi (1
à 20). Il peut être limité à une ligne, exactement comme TMB l'écrit, majuscules comprises (`V15`,
`H12`, `L1`). Il se déclenche une fois par passage, quand le compte à rebours atteint le nombre ; un
passage vu pour la première fois dans la fenêtre ne déclenche rien, et rien n'est annoncé à la
première lecture après un démarrage.

Variables transmises à la scène : arrêt, ligne, destination, heure prévue, minutes.

## Actions de scène

**Lire les prochains passages** : choisissez un arrêt, éventuellement une ligne. Sorties : une phrase
(`V15 vers Barceloneta à Pl Catalunya - Portal de l'Àngel : dans 2 et 10 min`), l'arrêt, la ligne et
la destination du prochain passage, les minutes d'attente, les minutes jusqu'au suivant et l'heure
prévue. La phrase suit la langue de la configuration.

## Exemples de scènes

- **Partir pour le bus** : déclencheur « Passage imminent », votre arrêt, ligne `V15`, 6 min →
  envoyer « Ton V15 passe dans {{minutes}} min » et faire clignoter la lumière de l'entrée.
- **Briefing du matin** : à 7 h 45 en semaine, action « Lire les prochains passages » → envoyer sa
  phrase à l'enceinte de la cuisine.
- **Seulement si ça vaut le coup de courir** : action « Lire les prochains passages », puis
  « Continuer seulement si » minutes est inférieur à 4 → envoyer une notification.

## Données, rafraîchissement et quotas

TMB ne publie aucun quota de requêtes pour son API gratuite. L'intégration les ménage tout de même :

- seuls les appareils créés dans Gladys sont lus : une requête par arrêt de bus distinct et par
  lecture, et une seule pour toutes les stations de métro suivies ;
- entre deux lectures, un battement toutes les 30 secondes fait vieillir le tableau (comptes à
  rebours, « passage imminent ») sans aucune requête ;
- quand rien n'est annoncé à aucun arrêt suivi (le métro et la plupart des bus TMB s'arrêtent vers
  minuit), une lecture tous les quarts d'heure ; quand le premier passage est à plus de 30 minutes,
  les lectures attendent 25 minutes avant lui ;
- une réponse HTTP 429 suspend les lectures 15 minutes ; des identifiants refusés les arrêtent une heure
  ou jusqu'à leur changement ; le widget et l'action de scène ne déclenchent jamais de lecture ;
- chercher un arrêt télécharge la liste des arrêts (environ 2,7 Mo) ou des stations (une requête par
  ligne de métro) une fois par jour ; ajouter un arrêt coûte une ou deux requêtes.

Un arrêt de bus lu toutes les 2 minutes de 6 h à minuit, c'est environ 540 requêtes par jour. Les
heures sont les prévisions de TMB à partir de la dernière position connue de chaque véhicule, à la
minute ; TMB ne donne ni horaire théorique, ni retard, ni suppression.

## Dépannage

- **« Saisissez votre app_id et votre app_key TMB »** : collez les deux valeurs de votre application
  dans la configuration.
- **« TMB refuse l'app_id et l'app_key »** : vérifiez-les (sans espace, la valeur entière, la même
  application) ; rien n'est lu pendant une heure, ou jusqu'à leur changement.
- **« TMB répond trop de requêtes »** : lisez moins souvent ou suivez moins d'arrêts ; les lectures
  reprennent après 15 minutes.
- **Aucun appareil dans Découverte** : ajoutez d'abord l'arrêt, avec « Ajouter un arrêt ».
- **Un arrêt n'affiche rien** : la nuit ou sur une ligne sans bus en route, TMB n'annonce rien ; les
  arrêts desservis seulement par d'autres opérateurs de l'AMB n'ont pas de temps réel TMB.
- **Un déclencheur ne se déclenche pas** : vérifiez la ligne (telle que TMB l'écrit) et que l'appareil
  existe dans Gladys : seuls les appareils créés sont lus.

## Limites

- Développée sans identifiants TMB et sans vivre à Barcelone : vos retours sont les bienvenus.
- Bus et métro TMB seulement : ni Rodalies, ni FGC, ni tramway, ni bus de nuit d'autres opérateurs
  (certaines lignes de l'AMB apparaissent aux arrêts TMB).
- Les noms des fonctionnalités sont fixés à la création de l'appareil.
- Pas d'alertes de service : l'API de TMB n'en donne pas pour le temps réel.
- Les noms d'arrêts et de destinations sont en catalan, comme TMB les écrit.

## Crédits

Données : API open data de [TMB](https://www.tmb.cat) ([developer.tmb.cat](https://developer.tmb.cat)).
Formes de réponse tirées des captures documentées par [tmb-cli](https://github.com/alegoml/tmb-cli)
(MIT, alegoml). Inspirée de l'intégration TMB de Home Assistant et des intégrations
`gladys-rejseplanen` et `gladys-tfl`.
