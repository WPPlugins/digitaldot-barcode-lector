<?php if (!defined('ABSPATH')) exit; ?>
<main class="container dd-search-layout">
<header class="top"><div><span class="eyebrow">digitalDot · WordPress / WooCommerce</span>
<h1>Buscador de productos</h1><p>Localiza productos mediante código de barras, SKU, ID o QR sin salir de Barcode Lector.</p></div>
<div class="shop-pill" id="dd-search-shop">Conectando con WooCommerce…</div></header>
<nav class="dd-search-tabs" aria-label="Secciones de Barcode Lector"><a class="dd-search-tabs__active" aria-current="page" target="_top" href="<?php echo esc_url(admin_url('admin.php?page=ddbc-search')); ?>">Buscador</a><a <?php if (!$can_configure) { echo 'hidden'; } ?> target="_top" href="<?php echo esc_url(admin_url('admin.php?page=ddbc-settings')); ?>">Configuración</a></nav>
<div id="dd-search-session" role="status" aria-live="polite" class="dd-search-session">Verificando sesión de WordPress…</div>
<section class="panel dd-search-form-panel">
  <div class="dd-search-section-heading"><div><h2>Buscar un producto</h2><p>Introduce el código o escanéalo con la cámara. También puedes leer un QR desde una imagen.</p></div><span class="dd-search-source-label">Búsqueda exacta</span></div>
  <form id="dd-search-form" autocomplete="off" novalidate>
   <div class="dd-search-fields"><div class="dd-search-mode"><label for="dd-search-mode">Buscar por</label><select id="dd-search-mode" name="field"><option value="auto">Automático</option><option value="barcode">Código de barras</option><option value="sku">SKU / referencia</option><option value="id">ID de producto</option></select></div>
   <div class="dd-search-value"><label for="dd-search-code">Código, SKU, ID o enlace QR de WooCommerce</label><input type="text" id="dd-search-code" name="code" maxlength="512" placeholder="5901234123457 · REF-001 · 1234567890123" required spellcheck="false" autocapitalize="off"></div></div>
   <div class="dd-search-actions"><button type="submit" id="dd-search-submit" disabled>Buscar productos</button><button type="button" id="dd-search-camera" class="dd-search-camera" disabled>▣ Abrir cámara / leer QR</button><button type="button" id="dd-search-clear" class="dd-search-clear">Limpiar</button></div>
  </form>
  <p class="hint dd-search-hint">Encuentra también productos en borrador, en la papelera, privados, agotados o no publicados. La búsqueda por ID acepta números y enlaces a fichas de WooCommerce.</p>
  <div id="dd-search-qr" class="dd-search-qr" hidden><strong>Contenido del QR</strong><div id="dd-search-qr-content"></div><p class="hint">Si el QR no contiene un código, SKU, ID o enlace de producto reconocido, se mostrará aquí sin abrirlo.</p></div>
</section>
<div class="dd-search-results-heading"><h2 id="dd-search-results-title">Resultados</h2><span id="dd-search-count"></span></div>
<div id="dd-search-results" class="dd-search-results" role="status" aria-live="polite"><div class="dd-search-empty"><span class="dd-search-empty__icon" aria-hidden="true">▥</span><strong>Tus productos aparecerán aquí</strong><p>Busca o escanea un código para ver las coincidencias y abrir su editor en WooCommerce.</p></div></div>
<div class="dd-search-bottom"><span>La cámara y las imágenes se procesan en tu dispositivo.</span><a <?php if (!$can_configure) { echo 'hidden'; } ?> target="_top" href="<?php echo esc_url(admin_url('admin.php?page=ddbc-settings')); ?>">Configurar lector del frontend</a></div>
</main>
