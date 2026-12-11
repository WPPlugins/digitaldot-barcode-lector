<?php
if (!defined('ABSPATH')) exit;
function ddbc_defaults(): array {
    return ['enabled'=>false,'lookupField'=>'barcode','onlyAvailable'=>false,'button_text'=>'Escanear código','show_label'=>true,'button_color'=>'#111827','text_color'=>'#ffffff','radius'=>12,'placement'=>'floating','target_selector'=>'','action'=>'exact','search_selector'=>"input[type='search'], input[name='s']",'shadow_host'=>'','motive_preset'=>false,'auto_open'=>true,'barcode_keys'=>'_global_unique_id, _barcode, _ean, _gtin, _upc, _wpm_gtin_code, _alg_ean','adminQuickAccess'=>true];
}
function ddbc_clean(array $input, array $base, bool $checkboxes = false): array {
    $out=$base;
    $choices=['lookupField'=>['barcode','sku','both'],'placement'=>['floating','before','after','prepend','append'],'action'=>['exact','hybrid','native-fill','native-submit','native-enter','event']];
    foreach ($choices as $key=>$values) if (isset($input[$key]) && is_string($input[$key]) && in_array($input[$key],$values,true)) $out[$key]=$input[$key];
    foreach (['enabled','onlyAvailable','show_label','motive_preset','auto_open','adminQuickAccess'] as $key) {
        if (array_key_exists($key,$input)) $out[$key]=in_array($input[$key],[true,1,'1','true','yes','on'],true);
        elseif ($checkboxes) $out[$key]=false;
    }
    foreach (['button_color','text_color'] as $key) if (isset($input[$key]) && is_string($input[$key]) && ($color=sanitize_hex_color($input[$key]))) $out[$key]=strlen($color)===4?'#'.$color[1].$color[1].$color[2].$color[2].$color[3].$color[3]:$color;
    if (isset($input['radius']) && is_numeric($input['radius'])) $out['radius']=max(0,min(28,2*(int)round((float)$input['radius']/2)));
    foreach (['button_text','target_selector','search_selector','shadow_host'] as $key) if (isset($input[$key]) && is_string($input[$key])) $out[$key]=sanitize_text_field(substr($input[$key],0,512));
    if (isset($input['barcode_keys']) && is_string($input['barcode_keys'])) {
        $keys=ddbc_parse_keys($input['barcode_keys']);
        $out['barcode_keys']=implode(', ',$keys);
    }
    return $out;
}
function ddbc_parse_keys(string $value): array {
    $keys=['_global_unique_id'];
    foreach (preg_split('/[,\s]+/',substr($value,0,2048),-1,PREG_SPLIT_NO_EMPTY) as $key) {
        if (preg_match('/^[A-Za-z0-9_.-]{1,100}$/D',$key) && !in_array($key,$keys,true)) $keys[]=$key;
        if (count($keys)>=20) break;
    }
    return $keys;
}
function ddbc_settings(): array {
    $stored=get_option('ddbc_settings',[]);
    return ddbc_clean(is_array($stored)?$stored:[],ddbc_defaults());
}
function ddbc_save(): void {
    if (!current_user_can('manage_woocommerce') || !check_ajax_referer('ddbc_admin','nonce',false)) wp_send_json(['message'=>'No tienes permiso o la sesión ha caducado.'],403);
    // Read only known scalar fields, and sanitize before handing them to the shared settings validator.
    $input=[];
    foreach (['enabled','onlyAvailable','show_label','motive_preset','auto_open','adminQuickAccess','lookupField','placement','scanner_action','button_text','target_selector','search_selector','shadow_host','barcode_keys'] as $key) {
        if (isset($_POST[$key]) && is_string($_POST[$key])) $input[$key]=sanitize_text_field(wp_unslash($_POST[$key]));
    }
    foreach (['button_color','text_color'] as $key) {
        if (isset($_POST[$key]) && is_string($_POST[$key])) $input[$key]=sanitize_hex_color(wp_unslash($_POST[$key]));
    }
    if (isset($_POST['radius']) && is_string($_POST['radius'])) $input['radius']=sanitize_text_field(wp_unslash($_POST['radius']));
    $input['action']=$input['scanner_action']??'';
    $settings=ddbc_clean($input,ddbc_settings(),true);
    update_option('ddbc_settings',$settings,false);
    wp_send_json(['ok'=>true,'settings'=>$settings]);
}
