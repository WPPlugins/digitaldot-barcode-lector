(function () {
'use strict';

// Same first-party decoder used by the theme extension. No frames or photos leave the device.
const {decodeFromImageData} = window.DDBCDecoder;

const video = document.getElementById('dd-scanner-video');
const status = document.getElementById('dd-scanner-status');
const startButton = document.getElementById('dd-scanner-start');
const flipButton = document.getElementById('dd-scanner-flip');
const fileInput = document.getElementById('dd-scanner-file');
const codeText = document.getElementById('dd-scanner-code');
const nonce = new URLSearchParams(window.location.search).get('nonce') || '';

let stream = null;
let detector = null;
let scanning = false;
let requestId = 0;
let lastCode = '';
let consecutive = 0;
let busy = false;
let lastFrame = 0;
let nativePending = false;
let frameCounter = 0;
let videoDevices = [];
let deviceIndex = 0;

function showStatus(text, error = false) {
  status.textContent = text;
  status.classList.toggle('dd-scanner-error', error);
}
function normalizeCode(value) {
  // QR codes can contain WooCommerce product URLs as well as literal EAN/SKU text.
  // The parent window validates the decoded content; no arbitrary QR URL is opened.
  const text = String(value || '').trim();
  return text.length > 0 && text.length <= 512 && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text) ? text : '';
}
function stopCamera() {
  requestId++;
  scanning = false;
  if (stream) {
    for (const track of stream.getTracks()) track.stop();
    stream = null;
  }
  video.pause();
  video.srcObject = null;
}
function deliverCode(text) {
  const code = normalizeCode(text);
  if (!code || !scanning) return;
  stopCamera();
  showStatus('Código leído correctamente. Regresando a WooCommerce…');
  codeText.textContent = code;
  if (window.opener && /^[a-f0-9]{32}$/.test(nonce)) {
    window.opener.postMessage({type: 'dd-barcode-admin-scan', nonce, code}, window.location.origin);
    window.setTimeout(() => window.close(), 350);
  } else {
    showStatus('Código detectado. Copia el número y búscalo en el panel de WooCommerce.');
  }
}
function acceptDetected(result) {
  const code = normalizeCode(result?.rawValue || result?.text);
  if (!code || !scanning) return false;
  if (code === lastCode) consecutive++;
  else {lastCode = code; consecutive = 1; showStatus('Leyendo ' + code + '…');}
  if (consecutive >= 2) deliverCode(code);
  return true;
}
async function startCamera(deviceId = '') {
  stopCamera();
  detector = null;
  lastCode = '';
  consecutive = 0;
  const current = requestId;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    showStatus('La cámara requiere HTTPS y un navegador con soporte de vídeo. Puedes cargar una imagen.', true);
    return;
  }
  try {
    const constraints = deviceId ? {deviceId: {exact: deviceId}} :
      {facingMode: {ideal: 'environment'}, width: {ideal: 1280}, height: {ideal: 720}};
    const acquired = await navigator.mediaDevices.getUserMedia({video: constraints, audio: false});
    if (current !== requestId) {acquired.getTracks().forEach(t => t.stop()); return;}
    stream = acquired;
    video.srcObject = acquired;
    await video.play();
    if (current !== requestId) return;
    if (typeof window.BarcodeDetector === 'function') {
      try {
        const supported = await window.BarcodeDetector.getSupportedFormats();
        const formats = ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'codabar']
          .filter(f => supported.includes(f));
        if (formats.length) detector = new window.BarcodeDetector({formats});
      } catch { detector = null; }
    }
    if (navigator.mediaDevices.enumerateDevices) {
      try {
        videoDevices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
        flipButton.hidden = videoDevices.length < 2;
        const currentId = acquired.getVideoTracks()[0]?.getSettings()?.deviceId;
        deviceIndex = Math.max(0, videoDevices.findIndex(d => d.deviceId === currentId));
      } catch { flipButton.hidden = true; }
    }
    if (current !== requestId) return;
    scanning = true;
    showStatus('Cámara activa. Enfoca el código de barras o QR dentro del recuadro.');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', {willReadFrequently: true});
    if (!context) {showStatus('Este navegador no permite leer imágenes de la cámara.', true); stopCamera(); return;}
    async function onFrame(time) {
      if (current !== requestId || !scanning) return;
      requestAnimationFrame(onFrame);
      if (busy || time - lastFrame < 170 || video.readyState < 2 || !video.videoWidth) return;
      busy = true;
      lastFrame = time;
      try {
        frameCounter++;
        if (detector && !nativePending && (frameCounter % 3 === 1)) {
          nativePending = true;
          const currentDetector = detector;
          Promise.resolve().then(() => currentDetector.detect(video)).then(values => {
            if (current === requestId && scanning) {
              const first = values?.find(v => normalizeCode(v.rawValue));
              if (first) acceptDetected(first);
            }
          }).catch(() => {detector = null;}).finally(() => {nativePending = false;});
        }
        const scale = Math.min(1, 1100 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        // QR fallback on browsers without native BarcodeDetector (including Firefox).
        // The decoder runs locally; camera frames never leave the device.
        if (typeof window.jsQR === 'function' && frameCounter % 2 === 0) {
          const qr = window.jsQR(image.data, image.width, image.height, {inversionAttempts:'attemptBoth'});
          if (qr && acceptDetected({rawValue:qr.data})) return;
        }
        acceptDetected(decodeFromImageData(image));
      } catch {
        // A transient frame decoding error should not stop the camera.
      } finally {busy = false;}
    }
    requestAnimationFrame(onFrame);
  } catch (error) {
    if (current !== requestId) return;
    stopCamera();
    const msg = error?.name === 'NotAllowedError' ?
      'Acceso denegado. Autoriza la cámara en los permisos del navegador o carga una imagen.' :
      'No se ha podido abrir la cámara. Prueba con otra cámara o carga una imagen JPG/PNG.';
    showStatus(msg, true);
  }
}

startButton.addEventListener('click', () => { void startCamera(); });
flipButton.addEventListener('click', () => {
  if (!videoDevices.length) return;
  deviceIndex = (deviceIndex + 1) % videoDevices.length;
  void startCamera(videoDevices[deviceIndex].deviceId);
});
document.getElementById('dd-scanner-close').addEventListener('click', () => {
  stopCamera();
  window.close();
  showStatus('Ventana del lector cerrada.');
});
window.addEventListener('pagehide', stopCamera);

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    showStatus('Selecciona un JPG, PNG o WebP de menos de 12 MB.', true);
    return;
  }
  stopCamera();
  showStatus('Analizando la imagen seleccionada…');
  let bitmap;
  let tempUrl;
  try {
    if (typeof createImageBitmap === 'function') bitmap = await createImageBitmap(file);
    else {
      tempUrl = URL.createObjectURL(file);
      bitmap = new Image();
      bitmap.src = tempUrl;
      await bitmap.decode();
    }
    scanning = true;
    if (typeof window.BarcodeDetector === 'function') {
      try {
        const formats = (await window.BarcodeDetector.getSupportedFormats())
          .filter(f => ['qr_code','ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','codabar'].includes(f));
        if (formats.length) {
          const found = await (new window.BarcodeDetector({formats})).detect(bitmap);
          const first = found?.find(v => normalizeCode(v.rawValue));
          if (first) {deliverCode(first.rawValue); return;}
        }
      } catch { /* Use the local decoder below. */ }
    }
    const canvas = document.createElement('canvas');
    const maxDimension = 1800;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', {willReadFrequently: true});
    if (!context) throw new Error('canvas');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = context.getImageData(0, 0, canvas.width, canvas.height);
    const qr = typeof window.jsQR === 'function' ? window.jsQR(data.data, data.width, data.height, {inversionAttempts:'attemptBoth'}) : null;
    if (qr && normalizeCode(qr.data)) deliverCode(qr.data);
    else {
      const found = decodeFromImageData(data);
      if (found && normalizeCode(found.text)) deliverCode(found.text);
      else {scanning = false; showStatus('No se pudo reconocer ningún código de barras o QR. Prueba con más resolución y contraste.', true);}
    }
  } catch {
    scanning = false;
    showStatus('No se ha podido procesar la imagen. Prueba con otro JPG/PNG.', true);
  } finally {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    if (tempUrl) URL.revokeObjectURL(tempUrl);
    fileInput.value = '';
  }
});

void startCamera();

})();
