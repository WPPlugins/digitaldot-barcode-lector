/* digitalDot Barcode Scanner · camera, 1D reader and optional QR decoder, local assets, camera activated on demand. */
(function () {
  'use strict';
  if (window.ddBarcodeScanner?.version) return;
  const decoder = (function(){
// digitalDot local 1D decoder, authored for this project. No CDN, WASM or third-party runtime.
// Supports EAN-13, EAN-8, UPC-A, Code 128 and Interleaved 2 of 5 (ITF).
// It is a best-effort fallback; the native BarcodeDetector is preferred where available.

const EAN_L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const EAN_G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
const EAN_R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100'];
const EAN_PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];

const CODE128 = [
'212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212',
'112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131',
'311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321',
'112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121',
'313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
'314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114',
'122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212',
'124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113',
'114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
const ITF = ['nnwwn','wnnnw','nwnnw','wwnnn','nnwnw','wnwnn','nwwnn','nnnww','wnnwn','nwnwn'];

function checksumEAN(code) {
  let check = 0;
  for (let i = code.length - 2, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) check += (+code[i]) * w;
  return (10 - check % 10) % 10 === +code.at(-1);
}
function digit(arr, pattern) { return arr.indexOf(pattern); }
function ean13(bits) {
  if (bits.length !== 95 || bits.slice(0,3) !== '101' || bits.slice(45,50) !== '01010' || bits.slice(92) !== '101') return null;
  let left = '', parity = '', right = '';
  for (let i=0; i<6; i++) {
    const b = bits.slice(3+i*7, 10+i*7);
    let n = digit(EAN_L,b), p = 'L';
    if (n < 0) { n = digit(EAN_G,b); p = 'G'; }
    if (n < 0) return null;
    left += n; parity += p;
  }
  for (let i=0; i<6; i++) {
    const n = digit(EAN_R, bits.slice(50+i*7,57+i*7));
    if (n < 0) return null;
    right += n;
  }
  const first = EAN_PARITY.indexOf(parity);
  if (first < 0) return null;
  const code = first + left + right;
  if (!checksumEAN(code)) return null;
  return {text: code.startsWith('0') ? code.slice(1) : code, format: code.startsWith('0') ? 'upc_a' : 'ean_13'};
}
function ean8(bits) {
  if (bits.length !== 67 || bits.slice(0,3) !== '101' || bits.slice(31,36) !== '01010' || bits.slice(64) !== '101') return null;
  let code='';
  for (let i=0; i<4; i++) {
    const n = digit(EAN_L, bits.slice(3+i*7,10+i*7));
    if (n < 0) return null;
    code += n;
  }
  for (let i=0; i<4; i++) {
    const n = digit(EAN_R, bits.slice(36+i*7,43+i*7));
    if (n < 0) return null;
    code += n;
  }
  return checksumEAN(code) ? {text:code, format:'ean_8'} : null;
}
function decodeEANBits(bits) { return bits.length === 95 ? ean13(bits) : ean8(bits); }

// For arrays of normalized monochrome runs, each {black, length, start}.
function code128Match(runs, offset, maxError = 1.75) {
  if (offset + 6 > runs.length || !runs[offset].black) return null;
  const observed = runs.slice(offset, offset + 6).map(r => r.length);
  const sum = observed.reduce((a,b) => a+b, 0);
  if (sum < 11) return null;
  const unit = sum / 11;
  let best = null, bestError = maxError;
  for (let n = 0; n <= 105; n++) {
    const pattern = CODE128[n];
    let error = 0;
    for (let i=0; i<6; i++) {
      const delta = Math.abs(observed[i]/unit - Number(pattern[i]));
      if (delta > 0.95) { error = 100; break; }
      error += delta;
    }
    if (error < bestError) { bestError = error; best = n; }
  }
  return best === null ? null : {value:best,error:bestError};
}
function isStop(runs, offset) {
  if (offset + 7 > runs.length) return false;
  const observed = runs.slice(offset, offset + 7).map(r=>r.length);
  const unit = observed.reduce((a,b)=>a+b, 0)/13;
  let err=0;
  for (let i=0; i<7; i++) err += Math.abs(observed[i]/unit - Number(CODE128[106][i]));
  return err < 2.0;
}
function decodeCode128Chars(start, values) {
  let set = start === 103 ? 'A' : start === 104 ? 'B' : 'C';
  let value = '';
  let shift = false;
  for (const n of values) {
    if (n === 102) { /* GS1 FNC1 is not part of the printed GTIN; omit separator. */ continue; }
    if (n === 99) { set='C'; continue; }
    if (n === 100) { set='B'; continue; }
    if (n === 101) { set='A'; continue; }
    if (n === 98) { shift = true; continue; }
    if (n >= 96) continue;
    const active = shift && set !== 'C' ? (set === 'A' ? 'B' : 'A') : set;
    shift = false;
    if (active === 'C') { if (n >= 100) return null; value += String(n).padStart(2,'0'); }
    else if (active === 'B') value += String.fromCharCode(n + 32);
    else value += String.fromCharCode(n < 64 ? n + 32 : n - 64);
  }
  return /^[\x20-\x7E]{3,64}$/.test(value) ? value : null;
}
function decodeCode128Runs(runs) {
  for (let at=0; at < runs.length - 24; at++) {
    if (!runs[at].black) continue;
    const first = code128Match(runs,at,1.0);
    if (!first || first.value < 103 || first.value > 105) continue;
    const values = [];
    let pos = at + 6;
    for (let count=0; count<45 && pos < runs.length - 6; count++, pos += 6) {
      if (isStop(runs,pos)) {
        if (values.length < 2) break;
        const given = values.at(-1), symbols = values.slice(0,-1);
        const expected = symbols.reduce((sum,n,i)=>sum+n*(i+1), first.value)%103;
        if (expected !== given) break;
        const text = decodeCode128Chars(first.value, symbols);
        if (text) return {text, format:'code_128'};
        break;
      }
      const match = code128Match(runs, pos);
      if (!match) break;
      values.push(match.value);
    }
  }
  return null;
}

function decodeITFRuns(runs) {
  for (let at=0; at<runs.length-33; at++) {
    if (!runs[at].black) continue;
    // ITF start: narrow bar, space, bar, space.
    const narrow = (runs[at].length + runs[at+1].length + runs[at+2].length + runs[at+3].length)/4;
    if (narrow < 1.2 || [0,1,2,3].some(i=>Math.abs(runs[at+i].length/narrow-1) > 0.55)) continue;
    let pos=at+4, text='';
    while(pos+3<=runs.length && text.length<50) {
      // Stop: wide bar, narrow space, narrow bar; 3 remaining runs.
      if (text.length>=6 && pos+3<=runs.length) {
        const stop = runs.slice(pos,pos+3).map(r=>r.length/narrow);
        if (stop[0] > 1.6 && stop[0]<4.1 && stop[1]>0.55 && stop[1]<1.65 && stop[2]>0.55 && stop[2]<1.65) {
          if (text.length>=6 && text.length%2===0 && (text.length!==14 || checksumEAN(text))) return {text,format:'itf'};
          break;
        }
      }
      if (pos+10>runs.length) break;
      const group = runs.slice(pos,pos+10);
      const wide = group.map(r=>r.length/narrow);
      if (wide.some(v=>v < 0.45 || v>4.2)) break;
      const bars = [0,2,4,6,8].map(i=>wide[i]>1.65?'w':'n').join('');
      const spaces = [1,3,5,7,9].map(i=>wide[i]>1.65?'w':'n').join('');
      const a = ITF.indexOf(bars), b = ITF.indexOf(spaces);
      if (a<0 || b<0) break;
      text += a.toString() + b.toString();
      pos += 10;
    }
    // Some cameras crop stop bar; still enforce a known ITF length and GTIN-14 checksum.
  }
  return null;
}
function scanline(data, width, height, position, fraction = 0.5, vertical = false) {
  const length = vertical ? height : width;
  const across = vertical ? width : height;
  const intensities = new Uint8Array(length);
  const scanPos = Math.max(0,Math.min(across-1,Math.round(position)));
  // Average three parallel lines to reduce sensor noise without merging bars.
  for (let x=0; x<length; x++) {
    let light=0;
    for (const delta of [-1,0,1]) {
      const adjacent=Math.max(0,Math.min(across-1,scanPos+delta));
      const offset=vertical ? (x*width+adjacent)*4 : (adjacent*width+x)*4;
      light += data[offset]*0.299 + data[offset+1]*0.587 + data[offset+2]*0.114;
    }
    intensities[x]=light/3;
  }
  const sorted = Array.from(intensities).sort((a,b)=>a-b);
  // A barcode often occupies only 15-25% of the camera frame. Using the
  // 12th percentile misses narrow symbols because fewer than 12% of the
  // pixels on the scanline are black.
  const dark = sorted[Math.floor(sorted.length*0.03)], light = sorted[Math.floor(sorted.length*0.97)];
  if (light - dark < 44) return null;
  const threshold = dark + (light-dark)*fraction;
  const runs = [];
  let black = intensities[0] < threshold, runLength = 1, start=0;
  for (let x=1;x<length;x++) {
    const isBlack = intensities[x] < threshold;
    if (isBlack===black) runLength++;
    else { runs.push({black,length:runLength,start}); black=isBlack; runLength=1; start=x; }
  }
  runs.push({black,length:runLength,start});
  return runs;
}
// An EAN/UPC symbol is a sequence of known black/white run groups.
// Fit EACH digit to its seven modules instead of sampling all 95 modules using
// the first guard bar as a global scale. This withstands perspective distortion,
// camera resampling and photographs of barcodes displayed on screens.
function eanRunPattern(bits) {
  const widths = [];
  let color = bits[0], count = 0;
  for (const bit of bits) {
    if (bit !== color) { widths.push(count); count = 0; color = bit; }
    count++;
  }
  widths.push(count);
  return widths;
}
const EAN_RUN_L = EAN_L.map(eanRunPattern);
const EAN_RUN_G = EAN_G.map(eanRunPattern);
const EAN_RUN_R = EAN_R.map(eanRunPattern);

function matchEANRunDigit(runs, position, reference) {
  if (position + 4 > runs.length) return null;
  const widths = [runs[position].length, runs[position+1].length, runs[position+2].length, runs[position+3].length];
  const total = widths[0] + widths[1] + widths[2] + widths[3];
  if (total < 8) return null;
  let bestDigit = -1, bestError = Infinity;
  for (let n=0; n<10; n++) {
    const target = reference[n];
    let error = 0;
    for (let i=0; i<4; i++) error += Math.abs((widths[i]*7)/total - target[i]);
    if (error < bestError) { bestError = error; bestDigit = n; }
  }
  // At this point it is just a candidate. Guard patterns, parity and GTIN
  // checksum must ALSO validate before a barcode is accepted.
  return bestError <= 1.65 ? {digit:bestDigit, error:bestError} : null;
}

function eanGuardValid(runs, start, length) {
  if (start + length > runs.length) return false;
  const widths = runs.slice(start,start+length).map(run=>run.length);
  const min = Math.min(...widths), max = Math.max(...widths);
  return min >= 1 && max / min <= 2.1;
}

function decodeEANBySymbolRuns(runs) {
  // EAN13 has 59 alternating runs; EAN8 has 43.
  // Guards: 3 runs, 5 runs, 3 runs. Every digit has 4 runs.
  for (let start=0; start<runs.length-42; start++) {
    if (!runs[start].black || !eanGuardValid(runs,start,3)) continue;
    for (const digitsPerSide of [6,4]) {
      const totalRuns = digitsPerSide === 6 ? 59 : 43;
      if (start + totalRuns > runs.length) continue;
      const middle = start + 3 + 4*digitsPerSide;
      const right = middle + 5;
      const end = right + 4*digitsPerSide;
      if (!eanGuardValid(runs,middle,5) || !eanGuardValid(runs,end,3)) continue;
      // The five-module middle guard starts with white and ends with white.
      // The last guard must start with black.
      if (runs[middle].black || !runs[right].black || !runs[end].black) continue;
      // Reject isolated fragments with no quiet zone unless the symbol touches
      // the image boundary. Some webcams crop a portion of the quiet zone.
      if (start > 0 && runs[start-1].length < runs[start].length*1.5) continue;
      if (end+3 < runs.length && runs[end+3].length < runs[end].length*1.5) continue;

      const left = [], rightDigits = [];
      let parity = '', totalError = 0;
      let failed = false;
      for (let n=0; n<digitsPerSide; n++) {
        const at = start+3+n*4;
        const a=matchEANRunDigit(runs,at,EAN_RUN_L);
        const b=digitsPerSide===6 ? matchEANRunDigit(runs,at,EAN_RUN_G) : null;
        if (!a && !b) { failed=true; break; }
        const selected= !a ? b : !b || a.error <= b.error ? a : b;
        if (digitsPerSide===6) parity+=selected===a ? 'L' : 'G';
        left.push(selected.digit);
        totalError+=selected.error;
      }
      if (failed) continue;
      for (let n=0; n<digitsPerSide; n++) {
        const match=matchEANRunDigit(runs,right+n*4,EAN_RUN_R);
        if (!match) { failed=true; break; }
        rightDigits.push(match.digit);
        totalError+=match.error;
      }
      if (failed || totalError > digitsPerSide*2*1.15) continue;
      const first = digitsPerSide === 6 ? EAN_PARITY.indexOf(parity) : -1;
      if (digitsPerSide === 6 && first < 0) continue;
      const code=(digitsPerSide === 6 ? String(first) : '') + left.join('') + rightDigits.join('');
      if (!checksumEAN(code)) continue;
      return digitsPerSide === 6
        ? {text:code.startsWith('0') ? code.slice(1) : code, format:code.startsWith('0') ? 'upc_a' : 'ean_13'}
        : {text:code,format:'ean_8'};
    }
  }
  return null;
}

function reverseScanlineRuns(runs) {
  let x=0;
  return runs.slice().reverse().map(run => {
    const value={black:run.black,length:run.length,start:x};
    x+=run.length;
    return value;
  });
}

function decodeEANRuns(runs, width, flipped = false) {
  for (let i=0; i<runs.length-25;i++) {
    if (!runs[i].black || !runs[i+1] || runs[i+1].black || !runs[i+2] || !runs[i+2].black) continue;
    const pieces = [runs[i].length, runs[i+1].length, runs[i+2].length];
    const nominal = (pieces[0]+pieces[1]+pieces[2])/3;
    if (nominal < 1.1 || Math.max(...pieces)/Math.min(...pieces) > 1.8) continue;
    const origin = runs[i].start;
    for (const modules of [95,67]) {
      for (const ratio of [1,0.96,1.04,0.92,1.08,0.88,1.12]) {
        const scale = nominal*ratio;
        if (origin+modules*scale>width) continue;
        let bits='';
        let k=i;
        for (let m=0;m<modules;m++) {
          const sample = origin+(m+0.5)*scale;
          // Sampling the original observed monochrome run list using a forward scan.
          const x = sample;
          while(k<runs.length && runs[k].start+runs[k].length<=x) k++;
          bits += k<runs.length && runs[k].black ? '1' : '0';
        }
        const found = decodeEANBits(bits);
        if (found) return found;
      }
    }
  }
  return null;
}
function decodeFromImageData(image) {
  const {data,width,height} = image || {};
  if (!data || !width || !height || data.length < width*height*4) return null;
  for (const yRatio of [0.5,0.46,0.54,0.42,0.58,0.35,0.65]) {
    for (const threshold of [0.5,0.42,0.58]) {
      const runs=scanline(data,width,height,height*yRatio,threshold);
      if (!runs) continue;
      const result = decodeEANBySymbolRuns(runs) || decodeEANRuns(runs,width)
        || decodeEANBySymbolRuns(reverseScanlineRuns(runs))
        || decodeCode128Runs(runs) || decodeITFRuns(runs);
      if (result) return result;
    }
  }
  // Sideways labels are common when customers present packages to a phone.
  for (const xRatio of [0.5,0.4,0.6,0.3,0.7]) {
    for (const threshold of [0.5,0.42]) {
      const runs=scanline(data,width,height,width*xRatio,threshold,true);
      if (!runs) continue;
      const result=decodeEANBySymbolRuns(runs) || decodeEANRuns(runs,height)
        || decodeEANBySymbolRuns(reverseScanlineRuns(runs))
        || decodeCode128Runs(runs) || decodeITFRuns(runs);
      if (result) return result;
    }
  }
  return null;
}

return {decodeEANBits,decodeCode128Runs,decodeITFRuns,decodeFromImageData};
})();
  const qrPayload = (function(){/* digitalDot Barcode Scanner — treat QR values as untrusted input.
 * A QR may carry a plain barcode/SKU, an EAN/UPC prefixed value, or a product URL
 * on the CURRENT storefront origin. Never navigate to third-party QR URLs.
 */
function interpretScanPayload(value, format, storefrontOrigin) {
  const raw = String(value ?? '').trim();
  const isQR = format === 'qr_code' || format === 'qr';
  if (!raw || raw.length > (isQR ? 2048 : 64)) return {type: 'unsupported'};
  if (isQR) {
    const tagged = raw.match(/^(?:EAN|UPC|SKU|BARCODE)\s*[:=]\s*(.{3,64})$/i);
    if (tagged && !/[\u0000-\u001f\u007f<>]/.test(tagged[1])) {
      return {type: 'code', code: tagged[1].trim()};
    }
    // WordPress product permalink structures vary. Accept only same-origin HTTPS/HTTP
    // candidates, then let the server resolve and verify the actual published product.
    if (/^[a-z][a-z\d+.-]*:/i.test(raw) || raw.startsWith('//')) {
      let url;
      try { url = new URL(raw); } catch { return {type: 'unsupported'}; }
      if (!/^https?:$/.test(url.protocol) || !storefrontOrigin || url.origin !== storefrontOrigin || url.username || url.password) return {type:'unsupported'};
      if (/(?:^|\/)(?:wp-admin|wp-login\.php|wp-json)(?:\/|$)/i.test(url.pathname)) return {type:'unsupported'};
      url.hash='';
      return {type:'product', href:url.href};
    }
  }
  if (/^[a-z][a-z\d+.-]*:/i.test(raw) || raw.startsWith('//')) return {type: 'unsupported'};
  const code = raw;
  if (code.length < 3 || code.length > 64 || /[\u0000-\u001f\u007f<>]/.test(code)) {
    return {type: 'unsupported'};
  }
  return {type: 'code', code};
}
 return {interpretScanPayload};})();
  const SEL = '[data-dd-bc]';
  const copy = {
    es: {
      title: 'Escanear código de barras o QR', camera: 'Enfoca un código de barras o QR del producto',
      cameraStart: 'Activando cámara…', cameraFail: 'No se pudo activar la cámara. Puedes escribir el código manualmente.',
      cameraSecure: 'Para utilizar la cámara necesitas HTTPS y permiso del navegador.',
      reading: 'Leyendo código:', scanHint: 'Todavía no se detecta el código. Enfoca el QR completo o las barras con márgenes blancos, acércalo y evita reflejos.',
      manual: 'Introducir código manualmente', manualHint: 'EAN, UPC, SKU o contenido de QR',
      qrUnsupported: 'El QR no contiene un EAN/SKU ni un enlace de producto de esta tienda.',
      qrUnavailable: 'No se pudo cargar el lector QR de respaldo. El lector de barras sigue disponible.',
      search: 'Buscar producto', close: 'Cerrar', scan: 'Escanear',
      searching: 'Buscando producto…', noMatch: 'No se han encontrado productos publicados con este código.',
      browse: 'Buscar en la tienda', choose: 'Productos encontrados', repeat: 'Escanear otro',
      error: 'No se pudo completar la búsqueda. Inténtalo de nuevo.',
      unsupported: 'Este navegador no permite detectar códigos automáticamente. Introduce el código.',
      chooseCamera: 'Cambiar cámara', found: 'Código detectado:', notReady: 'Esperando imagen de la cámara…',
      manualRequired: 'Escribe un código de al menos tres caracteres.',
      open: 'Ver producto', unavailable: 'Agotado',
      noSearch: 'No se encontró el campo de búsqueda indicado. Se abrirá la búsqueda estándar de WooCommerce.'
    },
    en: {
      title: 'Scan a barcode or QR', camera: 'Point your camera at the product barcode or QR',
      cameraStart: 'Starting camera…', cameraFail: 'The camera is unavailable. You can type the code manually.',
      cameraSecure: 'Camera access requires HTTPS and browser permission.',
      reading: 'Reading barcode:', scanHint: 'No code detected yet. Frame the entire QR or all the barcode lines and white margins; avoid glare.',
      manual: 'Enter code manually', manualHint: 'EAN, UPC, SKU or QR content',
      qrUnsupported: 'This QR does not contain an EAN/SKU or a product link for this shop.',
      qrUnavailable: 'The QR fallback could not load. Barcode scanning is still available.',
      search: 'Search product', close: 'Close', scan: 'Scan', searching: 'Searching for product…',
      noMatch: 'No published products were found for this code.',
      browse: 'Search the store', choose: 'Matching products', repeat: 'Scan again',
      error: 'Search could not be completed. Please try again.',
      unsupported: 'This browser cannot scan codes automatically. Please type the code.',
      chooseCamera: 'Switch camera', found: 'Scanned code:', notReady: 'Waiting for camera image…',
      manualRequired: 'Enter a code of at least three characters.',
      open: 'View product', unavailable: 'Out of stock',
      noSearch: 'The configured search input could not be found. Opening WooCommerce search instead.'
    }
  };
  const roots = new WeakMap();
  let modal = null, activeScanner = null, previousFocus = null, formerOverflow = '';
  let activeStream = null, activeLoop = 0, detector = null, cameraList = [], cameraIndex = 0;
  let busy = false, lastDetected = '', repeats = 0, queryController = null;
  let frameTime = 0, framesWithoutNative = 0, missed = 0;
  let qrFallbackFailed = false, nativeQrAvailable = false;
  let diagnostics = {frames:0,localDetections:0,nativeDetections:0,qrDetections:0,nativeErrors:0,video:'',lastError:''};

  function ensureQrDecoder() {
    // WordPress loads the bundled QR library before this script. No dynamic requests.
    qrFallbackFailed = typeof window.jsQR !== 'function';
    if (qrFallbackFailed && activeScanner && !nativeQrAvailable) status(t(activeScanner,'qrUnavailable'), true);
    return qrFallbackFailed ? null : window.jsQR;
  }
  function t(element, key) {
    const lang = String(element?.dataset.ddLang || document.documentElement.lang || 'es').toLowerCase();
    return (copy[lang.startsWith('es') ? 'es' : 'en'] || copy.es)[key];
  }
  function escapeSelector(sel) { try { return document.querySelector(sel); } catch { return null; } }
  function select(root, sel) { if (!sel || !root) return null; try { return root.querySelector(sel); } catch { return null; } }
  function searchRoot(element) {
    let host = select(document, element.dataset.ddShadowHost);
    if (!host && element.dataset.ddMotive === 'true') host = escapeSelector('#motive-container');
    return host?.shadowRoot || document;
  }
  function matching(element, selector, useHost = false) {
    const root = useHost ? searchRoot(element) : document;
    let result = select(root, selector);
    if (!result && element.dataset.ddMotive === 'true') {
      const sroot = escapeSelector('#motive-container')?.shadowRoot;
      if (sroot) result = select(sroot, selector);
    }
    return result;
  }
  function moveButton(element) {
    if (element.dataset.ddEmbed !== 'true' || element.dataset.ddAnchored === 'true') return;
    const where = element.dataset.ddPlacement || 'floating';
    element.classList.remove('dd-bc-floating');
    if (where === 'floating') { element.classList.add('dd-bc-floating'); return; }
    const target = matching(element, element.dataset.ddTarget, true) || matching(element, element.dataset.ddTarget);
    if (!target) { element.classList.add('dd-bc-floating'); return; }
    // Avoid mutating third-party Shadow DOM. Position relative to its visible input instead.
    if (typeof ShadowRoot !== 'undefined' && target.getRootNode() instanceof ShadowRoot) {
      element.classList.add('dd-bc-anchored');
      element.dataset.ddAnchored='true';
      const position = () => {
        if (!element.isConnected || !target.isConnected) return;
        const rect=target.getBoundingClientRect();
        element.style.position = 'fixed';
        element.style.left = Math.max(8,Math.min(window.innerWidth-48,rect.right+6))+'px';
        element.style.top = Math.max(8,Math.min(window.innerHeight-48,rect.top+(rect.height-40)/2))+'px';
      };
      position();
      window.addEventListener('scroll', position, {passive:true});
      window.addEventListener('resize', position, {passive:true});
      return;
    }
    const holder = target.parentElement;
    if (target === element || element.contains(target) || !holder) return;
    try {
      if (where === 'append') target.append(element);
      else if (where === 'prepend') target.prepend(element);
      else if (where === 'before') target.before(element);
      else if (where === 'after') target.after(element);
    } catch { element.classList.add('dd-bc-floating'); }
  }
  function mount() {
    for (const el of document.querySelectorAll(SEL)) {
      if (roots.has(el)) continue;
      const trigger = el.querySelector('.dd-bc-trigger');
      if (!trigger) continue;
      roots.set(el, true);
      trigger.addEventListener('click', () => openScanner(el));
      moveButton(el);
      if (el.dataset.ddEmbed === 'true') el.style.removeProperty('display');
    }
  }
  function status(text, error = false) {
    if (!modal) return;
    const node=modal.querySelector('[data-dd-status]');
    node.textContent = text;
    node.dataset.error = error ? 'true' : 'false';
  }
  function button(label, className = '') {
    const b=document.createElement('button'); b.type='button'; b.className=className;
    b.textContent=label; return b;
  }
  function createModal() {
    const overlay=document.createElement('div');
    overlay.className='dd-bc-overlay';
    overlay.innerHTML = `<div class="dd-bc-dialog" role="dialog" aria-modal="true" aria-labelledby="dd-bc-title" tabindex="-1">
      <div class="dd-bc-head"><h2 id="dd-bc-title" data-dd-title></h2><button class="dd-bc-close" data-dd-close type="button" aria-label="Cerrar" title="Cerrar">×</button></div>
      <p class="dd-bc-intro" data-dd-intro></p>
      <div class="dd-bc-video-wrap"><video class="dd-bc-video" data-dd-video autoplay playsinline muted></video><span class="dd-bc-frame" aria-hidden="true"></span></div>
      <div class="dd-bc-bar"><span class="dd-bc-status" data-dd-status aria-live="polite"></span><button data-dd-switch type="button" class="dd-bc-link" hidden></button></div>
      <form class="dd-bc-form" data-dd-form><label data-dd-manual-label for="dd-bc-manual"></label><div class="dd-bc-input-row"><input id="dd-bc-manual" name="code" autocomplete="off" spellcheck="false" inputmode="text" maxlength="64" required><button data-dd-search type="submit"></button></div></form>
      <section class="dd-bc-results" data-dd-results aria-live="polite"></section>
    </div>`;
    overlay.addEventListener('click', e => { if (e.target===overlay) closeScanner(); });
    overlay.querySelector('[data-dd-close]').addEventListener('click',closeScanner);
    overlay.querySelector('[data-dd-form]').addEventListener('submit', e => {
      e.preventDefault(); const code=modal?.querySelector('[data-dd-form] input')?.value.trim();
      if (code) processCode(code,'manual'); else status(t(activeScanner,'manualRequired'),true);
    });
    overlay.querySelector('[data-dd-switch]').addEventListener('click', async () => {
      cameraIndex=(cameraIndex+1) % cameraList.length;
      await startCamera(cameraList[cameraIndex]?.deviceId);
    });
    overlay.addEventListener('keydown', e => {
      if (e.key==='Escape') { e.preventDefault(); closeScanner(); }
      if (e.key==='Tab') {
        const focusable=[...overlay.querySelectorAll('button:not([hidden]),input:not([disabled])')];
        if (!focusable.length) return;
        const i=focusable.indexOf(document.activeElement);
        if (e.shiftKey && i<=0) {e.preventDefault();focusable.at(-1).focus();}
        else if(!e.shiftKey && i===focusable.length-1){e.preventDefault();focusable[0].focus();}
      }
    });
    return overlay;
  }
  function openScanner(element) {
    closeScanner();
    activeScanner=element;
    previousFocus=document.activeElement;
    formerOverflow=document.body.style.overflow;
    modal=createModal();
    const labels = {
      '[data-dd-title]':'title','[data-dd-intro]':'camera','[data-dd-manual-label]':'manual',
      '[data-dd-search]':'search','[data-dd-switch]':'chooseCamera'
    };
    for(const [sel,key] of Object.entries(labels)) modal.querySelector(sel).textContent=t(element,key);
    modal.querySelector('[data-dd-form] input').placeholder=t(element,'manualHint');
    modal.querySelector('[data-dd-close]').setAttribute('aria-label',t(element,'close'));
    document.body.append(modal);
    document.body.style.overflow='hidden';
    modal.querySelector('[data-dd-close]').focus();
    status(t(element,'cameraStart'));
    startCamera();
  }
  function stopCamera() {
    activeLoop++;
    busy=false;
    if (activeStream) {activeStream.getTracks().forEach(track=>track.stop());activeStream=null;}
    if (modal) { const v=modal.querySelector('[data-dd-video]'); v.pause(); v.srcObject=null; }
  }
  function closeScanner() {
    if (queryController) { queryController.abort(); queryController = null; }
    stopCamera();
    if (modal) {modal.remove(); modal=null; document.body.style.overflow=formerOverflow;}
    if (previousFocus?.isConnected) previousFocus.focus();
    activeScanner=null; lastDetected='';repeats=0;
  }
  async function startCamera(deviceId=null) {
    if (!modal || !activeScanner) return;
    stopCamera();
    detector=null; nativeQrAvailable=false; lastDetected='';repeats=0;missed=0;
    const current=activeLoop;
    const video=modal.querySelector('[data-dd-video]');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      status(t(activeScanner,'cameraSecure'),true); return;
    }
    try {
      const videoConstraints=deviceId ? {deviceId:{exact:deviceId}} : {facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}};
      const stream=await navigator.mediaDevices.getUserMedia({video:videoConstraints,audio:false});
      if (!modal || current!==activeLoop) {stream.getTracks().forEach(t=>t.stop()); return;}
      activeStream=stream;
      video.srcObject=stream;
      await video.play();
      if (typeof window.BarcodeDetector === 'function') {
        try {
          const list=typeof window.BarcodeDetector.getSupportedFormats==='function' ? await window.BarcodeDetector.getSupportedFormats():[];
          const formats=['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','codabar','qr_code'].filter(x=>list.includes(x));
          nativeQrAvailable = formats.includes('qr_code');
          if(formats.length) detector=new window.BarcodeDetector({formats});
        } catch {detector=null;}
      }
      if (navigator.mediaDevices.enumerateDevices) {
        try {
          cameraList=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
          const switcher=modal.querySelector('[data-dd-switch]');
          switcher.hidden=cameraList.length<2;
          const currentId=activeStream.getVideoTracks()[0]?.getSettings()?.deviceId;
          cameraIndex=Math.max(0,cameraList.findIndex(x=>x.deviceId===currentId));
        } catch { /* Some browsers don't allow device enumeration */ }
      }
      if(!modal || current!==activeLoop)return;
      // Run the QR fallback even if native QR support is reported: some browsers
      // advertise the format but cannot decode a particular camera frame.
      ensureQrDecoder();
      const info=t(activeScanner,'camera');
      diagnostics={frames:0,localDetections:0,nativeDetections:0,qrDetections:0,nativeErrors:0,video:video.videoWidth+'x'+video.videoHeight,lastError:''};
      status(info);
      beginDecode(current);
    } catch (e) {
      const name=e?.name || '';
      if (current!==activeLoop || !modal) return;
      stopCamera();
      status(name==='NotAllowedError'?t(activeScanner,'cameraSecure'):t(activeScanner,'cameraFail'),true);
    }
  }
  function useScannedValue(value, format) {
    const decoded = qrPayload.interpretScanPayload(value, format, window.location.origin);
    if (decoded.type === 'unsupported') {
      if (format === 'qr_code' || format === 'qr') status(t(activeScanner,'qrUnsupported'), true);
      return false;
    }
    if (decoded.type === 'product') {
      const el=activeScanner;
      stopCamera();
      void resolveQrProduct(decoded.href,format,el);
      return true;
    }
    processCode(decoded.code, format);
    return true;
  }
  function beginDecode(loop) {
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const video=modal?.querySelector('[data-dd-video]');
    if (!video || !ctx) {status(t(activeScanner,'unsupported'),true);return;}
    frameTime=0;framesWithoutNative=0;missed=0;
    let nativePending=false, hintShown=false, qrFrameTime=0;
    const qrCanvas=document.createElement('canvas');
    const qrCtx=qrCanvas.getContext('2d',{willReadFrequently:true});
    const startedAt=performance.now();
    function consider(found, source) {
      if(!found?.text || loop!==activeLoop || !modal || !activeScanner) return false;
      const normalized=qrPayload.interpretScanPayload(found.text, found.format, window.location.origin);
      if (normalized.type === 'unsupported') {
        if (found.format === 'qr_code' || found.format === 'qr') status(t(activeScanner,'qrUnsupported'),true);
        return false;
      }
      const code=normalized.type === 'product' ? normalized.href : normalized.code;
      if(source==='native') diagnostics.nativeDetections++;
      else if(source==='qr') diagnostics.qrDetections++;
      else diagnostics.localDetections++;
      if(code===lastDetected) repeats++;
      else {
        lastDetected=code;repeats=1;
        status(t(activeScanner,'reading')+' '+code);
      }
      missed=0;
      if(repeats>=2) {
        if(navigator.vibrate) navigator.vibrate(80);
        useScannedValue(found.text,found.format);
      }
      return true;
    }
    function frame(stamp) {
      if (loop!==activeLoop || !modal || !video.isConnected) return;
      requestAnimationFrame(frame);
      if(busy || stamp-frameTime<150 || video.readyState<2 || !video.videoWidth)return;
      frameTime=stamp;busy=true;
      diagnostics.frames++;
      try {
        // Native detection must NEVER hold up the local decoder: in certain
        // browsers detect(video) is slow or leaves its promise pending.
        if (detector && !nativePending && (++framesWithoutNative%3===1)) {
          nativePending=true;
          const currentDetector=detector;
          Promise.resolve().then(()=>currentDetector.detect(video)).then(codes=>{
            if(loop!==activeLoop)return;
            const item=codes?.find(x=>x.rawValue && qrPayload.interpretScanPayload(x.rawValue,x.format,window.location.origin).type!=='unsupported');
            if(item) consider({text:item.rawValue,format:item.format},'native');
          }).catch(error=>{
            diagnostics.nativeErrors++;
            diagnostics.lastError=String(error?.message||error);
            if(currentDetector===detector)detector=null;
            if(window.DD_BARCODE_DEBUG)console.warn('[DD Scanner] native detector',error);
          }).finally(()=>{nativePending=false;});
        }
        const max=1120,scale=Math.min(1,max/video.videoWidth);
        canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
        canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
        ctx.drawImage(video,0,0,canvas.width,canvas.height);
        const found=decoder.decodeFromImageData(ctx.getImageData(0,0,canvas.width,canvas.height));
        let considered=consider(found,'local');
        // jsQR is a best-effort QR decoder for iOS/Firefox/embedded browsers
        // with no native BarcodeDetector. Keep its CPU usage bounded.
        if (!considered && qrCtx && typeof window.jsQR === 'function' && stamp-qrFrameTime >= 450) {
          qrFrameTime=stamp;
          const qrMax=800, qrScale=Math.min(1,qrMax/video.videoWidth);
          qrCanvas.width=Math.max(1,Math.round(video.videoWidth*qrScale));
          qrCanvas.height=Math.max(1,Math.round(video.videoHeight*qrScale));
          qrCtx.drawImage(video,0,0,qrCanvas.width,qrCanvas.height);
          const qrData=qrCtx.getImageData(0,0,qrCanvas.width,qrCanvas.height);
          const qr=window.jsQR(qrData.data,qrData.width,qrData.height,{inversionAttempts:'attemptBoth'});
          if (qr?.data) considered=consider({text:qr.data,format:'qr_code'},'qr');
        }
        if(!considered && ++missed>24) {lastDetected='';repeats=0;missed=0;}
        if(!hintShown && stamp-startedAt>7000 && !lastDetected && activeScanner) {
          hintShown=true;
          status(t(activeScanner,'scanHint'));
        }
      } catch (err) {
        diagnostics.lastError=String(err?.message||err);
        if(window.DD_BARCODE_DEBUG) console.warn('[DD Scanner] frame',err);
      } finally {busy=false;}
    }
    requestAnimationFrame(frame);
  }
  function sameOriginUrl(value) {
    try {const u=new URL(value,location.href);return /^https?:$/.test(u.protocol)&&u.origin===location.origin&&!u.username&&!u.password?u:null;}catch{return null;}
  }
  function searchUrl(code,element=activeScanner) {
    const u=sameOriginUrl(element?.dataset.ddSearchUrl||location.origin+'/');
    if(!u) return location.origin+'/?post_type=product&s='+encodeURIComponent(code);
    u.searchParams.set('s',code);u.searchParams.set('post_type','product');return u.href;
  }
  function lookupUrl(key,value,element=activeScanner) {
    const u=sameOriginUrl(element?.dataset.ddLookup);
    if(!u) throw new Error('Invalid WooCommerce lookup URL');
    u.searchParams.set(key,value);return u.href;
  }
  async function resolveQrProduct(href,format,el) {
    if(!el||!modal)return;
    status(t(el,'searching'));
    if(queryController)queryController.abort();
    const request=new AbortController();queryController=request;
    try {
      const response=await fetch(lookupUrl('url',href,el),{credentials:'same-origin',headers:{Accept:'application/json'},signal:request.signal});
      const result=await response.json();
      if(!modal||activeScanner!==el||request.signal.aborted)return;
      const entry=response.ok&&result.results?.[0];const target=entry&&sameOriginUrl(entry.url);
      if(!target){status(t(el,'qrUnsupported'),true);actionButtons('',[]);return;}
      emitCode(target.href,format);if(el.dataset.ddMode==='event')closeScanner();else window.location.assign(target.href);
    }catch(error){if(error.name!=='AbortError'&&modal&&activeScanner===el){status(t(el,'error'),true);actionButtons('',[],true);}}
    finally{if(queryController===request)queryController=null;}
  }
  function nativeSearch(code, options={}) {
    const element=activeScanner;
    const mode=options.mode||element?.dataset.ddMode||'exact';
    const selector=element?.dataset.ddSearchSelector || 'input[type="search"], input[name="s"]';
    const input=matching(element,selector,true) || matching(element,selector);
    if (!input || !('value' in input)) {
      if (options.suppressRedirect) return false;
      window.location.assign(searchUrl(code,element));
      return true;
    }
    input.focus();
    // Frameworks like React and Vue observe the native setter + input event.
    const proto = input.tagName==='TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const descriptor=Object.getOwnPropertyDescriptor(proto,'value');
    if(descriptor?.set) descriptor.set.call(input,code); else input.value=code;
    input.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
    input.dispatchEvent(new Event('change',{bubbles:true,composed:true}));
    if (mode==='native-fill') return true;
    if (mode==='native-enter') {
      for (const type of ['keydown','keyup']) input.dispatchEvent(new KeyboardEvent(type,{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,composed:true}));
      return true;
    }
    const form=input.closest('form');
    if (form?.requestSubmit) form.requestSubmit();
    else window.location.assign(searchUrl(code,element));
    return true;
  }
  function productUrl(product) {
    return sameOriginUrl(product.url)?.href || null;
  }
  function emitCode(code, source) {
    const detail={barcode:code,source};
    document.dispatchEvent(new CustomEvent('dd:barcode-scanned',{detail,bubbles:true,composed:true}));
  }
  function actionButtons(code, entries, failed = false) {
    const node=modal?.querySelector('[data-dd-results]');
    if(!node)return;
    node.replaceChildren();
    if(entries.length>0) {
      const heading=document.createElement('h3');heading.textContent=t(activeScanner,'choose');node.append(heading);
      for (const product of entries) {
        const href=productUrl(product);if(!href)continue;const a=document.createElement('a');a.className='dd-bc-product';a.href=href;
        if(product.image && /^https?:\/\//.test(product.image)) {
          const img=document.createElement('img'); img.src=product.image;img.loading='lazy';img.alt='';a.append(img);
        }
        const content=document.createElement('span');content.className='dd-bc-product-info';
        const name=document.createElement('strong');name.textContent=product.title;
        const desc=document.createElement('small');desc.textContent=product.variant_title==='Default Title'?'':product.variant_title;
        content.append(name,desc);a.append(content);node.append(a);
      }
    } else {
      const p=document.createElement('p');p.textContent=t(activeScanner,failed?'error':'noMatch');node.append(p);
      const a=document.createElement('a');a.className='dd-bc-explore';
      a.href=searchUrl(code);
      a.textContent=t(activeScanner,'browse');node.append(a);
    }
    const again=button(t(activeScanner,'repeat'),'dd-bc-repeat');
    again.addEventListener('click', () => {node.replaceChildren();lastDetected='';repeats=0;startCamera();});
    node.append(again);
  }
  async function processCode(code, source) {
    if(!activeScanner || !modal) return;
    code=String(code).trim();
    if(code.length<3 || code.length>64) {status(t(activeScanner,'manualRequired'),true);return;}
    stopCamera();
    modal.querySelector('[data-dd-form] input').value=code;
    emitCode(code,source);
    const mode=activeScanner.dataset.ddMode||'exact';
    status(t(activeScanner,'found')+' '+code);
    if(mode==='event') {closeScanner();return;}
    if (mode==='native-fill'||mode==='native-submit'||mode==='native-enter') {
      const el=activeScanner;
      const actual=mode;
      closeScanner();
      activeScanner=el;
      nativeSearch(code,{mode:actual});
      activeScanner=null;
      return;
    }
    if(mode==='hybrid') nativeSearch(code,{mode:'native-fill',suppressRedirect:true});
    status(t(activeScanner,'searching'));
    if (queryController) queryController.abort();
    const thisRequest = new AbortController();
    queryController=thisRequest;
    try {
      const response=await fetch(lookupUrl('code',code), {
        credentials:'same-origin',headers:{Accept:'application/json'},signal:thisRequest.signal
      });
      const result=await response.json();
      if (!response.ok) throw new Error(result.message||'HTTP '+response.status);
      if(!modal || !activeScanner || thisRequest.signal.aborted)return;
      const rows=Array.isArray(result.results)?result.results:[];
      status(rows.length?t(activeScanner,'found')+' '+code:t(activeScanner,'noMatch'),!rows.length);
      if(rows.length===1 && activeScanner.dataset.ddAutoOpen!=='false') {
        const target=productUrl(rows[0]);if(target){window.location.assign(target);return;}
      }
      actionButtons(code,rows);
    } catch(e) {
      if(e.name==='AbortError')return;
      if(!modal || !activeScanner)return;
      status(t(activeScanner,'error'),true);
      actionButtons(code,[],true);
      if(window.DD_BARCODE_DEBUG)console.warn('[DD Scanner] lookup',e);
    } finally {if (queryController===thisRequest) queryController=null;}
  }
  const init=()=>mount();
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
  // Asynchronous headers/search widgets can replace their DOM.
  let pending=false;
  const watch=new MutationObserver(()=>{
    if(pending)return;pending=true;
    requestAnimationFrame(()=>{pending=false;mount();});
  });
  if(document.documentElement) watch.observe(document.documentElement,{childList:true,subtree:true});

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && activeStream) { stopCamera(); if (activeScanner) status(t(activeScanner,'cameraFail')); }
  });
  window.addEventListener('pagehide', () => { if (queryController) queryController.abort(); stopCamera(); });
  window.ddBarcodeScanner = {
    open(selector=SEL) {const el=typeof selector==='string' ? select(document,selector) : selector;
      if(el?.matches?.(SEL)) {openScanner(el);return true;} return false;},
    mount,
    diagnostics() {return {...diagnostics, cameraActive:!!activeStream, nativeAvailable:!!detector, qrNativeAvailable:nativeQrAvailable, qrFallbackLoaded:typeof window.jsQR==='function', qrFallbackFailed, lastDetected};},
    version:'1.1.1'
  };
})();
