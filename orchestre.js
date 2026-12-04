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