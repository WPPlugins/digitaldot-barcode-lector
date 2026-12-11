(function () {
'use strict';
const form=document.getElementById('dd-settings-form');
const statusBox=document.getElementById('dd-auth-status');
const preview=document.querySelector('#dd-config-preview [data-dd-bc]');
function notice(message,kind){statusBox.className=kind;statusBox.textContent=message;statusBox.scrollIntoView({block:'nearest',behavior:'smooth'});}
function refresh(){const f=form.elements;preview.style.setProperty('--dd-bc-bg',f.button_color.value);preview.style.setProperty('--dd-bc-fg',f.text_color.value);preview.style.setProperty('--dd-bc-radius',f.radius.value+'px');document.getElementById('dd-radius-value').textContent=f.radius.value;const b=preview.querySelector('button');const text=f.button_text.value||'Escanear código';b.setAttribute('aria-label',text);b.querySelector('span')?.remove();if(f.show_label.checked){const span=document.createElement('span');span.textContent=text;b.append(span);}}
form.addEventListener('input',refresh);
form.addEventListener('submit',async e=>{e.preventDefault();const button=form.querySelector('button[type=submit]');button.disabled=true;const data=new URLSearchParams(new FormData(form));data.set('action','ddbc_save');data.set('nonce',DDBC.nonce);try{const r=await fetch(DDBC.ajax,{method:'POST',credentials:'same-origin',cache:'no-store',body:data});const result=await r.json();if(!r.ok||!result.ok)throw Error(result.message||'No se han podido guardar los cambios.');notice('Configuración guardada correctamente.','success');}catch(e){notice(e.message||'Error guardando configuración.','error');}finally{button.disabled=false;}});
refresh();

})();
