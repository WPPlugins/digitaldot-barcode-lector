<?php
if (!defined('ABSPATH')) exit;
/** Shared, local QR dependency. The release builder includes the unmodified upstream file and license. */
function ddbc_enqueue_qr_decoder(): array {
    if (!is_readable(DDBC_DIR.'assets/vendor/jsqr/jsQR.js')) return [];
    wp_enqueue_script('ddbc-jsqr', DDBC_URL.'assets/vendor/jsqr/jsQR.js', [], '1.4.0', ['in_footer'=>!is_admin(),'strategy'=>'defer']);
    return ['ddbc-jsqr'];
}
function ddbc_register_frontend(): void {
    add_action('wp_enqueue_scripts',static function () {
        wp_enqueue_style('ddbc-storefront',DDBC_URL.'assets/dd-scanner.css',[],DDBC_VERSION);
        wp_enqueue_script('ddbc-storefront', DDBC_URL.'assets/dd-scanner.js', ddbc_enqueue_qr_decoder(), DDBC_VERSION, ['in_footer'=>true,'strategy'=>'defer']);
    });
    add_action('wp_footer',static function () { $s=ddbc_settings(); if ($s['enabled']) {
        // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- ddbc_button escapes each dynamic value.
        echo ddbc_button($s,true);
    } },20);
    add_shortcode('ddbc_barcode_scanner',static function ($atts) {return ddbc_button(ddbc_clean(is_array($atts)?$atts:[],ddbc_settings()),false);});
    add_action('init',static function () {
        wp_register_script('ddbc-block',DDBC_URL.'assets/block.js',['wp-blocks','wp-element','wp-block-editor','wp-components'],DDBC_VERSION,true);
        $defaults=ddbc_settings(); $attrs=[];
        foreach (['button_text','show_label','button_color','text_color','radius','action','search_selector','shadow_host','motive_preset','auto_open'] as $k) $attrs[$k]=['type'=>is_bool($defaults[$k])?'boolean':(is_int($defaults[$k])?'integer':'string')];
        wp_localize_script('ddbc-block','DDBCBlock',['defaults'=>array_intersect_key($defaults,$attrs),'attributes'=>$attrs]);
        register_block_type('digitaldot/barcode-scanner',['api_version'=>3,'editor_script'=>'ddbc-block','attributes'=>$attrs,'render_callback'=>static function ($atts) {return ddbc_button(ddbc_clean($atts,ddbc_settings()),false); }]);
    });
    add_action('admin_init',static function () {
        if (function_exists('wp_add_privacy_policy_content')) wp_add_privacy_policy_content('digitalDot Barcode Lector','<p>El lector permite localizar productos mediante EAN, UPC, SKU y QR. Los fotogramas de cámara y las imágenes del lector se procesan en el navegador; no se suben al servidor. Las consultas transmiten el código a esta tienda. El decodificador QR se distribuye localmente con el plugin y no contacta con CDN externos. Los ajustes se almacenan en WordPress y no se guardan historiales de búsquedas en el plugin. El servidor o CDN de la tienda puede mantener registros técnicos.</p>');
    });
}
function ddbc_button(array $s,bool $embed): string {
    $label=$s['button_text']!==''?$s['button_text']:'Escanear código';
    $attributes=['dd-bc'=>'','dd-embed'=>$embed?'true':'false','dd-placement'=>$embed?$s['placement']:'inline','dd-target'=>$s['target_selector'],'dd-mode'=>$s['action'],'dd-search-selector'=>$s['search_selector'],'dd-shadow-host'=>$s['shadow_host'],'dd-motive'=>$s['motive_preset']?'true':'false','dd-lookup'=>add_query_arg('action','ddbc_lookup',admin_url('admin-ajax.php')),'dd-search-url'=>add_query_arg('post_type','product',home_url('/')),'dd-auto-open'=>$s['auto_open']?'true':'false','dd-lang'=>str_replace('_','-',get_locale())];
    $html='<div class="dd-bc-instance"';
    foreach ($attributes as $name=>$value) $html.=' data-'.esc_attr($name).'="'.esc_attr($value).'"';
    $html.=' style="'.esc_attr(($embed?'display:none;':'').'--dd-bc-bg:'.$s['button_color'].';--dd-bc-fg:'.$s['text_color'].';--dd-bc-radius:'.$s['radius'].'px;').'">';
    $html.='<button type="button" class="dd-bc-trigger" aria-label="'.esc_attr($label).'"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 8V5a2 2 0 0 1 2-2h3M15 3h3a2 2 0 0 1 2 2v3M20 16v3a2 2 0 0 1-2 2h-3M9 21H6a2 2 0 0 1-2-2v-3M4 12h16M7 10v4m3-4v4m3-4v4m3-4v4" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
    if ($s['show_label']) $html.='<span>'.esc_html($label).'</span>';
    return $html.'</button></div>';
}
