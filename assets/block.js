(function(wp,config){
  'use strict';
  const el=wp.element.createElement, B=wp.blockEditor, C=wp.components;
  const options=(pairs)=>pairs.map(([value,label])=>({value,label}));
  wp.blocks.registerBlockType('digitaldot/barcode-scanner',{
    apiVersion:3,title:'DD Escáner de códigos',icon:'search',category:'widgets',attributes:config.attributes,
    edit:({attributes,setAttributes})=>{
      const val=k=>attributes[k]===undefined?config.defaults[k]:attributes[k];
      const props=k=>({value:val(k),onChange:v=>setAttributes({[k]:v})});
      const text=(k,label)=>el(C.TextControl,{label,...props(k)});
      const toggle=(k,label)=>el(C.ToggleControl,{label,checked:val(k),onChange:v=>setAttributes({[k]:v})});
      return el(wp.element.Fragment,null,
        el(B.InspectorControls,null,el(C.PanelBody,{title:'Botón e integración',initialOpen:true},
          text('button_text','Texto del botón'),toggle('show_label','Mostrar texto'),text('button_color','Color del botón (hex)'),text('text_color','Color del texto (hex)'),
          el(C.RangeControl,{label:'Redondeado',min:0,max:28,step:2,...props('radius')}),
          el(C.SelectControl,{label:'Acción',options:options([['exact','Búsqueda exacta'],['hybrid','Rellenar y buscar'],['native-fill','Rellenar buscador'],['native-submit','Enviar formulario'],['native-enter','Emitir Enter'],['event','Evento personalizado']]),...props('action')}),
          text('search_selector','Selector CSS del buscador'),text('shadow_host','Host Shadow DOM'),toggle('motive_preset','Compatibilidad Motive'),toggle('auto_open','Abrir si hay un resultado'),
          el(C.Button,{variant:'secondary',onClick:()=>setAttributes(Object.fromEntries(Object.keys(config.attributes).map(k=>[k,undefined])))},'Restablecer ajustes globales'))),
        el('div',B.useBlockProps(),el('span',{style:{display:'inline-flex',gap:8,alignItems:'center',padding:'10px 15px',background:val('button_color'),color:val('text_color'),borderRadius:val('radius')+'px',fontWeight:600}},'▣',val('show_label')?val('button_text'):''),el('p',{style:{fontSize:12}},'Vista previa del botón. La cámara funciona en la tienda publicada.')));
    },save:()=>null
  });
})(window.wp,window.DDBCBlock);
