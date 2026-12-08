# Orchestre

## Binome :
Maxime Miloikovitch
Nael Belaib

## Lancer l'application
1. Ouvrir un terminal dans le dossier du projet et lancer un serveur local :
   ```bash
   npx http-server -c-1
   ```
   *(ou utiliser l'extension Live Server de VS Code)*
2. Ouvrir `http://localhost:8080` (ou l'adresse indiquée) dans **Chrome** ou **Edge**.
3. Cliquer sur **Démarrer** et autoriser l'accès à la webcam.

## Gestes reconnus
- **Pincement** : fait jouer l'instrument de la main concernée.
- **Monter / descendre la main** : change la note dans la gamme (plus haut = plus aigu).
- **Relâcher le pincement ou sortir la main du champ** : coupe le son de cet instrument.
- **Poing fermé** : Rien n'est joué.
- Les deux mains peuvent jouer en même temps et même lorsqu'elles se croisent.

## Principaux choix techniques

### Mesures et reconnaissance du pincement
- **Correction du ratio d'image** : les coordonnées changé en `x` par `aspect = videoWidth / videoHeight` pour ne pas déformer les mesures en 16/9.
- **Ne pas dépendre de la distance caméra** : la distance pouce–index `dist(p[4], p[8])` est divisée par la taille de la paume `dist(p[0], p[9])`. Le geste fonctionne donc à 50 cm comme à 1 m.
- **Ignorer poing fermé** : un pincement est accepté que si le bout de l'index reste éloigné du poignet (`dist(p[8], p[0]) > dist(p[5], p[0]) * 1.15`), ce qui évite l'activation quand la main est fermée.
- **Anti-clignotement avec hystérésis et stabilité** : deux seuils distincts pour entrer (`ENTREE_PINCE = 0.35`) et sortir (`SORTIE_PINCE = 0.5`) du pincement avec une `STABILITE = 3` images consécutives.

### Curseur et lissage
- **Point de prise** : milieu entre le bout du pouce (`p[4]`) et le bout de l'index (`p[8]`).
- **Lissage** : filtre `ALPHA = 0.45` sur `x` et `y` pour atténuer les tremblements.

### Gammes et découpage de la hauteur
- **Gammes de 8 notes** :
  - Main gauche (basse) : Do à Do4 (`130,81` Hz → `261,63` Hz).
  - Main droite (mélodie) : Do à Do5 (`261,63` Hz → `523,25` Hz).
- **Découpage vertical** : hauteur utile entre `MARGE_Y = 60` px (haut, aigu) et `H - MARGE_Y = 660` px découpée en 8 bandes égales.
- **Stabilité entre notes** : `HYSTERESIS_NOTE = 0.2` (20 %) de chaque côté de la note courante afin d'éviter toute alternance entre deux notes voisines.

### Identification persistante des deux mains
- Plutôt que d'utiliser `res.handedness` chaque main est suivie d'une image à l'autre avec la proximité spatiale sur la base du majeur (`p[9]`) :
- À l'apparition d'une ou deux mains l'attribution se fait selon la position horizontale à l'écran (`x < W / 2` pour la main gauche).
- Quand 2 mains sont visibles on choisit l'affectation (gauche/droite) qui minimise la somme des distances par rapport aux positions de l'image précédente. Chaque main conserve ainsi son instrument même en croisant l'autre.

### Synthèse audio (Web Audio API)
- **Contexte audio** : créé et relancé au clic sur le bouton Démarrer.
- **Deux instruments distincts** :
  - Main gauche (basse) : onde `sawtooth` + filtre passe-bas (`lowpass`) à `600` Hz.
  - Main droite (mélodie) : onde `triangle` + filtre passe-bas (`lowpass`) à `2500` Hz.
- **Son sans clic et sans note bloquée** : les changements de volume sont programmés sur `audioCtx.currentTime` (attaque linéaire de `30` ms vers `0.25` et relâchement linéaire de `80` ms vers `0`), et les changements de note utilisent `setTargetAtTime` (`15` ms). Quand une main relâche ou sort du champ son état `pince` repasse à `false` ce qui déclenche automatiquement l'arrêt propre du son.
