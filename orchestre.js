import { FilesetResolver, HandLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs';
// HandLandmarker permet de détécter les mains et leurs points caractéristiques dans une image
const video = document.getElementById('video');
const calque = document.getElementById('calque');
const ctx = calque.getContext('2d');
const W = calque.width, H = calque.height;          // 1280 x 720
const etat = document.getElementById('etat'); // regard si on peut démarrer et autoriser la caméra

//seuil utilisé pour décider que le pouce et l'index soient suffisament rapproché pour commencer un pincement

const ENTREE_PINCE = 0.35;
// seuil pour que le pincement sois relaché
const SORTIE_PINCE = 0.5;
// changement entre pince et pince pas doit etre observé pendant 3 ips
const STABILITE = 3;
// alpha = douceur du déplacement du curseur parcourt 45% de la distance qui le sépare de la pos détécté
// Si il est a 100 et dois aller a 200 : = 145 ( atténue les tremblements)
const ALPHA = 0.45;

//fréquent du son en hertz
const GAMME_GAUCHE = [ ["Do", 130.81],[ "Re", 146.83],[ "Mi", 164.81],[ "Fa", 174.61],[ "Sol", 195.99],[ "La", 220.00],[ "Si", 246.94], ["Do4", 261.63] ]
const GAMME_DROITE = [ ["Do", 261.63],[ "Re", 293.66],[ "Mi", 329.63],[ "Fa", 349.23],[ "Sol", 392.00],[ "La", 440.00],[ "Si", 493.88], ["Do5", 523.25] ]

//ecart pour la la derniere et premiere note
const MARGE_Y = 60;
//reglage qui evite que la note change sans arret lorsque le curseur tremble entre deux notes
const HYSTERESIS_NOTE = 0.2


// bouge plus vite en haut/bas que gauche droite ( rapport entre largeur et hauteur)
let aspect = 16 / 9;
// variable qui contiendra le detecteur de mains
let detecteur = null;
// audiocontext qui permettera de créer et de relier les elts qui produisnt le son
let audioCtx = null;

async function demarrerCamera() {
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false })
    await video.play();
    return video.videoWidth / video.videoHeight;
}

async function chargerModele() {
    const moteur = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm');
    return await HandLandmarker.createFromOptions(moteur, {
        baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU', // carte graphique
        },
        runningMode: 'VIDEO',
        //nombre de mains
        numHands: 2,
        }
    );
}

// On recupere le bouton HTML
const demarrer = document.getElementById('demarrer');
// listener
demarrer.addEventListener('click', async () => {
    demarrer.disabled = true;
    try {
        // on créer un audiocontext()
        audioCtx = new AudioContext();
        // On demande au system audio de fonctionner si il était suspendu
        await audioCtx.resume(); 
        //on créer des instruments : une onde en dents de scie qui donne du caractere au son
        // 600 : la fréquence de coupure du filtre , en hertz , qui attenu les fréquences aigues
        mains.gauche.instrument = creerInstrument('sawtooth', 600);
        //on créer l'instrument , une onde triangulaire, la fréquence de coupure de son filtre
        mains.droite.instrument = creerInstrument('triangle', 2500);
        // Changement du texte
        etat.textContent = 'Démarrage du modele...';
        // On charge le modele
        detecteur = await chargerModele();
        etat.textContent = 'Démarrage de la caméra...';
        // On charge la caméra
        aspect = await demarrerCamera();
        // si c'est passé on dit que c'est Pret
        etat.textContent = 'Prêt !';
        // appell fonction video 
        video.requestVideoFrameCallback(boucle);
    }
    catch (e) {
        // Sinon erreur
        etat.textContent = 'Erreur : ' + e;
        demarrer.disabled = false;
    }
});

// Bouton pour voir la caméra
const voirCamera = document.getElementById('voirCamera');
// Si le bouton change 
voirCamera.addEventListener('change', () => {
    // dit si la caméra est caché
    // si voirCamera.checked elle est pas hidden
    video.hidden = !voirCamera.checked;
})

//  checkbox pour voir les points
const voirPoints = document.getElementById('voirPoints');
// checkbox pour voir les Ips
const ips = document.getElementById('ips');

// quelles points reliés et ou les placés sur l'écran
// 21 points par main , de 0 a 20
// dessiner un trait entre le point 0 et 1 , 1 et 2 , etc..
// sa créer une
const SEGMENTS = [
    [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

// fonction qui transforme un point détécte en position sur le canvas
//p --> le point recu par la fonction entre 0 et 1
// p.x --> sa valeur horizontale entre 0 et 1
// py --> sa valeur verticale
// W et H --> largeur et hauteur du canvas en pixel
// converti les coordonées en pixel exemple [0,1] devient x : 0.5 , y 0.5
// p = landsmarks
const versEcran = (p) => ({

    // positions par rapport a la taille de l'image , 0.5 signifie la moitié
    // 1-.px inverse la gauche et la droite ppour suivre l'effet miroire de la vidéo. puis *W converti en pixel
    x: (1 - p.x) * W,
    // Converti la position verticale en pixel
    y: p.y * H,
});

// points = liste des 21 points de la main détécté par mediapipe
function dessinerMain(points, couleur) {
    // couleur des traits
    ctx.strokeStyle = couleur; 
    // couleurs de remplissage des formes
    ctx.fillStyle = couleur;
    // les triats auront une épaisseur de 3 pixels dans le canvas
    ctx.lineWidth = 3;
    // on parcourt le tableau des segments
    // on traduit les points en segments et on fait des traits entre tout les segments
    for (const [i, j] of SEGMENTS) {
        // on recupere les coordonées du point 1 et 2
        const p1 = versEcran(points[i]);
        const p2 = versEcran(points[j]);
        ctx.beginPath();
        // on créer un trait entre les deux
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        // on dessine reelement ce trait avec la couleur et epaisseur choisie
        ctx.stroke();
    }
    //couleurs de remplissage des formes
    ctx.fillStyle = 'white';
    for (const p of points) {
        // Pour chaque point , on recupere sa donnée reel sur l'écran
        const e = versEcran(p);
        // On créer un arc de cercle entre
        ctx.beginPath();
        // créer le rond sur chaque articulation ( chaque point )
        ctx.arc(e.x, e.y, 5, 0, 2 * Math.PI);
        ctx.fill();
    }
}

// compte les images traitées
let nbImages = 0;
// mémorise le moment du dernier calcul des ips
let dernierIps = 0;

function boucle(maintenant) {
    // au début dernierIps le temps de maintenant en milisecondes
    if (dernierIps === 0){
        dernierIps = maintenant;
    }
    nbImages += 1;
    //C'est une estimation des images par seconde , car la periode peut durer legerement plus d'une seconde
    if (maintenant - dernierIps >= 1000){
        ips.textContent = nbImages;
        nbImages = 0;
        dernierIps = maintenant
    }

    const res = detecteur.detectForVideo(video, maintenant);
    // on transmet les points a suivreMains qui met a jour mains.gauche et mains.droite
    suivreMains(res.landmarks);
    // On mémrosie si elle pincait et quel note était selectionné
    let pinceAvant = mains.gauche.pince;
    let noteAvant = mains.gauche.note;
    // on met a jour la main gauche , pincement , position du curseur et note
    majMain(mains.gauche);
    // on met a jour l'audio
    majAudio(mains.gauche, pinceAvant, noteAvant);
    pinceAvant = mains.droite.pince;
    noteAvant = mains.droite.note;
    majMain(mains.droite);
    majAudio(mains.droite, pinceAvant, noteAvant);

    ctx.clearRect(0, 0, W, H);
    // on dessine l'échelle des notes de gauches
    // mains.gauche ses données , a gauche et  a droite
    dessinerEchelle(mains.gauche, 16, 'Basse');
    dessinerEchelle(mains.droite, W - 106, 'Mélodie');
    // si on veut voir les points
    if (voirPoints.checked) {
        Object.values(mains).forEach(element => {
            if (element.points) {
                // on dessine le squelette
                dessinerMain(element.points, element.couleur);
            }
        });
    }
    // on dessine le curseur pour la main gauche et droite
    dessinerCurseur(mains.gauche);
    dessinerCurseur(mains.droite);
    // pour le prochain fps , réapelle cette fonction
    video.requestVideoFrameCallback(boucle);
}


const mains = {
    gauche: {
        
        couleur : '#7a2e8e',
        points: null,
        // une seule position pour la main
        pos: null,
        // indique si elle pince ou pas
        pince: false,
        // 3 changement de pincement pour trois images
        compte: 0,
        // position du curseur affiché entre le pouce et l'index
        curseur: null,
        gamme: GAMME_GAUCHE,
        // liste des notes que cette main peut joué avec freqs (0 Do , 1 ré)
        note: null,
        // contiendra les objets audio 
        instrument: null
    },
    droite : {
        couleur : '#e08a1e',
        points : null,
        pos: null,
        pince: false,
        compte: 0,
        curseur: null,
        gamme: GAMME_DROITE,
        note: null,
        instrument: null
    }
}
// renvoi l'écart , pour comparer les anciennes et nouvelles positions des mains pour savoir quel main correspond a laquelle
function distanceEcran(a, b){
    return Math.hypot(a.x - b.x, a.y - b.y);
}

// met a jour la position des mains et regard quel main est la main gauche et laquel est la main droite
function suivreMains(landmarks){
    let p0, p1;
    // landmarks est un tableau contenant les points détéctés pour chaque main
    switch (landmarks.length) {
        case 2:
            // on traduit cela en pixel
            p0 = versEcran(landmarks[0][9]);
            p1 = versEcran(landmarks[1][9]);
            // aucune des deux mains n'a une attribution précédente
            if (!mains.gauche.pos && !mains.droite.pos) {
                // on regard la quel est en premiere
                let ordreNormal = p0.x < p1.x;
                // si ordreNormal alors a gauche = p0
                mains.gauche.pos = ordreNormal ? p0 : p1;
                // si ordreNormal alors a droite = p1
                mains.droite.pos = ordreNormal ? p1 : p0;
                mains.gauche.points = ordreNormal ? landmarks[0] : landmarks[1];
                mains.droite.points = ordreNormal ? landmarks[1] : landmarks[0];
                // si une position précédente existe dejà
            } else {
                let coutA= 0;
                let coutB = 0;
                // si la main a gauche a une une attribution précédente
                if (mains.gauche.pos) {
                    // on calcule la distance entre la derniere attribution et l'ordre dees points vu
                    coutA += distanceEcran(mains.gauche.pos, p0);
                    coutB += distanceEcran(mains.gauche.pos, p1);
                } 
                if (mains.droite.pos) {
                    // on calcule la distance entre la derniere attribution de la main droite et l'ordre dees points vu
                    coutA += distanceEcran(mains.droite.pos, p1);
                    coutB += distanceEcran(mains.droite.pos, p0);
                }
                // si la main a droite est a droite de la main a gauche
                let ordreNormal = coutA <= coutB;
                if (ordreNormal) {
                    // si c'est l'ordre normal
                    // gauche = p0
                    mains.gauche.pos = p0;
                    mains.droite.pos = p1;
                    // on sttock de nouveau les points
                    mains.gauche.points = landmarks[0];
                    mains.droite.points = landmarks[1];
                }
                else {
                    mains.gauche.pos = p1;
                    mains.droite.pos = p0;
                    mains.gauche.points = landmarks[1];
                    mains.droite.points = landmarks[0];
                }
            }
            
            break;
        case 1:
            // si on a detecté qu'une main
            // p0 = base du majeur
            p0 = versEcran(landmarks[0][9]);
            let estGauche;
            // on calcule la distance entre le tableau de points et la distance de l'écran pour voir ou elle est
            if (mains.gauche.pos && mains.droite.pos) {
                // on regard si la main detecté est plus proche que la gauche ou la droite
                estGauche = distanceEcran(mains.gauche.pos, p0) < distanceEcran(mains.droite.pos, p0)
            } else if (mains.gauche.pos) { 
                // sinon si on detecte seulement la main gauche avant alors elle devient la main gauche
                estGauche = true;
            } else if (mains.droite.pos) { 
                estGauche = false;
            }
            else {
                // sinon si y'avais aucune position avant on faire par rapport a la moitié de l'écran
                estGauche = p0.x < W / 2;
            }

            if (estGauche) {
                // si ya que 1 main détécte et c la gauche , on stock les données
                mains.gauche.pos = p0;
                mains.gauche.points = landmarks[0];
                mains.droite.pos = null;
                mains.droite.points = null;
            } else {
                mains.droite.pos = p0;
                mains.droite.points = landmarks[0];
                mains.gauche.pos = null;
                mains.gauche.points = null;
            }
            break;

        default:
            mains.gauche.points = null;
            mains.gauche.pos = null;
            mains.droite.points = null;
            mains.droite.pos = null;
    }
}

function dist(a, b) {
    // calcule la distance entre deux points
    // comme les coordonées sont proportionelle a l'image et que l'image est plus large que haute , on multiplie l'écart horizontal par aspect pour tenir compte des proportions
    // le resultat est pas en pixel
    return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

function tailleMainNormaliser(p) {
    // distance entre le bout du pouce et le bout de l'index divisé par la distance entre le poignet et la abse du majeur
    // plus ce rapport est petit  , plus les bouts des doigts sont proches
    return dist(p[4], p[8]) / dist(p[0], p[9])
}

// p : points actuels de la main
// pinceAvant : etat précedent du pincement , true ou false
// pour vérifier que sa forme un pincement
function estPincementBrut(p, pinceAvant) {
    //on vérifie que le bout de l'index est plus éloigné que sa base avec une marge de 15% pour éviter des fausse detectin
    let indexLoin = dist(p[8], p[0]) > dist(p[5], p[0]) * 1.15;
    // plus le rapport est petit plus les bouts des doigts sont proches
    let ecart = tailleMainNormaliser(p);
    // on recupere le rapport d'écartement pince avant
    let seuil = pinceAvant ? SORTIE_PINCE : ENTREE_PINCE;
    return indexLoin && ecart < seuil;
}

// met a jour trois informations d'une main , son pincement , son curseur et sa note
// curseur = cercle au milieu qui sert a choisir la note
// majMain : vérifie ou on pince , calcule ou placer le curseur avec mouement adouci , choisi la note
function majMain(main) {
    // si la main n'est pas detecté
    if (!main.points) {
        main.compte = 0;
        main.curseur = null;
        main.pince = false;
        main.note = null;
    } else {
        // sinon on recupere si la main est pincée
        const brut = estPincementBrut(main.points, main.pince);
        // si c'est pareil pas de changement
        if (brut === main.pince) {
            main.compte = 0;
        }
        else {
            // sinon on compte un changement
            main.compte += 1;
        }
        // si ya eu un changement apres 3 images consecutives
        if (main.compte >= STABILITE) {
            main.pince = brut;
            main.compte = 0;
        }

        // milieu entre main.points[4] (bout du pouce) et main.points[8] (bout de l'index)
        // 4 = bout du pouce et 8 = bout de l'index
        // on calcule le milieu entre ces deux points
        let cible = versEcran({ x: (main.points[4].x + main.points[8].x) / 2, y: (main.points[4].y + main.points[8].y) / 2 });
        if (main.curseur === null) {
            // on deplace le curseur vers la cible
            main.curseur = cible;
        } else {
            // si ya deja un curseur on fait parcourir 45% de la cible restante
            main.curseur.x += ALPHA * (cible.x - main.curseur.x);
            main.curseur.y += ALPHA * (cible.y - main.curseur.y);
        }
        main.note = calculerNote(main.curseur.y, main.gamme, main.note);
        // on mémorise la note trouvée
    }
}

// dessine le curseur
function dessinerCurseur(main) {
    // si il a trouvé un curseur
    if (main.curseur) {
        ctx.beginPath();
        // on dessine le curseur , cercle , centré sur la position du curseur , 14 pixel de rayon , tour complet
        ctx.arc(main.curseur.x, main.curseur.y, 14, 0, 2 * Math.PI);
        // si la main pince
        if (main.pince) {
            // la couleur de la main c blanc et c un cercle rempli
            ctx.fillStyle = main.couleur;
            ctx.fill();
        } else {
            // sinon si elle pince pas bah on dessine le contour du cercle avec une epaisseur de 3
            ctx.strokeStyle = main.couleur;
            ctx.lineWidth = 3;
            ctx.stroke();
        }
        // si on a pas de note
        if (main.note !== null) {
            ctx.fillStyle = main.couleur;
            ctx.font = 'bold 20px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            // on écrit un text en gras au milieu qui dit la gamme de la note , décalé du curseur ( 20 pixel a droite et 6 en bas)
            ctx.fillText(main.gamme[main.note][0], main.curseur.x + 20, main.curseur.y + 6)
        }
    }
}
// fonction qui choisit une note selon la hauteur du curseur
function calculerNote(y, gamme, noteAvant) {
    // marge min et max ( laisser un espace)
    let yMin = MARGE_Y;
    let yMax = H - MARGE_Y;
    // transforme la hauteur en proportion entre 0 et 1
    let ratio = Math.max(0, Math.min(1, (yMax - y) / (yMax - yMin)));
    // ratio * la taille
    let note = ratio * gamme.length;
    // si jamais on dépasse un peu
    // si on a 4 , on garde si entre 3.8 et 5.2 donc noteAvant - Hysrerinos note et +
    if (noteAvant !== null && note >= noteAvant - HYSTERESIS_NOTE && note <= noteAvant + 1 + HYSTERESIS_NOTE){
        return noteAvant;
    }
    return Math.min(gamme.length - 1, Math.floor(note))
}

function creerInstrument(typeOnde, freqFiltre) {
    let osc = audioCtx.createOscillator();
    osc.type = typeOnde;
    let filtre = audioCtx.createBiquadFilter();
    filtre.type = 'lowpass';
    filtre.frequency.value = freqFiltre;
    let gain = audioCtx.createGain();
    gain.gain.value = 0;

    osc.connect(filtre);
    filtre.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    return {osc, gain};
}

// adapte le son aux gestes de la main : commencer une note , changer de note ou arreter le son
function majAudio(main, pinceAvant, noteAvant) {
    const t = audioCtx.currentTime;
    // on recupere l'instrument
    const { osc, gain } = main.instrument;
    // Pour rendre fluide
    // debut du pincement
    // si on a pas pincé avant et qu'on pince et qu'on a pas de note
    if (!pinceAvant && main.pince && main.note !== null) {
        // on regle la fréquence de l'oscillateur sur celle de la note selectionné
        // "La",440 [1] donne 440
        osc.frequency.setValueAtTime(main.gamme[main.note][1], t)
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(gain.gain.value, t);
        // on fait monter le temps progressivement jusqu'a 0.25 en 0.03 secondes
        gain.gain.linearRampToValueAtTime(0.25, t + 0.03);
    }
    //changement de note pendant le pincement
    if (pinceAvant && main.pince && main.note !== noteAvant && main.note !== null) {
        // pareil mais progressive
        osc.frequency.setTargetAtTime(main.gamme[main.note][1], t, 0.015);
    }
    //fin du pincement ou main sortie du champ
    if (pinceAvant && !main.pince){
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(gain.gain.value, t);
        // on fait descdndre progressivement a 0 le volume t jusqu'a 0 en 80 ms
        gain.gain.linearRampToValueAtTime(0, t + 0.08);
    }
}
// dessine echelle + case colorée si jouée

function dessinerEchelle(main, x, titre) {
    const largeur = 90;
    // on partage la hauteur entre les notes disponibles , ici 600 pixels / 8 notes = 75 pixels par case
    const hauteurCase = (H - 2 * MARGE_Y) / main.gamme.length;

    // On choisit le texte a affiché au dessus
    // Si la main PINCE on met JOUE , sinon si la main ne pince pas mais est présente alors silente sinon absente
    const statut = main.pince ? 'JOUE' : (main.points ? 'silence' : 'absente');
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = main.pince ? main.couleur : 'white';
    // print du statut en haut
    ctx.fillText(`${titre} · ${statut}`, x + largeur / 2, MARGE_Y / 2);

    // On recupere les énoncés
    for (let i = 0; i < main.gamme.length; i++) {
        // On calcule ou placer la case verticalement. La premiere est en bas , puis chaque nv en haut
        const yCase = (H - MARGE_Y) - (i + 1) * hauteurCase;
        // est ce que cette case correspond a la note selectionnéé ?
        const estActive = i === main.note;

        // Fond selon l'état
        if (estActive && main.pince) {
            ctx.fillStyle = main.couleur;
        } else if (estActive) {
            // transparente
            ctx.fillStyle = main.couleur + '55';
        } else {
            //sinon noir transparent
            ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        }
        // espacement de 4 pixels
        ctx.fillRect(x, yCase, largeur, hauteurCase - 4);

        // Bordure ( colorée et plus épaisse si note selectioné , sinon blanche est discrete)
        ctx.strokeStyle = estActive ? main.couleur : 'rgba(255, 255, 255, 0.25)';
        // si elle est active elle est plus épaisse
        ctx.lineWidth = estActive ? 3 : 1;
        // on la draw
        ctx.strokeRect(x, yCase, largeur, hauteurCase - 4);

        // Nom de la note
        ctx.fillStyle = 'white';
        // si elle est active en bold sinon non
        ctx.font = estActive ? 'bold 18px sans-serif' : '15px sans-serif';
        // on draw le text en le recuperant du tableau 
        ctx.fillText(main.gamme[i][0], x + largeur / 2, yCase + (hauteurCase - 4) / 2);
    }
}