(function () {
'use strict';

// WordPress admin AJAX uses a logged-in session, nonce and product capabilities.
const ddConfig = window.DDBC;
const ddSearchForm = document.getElementById('dd-search-form');
const ddSearchCode = document.getElementById('dd-search-code');
const ddSearchMode = document.getElementById('dd-search-mode');
const ddSearchResults = document.getElementById('dd-search-results');
const ddSearchTitle = document.getElementById('dd-search-results-title');
const ddSearchCount = document.getElementById('dd-search-count');
const ddSearchSubmit = document.getElementById('dd-search-submit');
const ddSearchCamera = document.getElementById('dd-search-camera');
const ddSearchSession = document.getElementById('dd-search-session');
const ddQrBox = document.getElementById('dd-search-qr');
const ddQrContent = document.getElementById('dd-search-qr-content');
let ddSearchReady = false;
let ddSearchBusy = false;
let ddScannerPopup = null;
let ddScannerNonce = null;

function ddMake(tag, className = '', text = null) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== null) el.textContent = String(text);
  return el;
}
function ddSearchMessage(message, kind = '') {
  ddSearchResults.replaceChildren(ddMake('div', 'dd-search-notice ' + kind, message));
  ddSearchCount.textContent = '';
}
function ddSafeProductLink(value) {
  try {const u=new URL(value), base=new URL('post.php',ddConfig.admin); return u.origin===base.origin && u.pathname===base.pathname && !u.username && !u.password && /^[1-9]\d*$/.test(u.searchParams.get('post')||'') && u.searchParams.get('action')==='edit';} catch {return false;}
}
function ddPrice(value, currency) {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return '—';
  if (/^[A-Z]{3}$/.test(String(currency || ''))) {
    try { return new Intl.NumberFormat('es-ES', {style:'currency', currency}).format(Number(value)); }
    catch { /* Unknown currency from store, show numeric value instead. */ }
  }
  return Number(value).toLocaleString('es-ES', {minimumFractionDigits:2, maximumFractionDigits:2});
}
function ddStatusLabel(status) {
  if (status === 'ACTIVE') return 'Activo';
  if (status === 'DRAFT') return 'Borrador';
  if (status === 'ARCHIVED') return 'Papelera';
  if (status === 'PRIVATE') return 'Privado';
  if (status === 'PENDING') return 'Pendiente';
  if (status === 'FUTURE') return 'Programado';
  return status || 'Sin estado';
}
function ddDetail(label, value) {
  const item = ddMake('div', 'dd-search-detail');
  item.append(ddMake('dt', '', label), ddMake('dd', '', value === null || value === undefined || value === '' ? '—' : String(value)));
  return item;
}
function ddProductCard(product) {
  if (!ddSafeProductLink(product.url)) return null;
  const card = ddMake('article', 'dd-search-card');
  const main = ddMake('div', 'dd-search-card__main');
  const thumb = ddMake('div', 'dd-search-card__thumb');
  if (typeof product.image === 'string' && /^https?:\/\//i.test(product.image)) {
    const img = ddMake('img');
    img.src = product.image;
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    thumb.append(img);
  } else thumb.append(ddMake('span', '', '▣'));
  const text = ddMake('div', 'dd-search-card__header');
  const top = ddMake('div', 'dd-search-card__top');
  top.append(ddMake('span', 'dd-search-card__id', 'ID ' + product.product_id));
  top.append(ddMake('span', 'dd-search-card__status dd-search-card__status--' + (['ACTIVE', 'DRAFT', 'ARCHIVED'].includes(product.status) ? product.status.toLowerCase() : 'other'), ddStatusLabel(product.status)));
  text.append(top, ddMake('h3', '', product.title || 'Producto sin título'));
  if (product.vendor || product.product_type) {
    text.append(ddMake('p', 'dd-search-card__subtitle', [product.vendor, product.product_type].filter(Boolean).join(' · ')));
  }
  main.append(thumb, text);
  card.append(main);

  const rows = ddMake('dl', 'dd-search-card__details');
  rows.append(
    ddDetail('Precio', ddPrice(product.price, product.currency)),
    ddDetail('Stock total', product.total_inventory),
    ddDetail('SKU', product.sku),
    ddDetail('Código de barras', product.barcode),
    ddDetail('Variante', product.variant_title && product.variant_title !== 'Default Title' ? product.variant_title : 'Predeterminada'),
    ddDetail('Coincidencia', product.matched_by === 'id' ? 'ID de producto' : product.matched_by === 'sku' ? 'SKU' : 'Código de barras'),
  );
  card.append(rows);

  const matches = Array.isArray(product.matches) ? product.matches : [];
  if (matches.length > 1) {
    const group = ddMake('details', 'dd-search-card__variants');
    group.append(ddMake('summary', '', matches.length + ' variantes coincidentes / asociadas'));
    const list = ddMake('ul');
    for (const v of matches) {
      const label = [v.variant_title && v.variant_title !== 'Default Title' ? v.variant_title : '',
        v.sku ? 'SKU ' + v.sku : '', v.barcode ? 'EAN ' + v.barcode : '',
        v.price ? ddPrice(v.price, product.currency) : '',
        v.inventory_quantity === null ? '' : 'Stock ' + v.inventory_quantity].filter(Boolean).join(' · ');
      list.append(ddMake('li', '', label || 'Variante ' + v.variant_id));
    }
    group.append(list);
    card.append(group);
  }
  const foot = ddMake('div', 'dd-search-card__footer');
  const editor = ddMake('a', 'dd-search-card__edit', 'Editar producto en WooCommerce ↗');
  editor.href = product.url;
  editor.target = '_top';
  editor.rel = 'noopener';
  foot.append(editor);
  card.append(foot);
  return card;
}

async function ddSearchFetch(code, field) {
  const url = new URL(ddConfig.ajax);
  url.searchParams.set('action','ddbc_admin_search');
  url.searchParams.set('nonce',ddConfig.nonce);
  url.searchParams.set('code',code); url.searchParams.set('field',field);
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.message||'No se ha podido completar la búsqueda.');
  return data;
}
function ddToggleSearch(busy) {
  ddSearchBusy = busy;
  ddSearchSubmit.disabled = busy || !ddSearchReady;
  ddSearchCamera.disabled = busy || !ddSearchReady;
}
function ddHideQr() {
  ddQrBox.hidden = true;
  ddQrContent.textContent = '';
}
function ddRecognisedId(value) {
  if (/^[1-9]\d{0,18}$/.test(value)) return true;
  try {const u=new URL(value), admin=new URL(ddConfig.admin), home=new URL(ddConfig.home);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password&&(u.origin===admin.origin||u.origin===home.origin);} catch {return false;}
}
function ddIsUrl(value){return /^[a-z][a-z\d+.-]*:\/\//i.test(value)||value.startsWith('//')||/^(?:javascript|data|mailto|file|ftp):/i.test(value);}
function ddTaggedCode(value){const match=value.match(/^(?:EAN|UPC|SKU|BARCODE)\s*[:=]\s*(.{3,64})$/i);return match?match[1].trim():value;}
async function ddFind(value, mode = ddSearchMode.value, fromQr = false) {
  if (!ddSearchReady || ddSearchBusy) return;
  let code = String(value ?? '').trim();
  if (fromQr) {
    ddQrBox.hidden = false;
    ddQrContent.textContent = code.length > 400 ? code.slice(0, 400) + '…' : code;
  } else ddHideQr();
  if (fromQr) code=ddTaggedCode(code);
  if (code.length < 1 || code.length > 512) {
    ddSearchMessage('Introduce un código, una referencia, un ID o un enlace de WooCommerce válido.', 'dd-search-notice--error');
    return;
  }
  if (ddIsUrl(code) && !ddRecognisedId(code)) {
    ddSearchMessage('El QR contiene texto o un enlace ajeno a una ficha de WooCommerce. Se muestra arriba, pero no se abrirá automáticamente.', 'dd-search-notice--warn');
    return;
  }
  // Same-origin product URLs identify products; the server verifies the actual product.
  if (ddRecognisedId(code) && ddIsUrl(code)) mode = 'id';
  ddSearchCode.value = code;
  ddSearchMode.value = mode;
  ddToggleSearch(true);
  ddSearchTitle.textContent = 'Resultados';
  ddSearchMessage('Buscando coincidencias exactas en WooCommerce…');
  try {
    const data = await ddSearchFetch(code,mode);
    const rows = Array.isArray(data.results) ? data.results : [];
    ddSearchResults.replaceChildren();
    ddSearchCount.textContent = rows.length + (rows.length === 1 ? ' producto' : ' productos');
    if (rows.length === 0) {
      ddSearchResults.append(ddMake('div', 'dd-search-empty', 'No se han encontrado productos para esta búsqueda. Comprueba el barcode, SKU o ID en WooCommerce.'));
      return;
    }
    for (const product of rows) {
      const card = ddProductCard(product);
      if (card) ddSearchResults.append(card);
    }
    if (data.truncated) {
      ddSearchResults.append(ddMake('p', 'dd-search-more', 'Hay más coincidencias que las mostradas. Refina la búsqueda para obtener un resultado más preciso.'));
    }
  } catch(error) {
    ddSearchMessage(error.message || 'No se han podido obtener los productos.', 'dd-search-notice--error');
  } finally {ddToggleSearch(false);}
}

function ddCreateNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map(v => v.toString(16).padStart(2, '0')).join('');
}
function ddOpenCamera() {
  ddScannerNonce = ddCreateNonce();
  ddScannerPopup = window.open(ddConfig.scanner + '&nonce=' + encodeURIComponent(ddScannerNonce),
    'ddbcBarcodeCamera', 'width=760,height=800,resizable=yes,scrollbars=yes');
  if (!ddScannerPopup) {
    ddScannerNonce = null;
    ddSearchMessage('Tu navegador ha bloqueado el lector. Permite las ventanas emergentes para esta aplicación.', 'dd-search-notice--error');
    return;
  }
  ddScannerPopup.focus();
}
function ddProcessScan(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return;
  if (ddIsUrl(value) && !ddRecognisedId(value)) {
    ddQrBox.hidden = false;
    ddQrContent.textContent = value.slice(0, 400);
    ddSearchMessage('QR leído. Su contenido no es una referencia ni un enlace de producto WooCommerce reconocido; no se abrirá ningún enlace externo.', 'dd-search-notice--warn');
    return;
  }
  void ddFind(value, ddRecognisedId(value) && ddIsUrl(value) ? 'id' : 'auto', true);
}

ddSearchForm.addEventListener('submit', event => {
  event.preventDefault();
  void ddFind(ddSearchCode.value, ddSearchMode.value);
});
document.getElementById('dd-search-clear').addEventListener('click', () => {
  ddSearchForm.reset();
  ddHideQr();
  ddSearchCount.textContent = '';
  ddSearchResults.replaceChildren(ddMake('div','dd-search-empty','Introduce un valor y pulsa Buscar productos.'));
  ddSearchCode.focus();
});
ddSearchCamera.addEventListener('click', () => {
  if (!ddSearchReady || ddSearchBusy) return;
  ddOpenCamera();
});
window.addEventListener('message', event => {
  if (event.origin !== window.location.origin || !ddScannerPopup || event.source !== ddScannerPopup) return;
  const payload = event.data;
  if (!payload || payload.type !== 'dd-barcode-admin-scan' || payload.nonce !== ddScannerNonce) return;
  if (typeof payload.code !== 'string' || payload.code.length > 512) return;
  ddScannerNonce = null;
  ddScannerPopup = null;
  ddProcessScan(payload.code);
});

function ddSearchInitialize() {
  document.getElementById('dd-search-shop').textContent=ddConfig.shop;
  ddSearchReady=true;ddToggleSearch(false);ddSearchSession.textContent='';ddSearchSession.hidden=true;
  if (new URLSearchParams(location.search).get('scan')==='1') ddSearchCode.focus();
}
ddSearchInitialize();

})();
