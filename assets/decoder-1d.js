(function () {
'use strict';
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

window.DDBCDecoder = {decodeEANBits, decodeCode128Runs, decodeITFRuns, decodeFromImageData};
})();
