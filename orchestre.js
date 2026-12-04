import { FilesetResolver, HandLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs';

let aspect = 16 / 9;

let detecteur = null;

const video = document.getElementById('video');
const calque = document.getElementById('calque');
const ctx = calque.getContext('2d');
const W = calque.width, H = calque.height;          // 1280 x 720
const etat = document.getElementById('etat');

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
        etat.textContent = 'Prêt !';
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
    const res = detecteur.detectForVideo(video, maintenant);
    ctx.clearRect(0, 0, W, H);
    if (voirPoints.checked) {
        res.landmarks.forEach(element => {
            dessinerMain(element, '#7a2e8e');
        });
    }
    video.requestVideoFrameCallback(boucle);
}

