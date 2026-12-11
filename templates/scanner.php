<?php if (!defined('ABSPATH')) exit; ?>
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Lector de códigos de barras y QR · digitalDot</title>
  <?php wp_print_styles(['ddbc-admin-scanner']); ?>
</head>
<body class="dd-scanner-page">
  <main class="dd-scanner-page__container">
    <header><span class="dd-scanner-page__eyebrow">digitalDot · WordPress / WooCommerce</span><h1>Escanear códigos de barras y QR</h1><p>Enfoca un EAN, UPC, Code 128 o QR. El contenido puede ser un SKU, un ID o un enlace de producto de WooCommerce. Las imágenes permanecen en tu dispositivo.</p></header>
    <div class="dd-scanner-preview">
      <video id="dd-scanner-video" playsinline autoplay muted aria-label="Vista previa de la cámara"></video>
      <div class="dd-scanner-preview__frame" aria-hidden="true"></div>
    </div>
    <div id="dd-scanner-status" class="dd-scanner-page__status" aria-live="polite">Iniciando la cámara…</div>
    <div class="dd-scanner-actions">
      <button type="button" id="dd-scanner-start">Activar cámara</button>
      <button type="button" id="dd-scanner-flip" hidden>Cambiar cámara</button>
      <label class="dd-scanner-file" for="dd-scanner-file">Leer JPG/PNG/QR
        <input type="file" id="dd-scanner-file" accept="image/png,image/jpeg,image/webp" hidden>
      </label>
      <button type="button" id="dd-scanner-close" class="dd-scanner-secondary">Cerrar</button>
    </div>
    <p id="dd-scanner-code" class="dd-scanner-page__code" aria-live="polite"></p>
    <p class="dd-scanner-page__help">Si el navegador no concede acceso a la cámara, puedes cargar un JPG/PNG o escribirlo manualmente. La lectura QR utiliza BarcodeDetector o el decodificador local jsQR como respaldo.</p>
  </main>
  <?php wp_print_scripts(['ddbc-admin-scanner']); ?>
</body>
</html>
