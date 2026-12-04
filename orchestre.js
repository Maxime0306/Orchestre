import { FilesetResolver, HandLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs';

const video = document.getElementById('video');
const calque = document.getElementById('calque');
const ctx = calque.getContext('2d');
const W = calque.width, H = calque.height;          // 1280 x 720
const etat = document.getElementById('etat');

const ENTREE_PINCE = 0.35;
const SORTIE_PINCE = 0.5;
const STABILITE = 3;
const ALPHA = 0.45;

// Paramètres des gammes et du découpage vertical
const MARGE_Y = 60;           // marge haut/bas sur le canvas (px)
const HYSTERESIS_NOTE = 0.2;  // 20 % d'une bande pour éviter le clignotement aux frontières

// Gamme de Do majeur : 8 notes graves (octave 3 -> 4) pour la main gauche
const GAMME_GAUCHE = [
    { nom: 'Do3',  freq: 130.81 },
    { nom: 'Ré3',  freq: 146.83 },
    { nom: 'Mi3',  freq: 164.81 },
    { nom: 'Fa3',  freq: 174.61 },
    { nom: 'Sol3', freq: 196.00 },
    { nom: 'La3',  freq: 220.00 },
    { nom: 'Si3',  freq: 246.94 },
    { nom: 'Do4',  freq: 261.63 },
];

// Gamme de Do majeur : 8 notes aiguës (octave 4 -> 5) pour la main droite
const GAMME_DROITE = [
    { nom: 'Do4',  freq: 261.63 },
    { nom: 'Ré4',  freq: 293.66 },
    { nom: 'Mi4',  freq: 329.63 },
    { nom: 'Fa4',  freq: 349.23 },
    { nom: 'Sol4', freq: 392.00 },
    { nom: 'La4',  freq: 440.00 },
    { nom: 'Si4',  freq: 493.88 },
    { nom: 'Do5',  freq: 523.25 },
];

let aspect = 16 / 9;
let detecteur = null;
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
        numHands: 2,
        }
    );
}

const demarrer = document.getElementById('demarrer');
demarrer.addEventListener('click', async () => {
    demarrer.disabled = true;
    try {
        etat.textContent = 'Démarrage du modele...';
        detecteur = await chargerModele();
        etat.textContent = 'Démarrage de la caméra...';
        aspect = await demarrerCamera();
        // Le navigateur exige une action utilisateur (clic) pour activer l'audio
        demarrerAudio();
        etat.textContent = 'Prêt ! Pincez les doigts pour jouer.';
        video.requestVideoFrameCallback(boucle);
    }
    catch (e) {
        etat.textContent = 'Erreur : ' + e;
        demarrer.disabled = false;
    }
});

const voirCamera = document.getElementById('voirCamera');
voirCamera.addEventListener('change', () => {
    video.hidden = !voirCamera.checked;
})

const voirPoints = document.getElementById('voirPoints');
const ips = document.getElementById('ips');
const duree = document.getElementById('duree');
const etatGauche = document.getElementById('etatGauche');
const etatDroite = document.getElementById('etatDroite');

const SEGMENTS = [
    [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

const versEcran = (p) => ({
    x: (1 - p.x) * W,
    y: p.y * H,
});

function dessinerMain(points, couleur) {
    ctx.strokeStyle = couleur;
    ctx.fillStyle = couleur;
    ctx.lineWidth = 3;

    for (const [i, j] of SEGMENTS) {
        const p1 = versEcran(points[i]);
        const p2 = versEcran(points[j]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
    }

    ctx.fillStyle = 'white';
    for (const p of points) {
        const e = versEcran(p);
        ctx.beginPath();
        ctx.arc(e.x, e.y, 5, 0, 2 * Math.PI);
        ctx.fill();
    }
}

let nbImages = 0;
let dernierIps = 0;

function boucle(maintenant) {
    if (dernierIps === 0){
        dernierIps = maintenant;
    }
    nbImages += 1;
    if (maintenant - dernierIps >= 1000){
        ips.textContent = nbImages;
        nbImages = 0;
        dernierIps = maintenant
    }
    const t0 = performance.now();
    const res = detecteur.detectForVideo(video, maintenant);
    duree.textContent = (performance.now() - t0).toFixed(1) + ' ms';

    suivreMains(res.landmarks);
    majMain(mains.gauche);
    majMain(mains.droite);
    majSon(mains.gauche);
    majSon(mains.droite);
    majPanneau();

    ctx.clearRect(0, 0, W, H);
    dessinerEchelle(mains.gauche);
    dessinerEchelle(mains.droite);
    if (voirPoints.checked) {
        Object.values(mains).forEach(element => {
            if (element.points){
                dessinerMain(element.points, element.couleur);
            }
        });
    }
    dessinerCurseur(mains.gauche);
    dessinerCurseur(mains.droite);
    video.requestVideoFrameCallback(boucle);
}

const mains = {
    gauche : {
        nom : 'Basse',
        cote : 'gauche',
        couleur : '#7a2e8e',
        gamme : GAMME_GAUCHE,
        points : null,
        pos: null,
        pince: false,
        pinceAvant: false,
        compte: 0,
        curseur: null,
        note: null,
        noteAvant: null,
        instrument: null,
    },
    droite : {
        nom : 'Mélodie',
        cote : 'droite',
        couleur : '#e08a1e',
        gamme : GAMME_DROITE,
        points : null,
        pos: null,
        pince: false,
        pinceAvant: false,
        compte: 0,
        curseur: null,
        note: null,
        noteAvant: null,
        instrument: null,
    }
}

function distanceEcran(a, b){
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function suivreMains(landmarks){
    let p0, p1;
    switch (landmarks.length) {
        case 2:
            p0 = versEcran(landmarks[0][9]);
            p1 = versEcran(landmarks[1][9]);

            if (!mains.gauche.pos && !mains.droite.pos) {
                let ordreNormal = p0.x < p1.x;
                mains.gauche.pos = ordreNormal ? p0 : p1;
                mains.droite.pos = ordreNormal ? p1 : p0;
                mains.gauche.points = ordreNormal ? landmarks[0] : landmarks[1];
                mains.droite.points = ordreNormal ? landmarks[1] : landmarks[0];
            } else {
                let coutA= 0;
                let coutB = 0;
                if (mains.gauche.pos) {
                    coutA += distanceEcran(mains.gauche.pos, p0);
                    coutB += distanceEcran(mains.gauche.pos, p1);
                } if (mains.droite.pos) {
                    coutA += distanceEcran(mains.droite.pos, p1);
                    coutB += distanceEcran(mains.droite.pos, p0);
                }
                let ordreNormal = coutA <= coutB;
                if (ordreNormal) {
                    mains.gauche.pos = p0;
                    mains.droite.pos = p1;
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
            p0 = versEcran(landmarks[0][9]);
            let estGauche;
            if (mains.gauche.pos && mains.droite.pos) {
                estGauche = distanceEcran(mains.gauche.pos, p0) < distanceEcran(mains.droite.pos, p0)
            } else if (mains.gauche.pos) { 
                estGauche = true;
            } else if (mains.droite.pos) { 
                estGauche = false;
            }
            else {
                estGauche = p0.x < W / 2;
            }

            if (estGauche) {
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
    return Math.hypot((a.x - b.x) * aspect, a.y - b.y);
}

function tailleMainNormaliser(p){
    return dist(p[4], p[8]) / dist(p[0], p[9])
}

function estPincementBrut(p, pinceAvant){
    let indexLoin = dist(p[8], p[0]) > dist(p[5], p[0]) * 1.15;
    let ecart = tailleMainNormaliser(p);
    let seuil = pinceAvant ? SORTIE_PINCE : ENTREE_PINCE;
    return indexLoin && ecart < seuil;
}

function majMain(main){
    if (!main.points) {
        main.compte = 0;
        main.curseur = null;
        main.pince = false;
        main.note = null;
    } else {
        const brut = estPincementBrut(main.points, main.pince);
        if (brut === main.pince) {
            main.compte = 0;
        }
        else {
            main.compte += 1;
        }
        if (main.compte >= STABILITE) {
            main.pince = brut;
            main.compte = 0;
        }

        // milieu entre main.points[4] (bout du pouce) et main.points[8] (bout de l'index)
        let cible = versEcran({ x: (main.points[4].x + main.points[8].x) / 2, y: (main.points[4].y + main.points[8].y) / 2 });
        if (main.curseur === null) {
            main.curseur = cible;
        } else {
            main.curseur.x += ALPHA * (cible.x - main.curseur.x);
            main.curseur.y += ALPHA * (cible.y - main.curseur.y);
        }

        // Hauteur -> indice de note dans la gamme (avec hystérésis)
        main.note = calculerNote(main.curseur.y, main.gamme, main.note);
    }
}

// ============================================================================
// Étape 4 : hauteur de la main -> note dans la gamme (avec hystérésis)
// ============================================================================
function calculerNote(y, gamme, noteAvant) {
    const n = gamme.length;
    const hauteurUtile = H - 2 * MARGE_Y;
    // ratio = 0 en bas (grave), 1 en haut (aigu)
    const ratio = Math.max(0, Math.min(1, (H - MARGE_Y - y) / hauteurUtile));
    const val = ratio * n;

    // Hystérésis : tant qu'on reste dans la bande de la note précédente (+ marge), on ne change pas
    if (noteAvant !== null && val >= noteAvant - HYSTERESIS_NOTE && val <= noteAvant + 1 + HYSTERESIS_NOTE) {
        return noteAvant;
    }
    return Math.min(n - 1, Math.floor(val));
}

// ============================================================================
// Étape 5 : synthèse sonore avec la Web Audio API (2 instruments sans clic)
// ============================================================================
function creerInstrument(typeOnde, freqFiltre, volumeMax) {
    const osc = audioCtx.createOscillator();
    const filtre = audioCtx.createBiquadFilter();
    const gain = audioCtx.createGain();

    osc.type = typeOnde;
    osc.frequency.value = 220;

    filtre.type = 'lowpass';
    filtre.frequency.value = freqFiltre;

    // Volume à 0 au départ : l'oscillateur tourne en continu mais est silencieux
    gain.gain.value = 0;

    // Graphe audio : Oscillateur -> Filtre -> Gain -> Sortie
    osc.connect(filtre);
    filtre.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();

    return { osc, filtre, gain, volumeMax };
}

function demarrerAudio() {
    if (!audioCtx) {
        audioCtx = new AudioContext();
        // Main gauche : basse chaude et grave (onde en dents de scie + filtre passe-bas à 450 Hz)
        mains.gauche.instrument = creerInstrument('sawtooth', 450, 0.22);
        // Main droite : mélodie douce et aiguë (onde triangulaire + filtre passe-bas à 1800 Hz)
        mains.droite.instrument = creerInstrument('triangle', 1800, 0.25);
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

function majSon(main) {
    if (!audioCtx || !main.instrument) return;

    const { osc, gain, volumeMax } = main.instrument;
    const t = audioCtx.currentTime;
    const joueAvant = main.pinceAvant;
    const joueMaintenant = main.pince && main.note !== null;

    // Événement 1 : début du pincement -> attaque douce (30 ms) pour éviter tout clic
    if (!joueAvant && joueMaintenant) {
        const freq = main.gamme[main.note].freq;
        osc.frequency.cancelScheduledValues(t);
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(gain.gain.value, t);
        gain.gain.linearRampToValueAtTime(volumeMax, t + 0.03);
    }
    // Événement 2 : changement de note pendant le pincement -> transition rapide et propre
    else if (joueAvant && joueMaintenant && main.note !== main.noteAvant) {
        const freq = main.gamme[main.note].freq;
        osc.frequency.cancelScheduledValues(t);
        osc.frequency.setTargetAtTime(freq, t, 0.015);
    }
    // Événement 3 : fin du pincement ou main hors du champ -> relâchement doux (60 ms)
    else if (joueAvant && !joueMaintenant) {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(gain.gain.value, t);
        gain.gain.linearRampToValueAtTime(0, t + 0.06);
    }

    main.pinceAvant = joueMaintenant;
    main.noteAvant = main.note;
}

// ============================================================================
// Étape 6 : retour visuel (échelles de notes, curseurs, panneau d'état)
// ============================================================================
function dessinerEchelle(main) {
    const n = main.gamme.length;
    const largeur = 110;
    const x = main.cote === 'gauche' ? 20 : W - 20 - largeur;
    const hauteurUtile = H - 2 * MARGE_Y;
    const hauteurCase = hauteurUtile / n;

    // En-tête de l'échelle (nom de l'instrument + état)
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const statut = !main.points ? 'Absente' : main.pince ? 'JOUE' : 'Prête';
    ctx.fillStyle = main.pince ? main.couleur : 'rgba(255, 255, 255, 0.85)';
    ctx.fillText(`${main.nom} (${statut})`, x + largeur / 2, MARGE_Y / 2);

    // Cases des notes (indice 0 en bas = grave, indice n-1 en haut = aigu)
    for (let i = 0; i < n; i++) {
        const yCase = H - MARGE_Y - (i + 1) * hauteurCase;
        const estActive = main.note === i;
        const joueCetteNote = estActive && main.pince;

        // Fond de la case
        if (joueCetteNote) {
            ctx.fillStyle = main.couleur;
        } else if (estActive) {
            ctx.fillStyle = main.couleur + '66'; // couleur semi-transparente (survol)
        } else {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        }
        ctx.fillRect(x, yCase + 2, largeur, hauteurCase - 4);

        // Bordure
        ctx.strokeStyle = estActive ? 'white' : 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = estActive ? 2.5 : 1;
        ctx.strokeRect(x, yCase + 2, largeur, hauteurCase - 4);

        // Nom de la note
        ctx.fillStyle = 'white';
        ctx.font = estActive ? 'bold 18px system-ui, sans-serif' : '15px system-ui, sans-serif';
        ctx.fillText(main.gamme[i].nom, x + largeur / 2, yCase + hauteurCase / 2);
    }
}

function dessinerCurseur(main) {
    if (main.curseur) {
        ctx.beginPath();
        ctx.arc(main.curseur.x, main.curseur.y, 14, 0, 2 * Math.PI);
        if (main.pince) {
            ctx.fillStyle = main.couleur;
            ctx.fill();
            ctx.strokeStyle = 'white';
            ctx.lineWidth = 2;
            ctx.stroke();
        } else {
            ctx.strokeStyle = main.couleur;
            ctx.lineWidth = 3;
            ctx.stroke();
        }

        // Afficher le nom de la note à côté du curseur
        if (main.note !== null) {
            ctx.font = 'bold 20px system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = 'white';
            ctx.fillText(main.gamme[main.note].nom, main.curseur.x + 22, main.curseur.y);
        }
    }
}

function majPanneau() {
    const majPastille = (el, main) => {
        if (!main.points) {
            el.textContent = 'absente';
            el.className = 'pastille';
        } else if (main.pince && main.note !== null) {
            el.textContent = 'joue ' + main.gamme[main.note].nom;
            el.className = `pastille ${main.cote}`;
        } else {
            el.textContent = 'se tait';
            el.className = 'pastille';
        }
    };
    majPastille(etatGauche, mains.gauche);
    majPastille(etatDroite, mains.droite);
}