# L'orchestre gestuel

## Binôme
- Nom Prénom 1 *(à compléter)*
- Nom Prénom 2 *(à compléter)*

## Lancer l'application
1. Ouvrir un terminal dans le dossier du projet et lancer un serveur local :
   ```bash
   npx http-server -c-1
   ```
   *(ou utiliser l'extension Live Server de VS Code)*
2. Ouvrir `http://localhost:8080` (ou l'adresse indiquée) dans **Chrome** ou **Edge**.
3. Cliquer sur **Démarrer** et autoriser l'accès à la webcam.

## Gestes reconnus
- **Pincement (pouce contre index)** : fait jouer l'instrument de la main concernée.
- **Monter / descendre la main** : change la note dans la gamme (plus haut = plus aigu).
- **Relâcher le pincement** ou **sortir la main du champ** : coupe le son de cet instrument.
- **Poing fermé** : ignoré (n'est pas confondu avec un pincement).
- Les deux mains peuvent jouer simultanément et indépendamment, même lorsqu'elles se croisent.

## Principaux choix techniques

### Identification et suivi des deux mains
MediaPipe (`HandLandmarker`, `numHands: 2`) ne garantit pas un ordre stable des mains ni une étiquette `handedness` fiable lorsque les mains se croisent. Nous suivons donc deux emplacements persistants (`gauche` et `droite`) à l'aide de la position écran du centre de la paume (point `9`, base du majeur) :
- à l'apparition sans historique, la main la plus à gauche de l'écran en miroir reçoit l'instrument gauche, l'autre l'instrument droit ;
- ensuite, à chaque image, les mains détectées sont associées aux emplacements précédents en minimisant la somme des distances euclidiennes (`distanceEcran`). Chaque main conserve ainsi son instrument même en croisant l'autre.

### Détection fiable du pincement et anti-poing
- Les distances sont corrigées par le ratio de la caméra (`aspect = videoWidth / videoHeight`) puis normalisées par la taille de la paume (`dist(p[0], p[9])`) afin de fonctionner aussi bien à 50 cm qu'à 1 m.
- Pour éviter de prendre un poing fermé pour un pincement, on exige que le bout de l'index soit éloigné du poignet : `dist(p[8], p[0]) > dist(p[5], p[0]) * 1.15`.
- **Hystérésis** : entrée en pincement sous `0.35`, sortie au-dessus de `0.50`.
- **Stabilité** : un changement d'état n'est validé qu'après `3` images consécutives identiques.

### Point de prise, lissage et découpage de la hauteur
- Le curseur de chaque main est le milieu entre le bout du pouce (`4`) et le bout de l'index (`8`), qui bouge peu lors du pincement, lissé par filtre exponentiel (`ALPHA = 0.45`).
- La hauteur utile du canvas (`MARGE_Y = 60` px en haut et en bas) est découpée en **8 bandes égales** correspondant à la **gamme de Do majeur** :
  - Main gauche (**Basse**, onde `sawtooth` + filtre passe-bas 450 Hz) : `Do3` à `Do4` (130,8 Hz à 261,6 Hz) ;
  - Main droite (**Mélodie**, onde `triangle` + filtre passe-bas 1800 Hz) : `Do4` à `Do5` (261,6 Hz à 523,3 Hz).
- Une **hystérésis de 20 %** (`HYSTERESIS_NOTE = 0.2`) autour des frontières de bandes empêche la note d'osciller lorsque la main est immobile près d'une limite.

### Synthèse sonore sans clic (Web Audio API)
- Le contexte `AudioContext` est créé au clic sur **Démarrer**.
- Chaque main pilote un oscillateur continu (`OscillatorNode → BiquadFilterNode → GainNode → destination`) dont le gain vaut `0` au repos.
- Au début d'un pincement, le gain monte linéairement en `30 ms` (`linearRampToValueAtTime`) ; au changement de note, la fréquence glisse proprement (`setTargetAtTime`, constante `15 ms`) ; au relâchement ou à la sortie du champ, le gain redescend à `0` en `60 ms`. Aucun clic n'est audible et aucune note ne peut rester bloquée.
