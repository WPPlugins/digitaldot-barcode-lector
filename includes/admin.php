<?php
if (!defined('ABSPATH')) exit;
function ddbc_register_admin(): void {
    add_action('admin_menu',static function () {
        $search_hook = add_menu_page('Barcode Lector','Barcode Lector','edit_products','ddbc-search',static fn()=>ddbc_admin_page('search'),'dashicons-search',56);
        add_submenu_page('ddbc-search','Buscador','Buscador','edit_products','ddbc-search');
        $settings_hook = add_submenu_page('ddbc-search','Configuración','Configuración','manage_woocommerce','ddbc-settings',static fn()=>ddbc_admin_page('settings'));
        add_action('admin_enqueue_scripts', static function ($hook) use ($search_hook, $settings_hook) {
            if ($hook === $search_hook || $hook === $settings_hook) ddbc_admin_enqueue($hook === $settings_hook);
        });
    });
    add_action('admin_post_ddbc_screen','ddbc_screen');
    add_filter('plugin_action_links_'.plugin_basename(DDBC_DIR.'dd-barcode-scanner.php'),static function ($links) {
        if (current_user_can('manage_woocommerce')) array_unshift($links,'<a href="'.esc_url(admin_url('admin.php?page=ddbc-settings')).'">Configuración</a>'); return $links;
    });
    add_action('edit_form_top',static function ($post) {
        if ($post->post_type==='product' && current_user_can('edit_post',$post->ID) && ddbc_settings()['adminQuickAccess']) echo '<p><a class="button" href="'.esc_url(admin_url('admin.php?page=ddbc-search&scan=1')).'">Barcode Lector · Buscar / escanear</a></p>';
    });
    add_filter('post_row_actions',static function ($actions,$post) {
        if ($post->post_type==='product' && current_user_can('edit_post',$post->ID) && ddbc_settings()['adminQuickAccess']) $actions['ddbc']='<a href="'.esc_url(admin_url('admin.php?page=ddbc-search&scan=1')).'">Barcode Lector</a>'; return $actions;
    },10,2);
}
/** Shared configuration for the authenticated admin screens. */
function ddbc_admin_config(): array {
    return [
        'ajax' => admin_url('admin-ajax.php'),
        'nonce' => wp_create_nonce('ddbc_admin'),
        'scanner' => add_query_arg(['action'=>'ddbc_screen','view'=>'scanner','_wpnonce'=>wp_create_nonce('ddbc_scanner')],admin_url('admin-post.php')),
        'shop' => get_bloginfo('name'),
        'home' => home_url('/'),
        'admin' => admin_url(),
        'settings' => ddbc_settings(),
        'canConfigure' => current_user_can('manage_woocommerce'),
    ];
}
function ddbc_admin_enqueue(bool $is_settings): void {
    if (!current_user_can($is_settings ? 'manage_woocommerce' : 'edit_products')) return;
    wp_enqueue_style('ddbc-admin', DDBC_URL.'assets/admin.css', [], DDBC_VERSION);
    wp_enqueue_style('ddbc-admin-search', DDBC_URL.'assets/admin-search.css', ['ddbc-admin'], DDBC_VERSION);
    if ($is_settings) {
        wp_enqueue_style('ddbc-admin-settings', DDBC_URL.'assets/admin-settings.css', ['ddbc-admin-search'], DDBC_VERSION);
        wp_enqueue_style('ddbc-storefront', DDBC_URL.'assets/dd-scanner.css', [], DDBC_VERSION);
    }
    $handle = $is_settings ? 'ddbc-admin-settings' : 'ddbc-admin-search';
    wp_enqueue_script($handle, DDBC_URL.'assets/'.($is_settings?'admin-settings.js':'admin-search.js'), [], DDBC_VERSION, true);
    wp_add_inline_script($handle, 'window.DDBC = '.wp_json_encode(ddbc_admin_config(), JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT).';', 'before');
}
function ddbc_admin_page(string $view): void {
    if (!current_user_can($view==='settings'?'manage_woocommerce':'edit_products')) wp_die('Acceso denegado.','',['response'=>403]);
    $settings = ddbc_settings();
    $can_configure = current_user_can('manage_woocommerce');
    echo '<div class="ddbc-admin-page">';
    if ($view === 'settings') require DDBC_DIR.'templates/settings.php';
    else require DDBC_DIR.'templates/search.php';
    echo '</div>';
}
/** Register assets for the standalone same-origin camera, privacy and support pages. */
function ddbc_screen_assets(string $view): void {
    if ($view === 'scanner') {
        wp_enqueue_style('ddbc-admin-scanner', DDBC_URL.'assets/admin-scanner.css', [], DDBC_VERSION);
        $deps = ddbc_enqueue_qr_decoder();
        wp_enqueue_script('ddbc-decoder-1d', DDBC_URL.'assets/decoder-1d.js', [], DDBC_VERSION, ['strategy'=>'defer']);
        $deps[] = 'ddbc-decoder-1d';
        wp_enqueue_script('ddbc-admin-scanner', DDBC_URL.'assets/admin-scanner.js', $deps, DDBC_VERSION, ['strategy'=>'defer']);
    } else {
        wp_enqueue_style('ddbc-information', DDBC_URL.'assets/information.css', [], DDBC_VERSION);
    }
}
function ddbc_screen(): void {
    $view = isset($_GET['view']) && is_string($_GET['view']) ? sanitize_key(wp_unslash($_GET['view'])) : 'search';
    if (!in_array($view,['search','settings','scanner','privacy','support'],true)) wp_die('Pantalla no encontrada.','',['response'=>404]);
    if (!current_user_can($view==='settings'?'manage_woocommerce':'edit_products')) wp_die('Acceso denegado.','',['response'=>403]);
    if ($view === 'search' || $view === 'settings') {
        // Preserve old bookmarked screen URLs; the content is now rendered in wp-admin.
        $args = ['page'=>'ddbc-'.$view];
        if (isset($_GET['scan']) && is_string($_GET['scan']) && sanitize_key(wp_unslash($_GET['scan'])) === '1') $args['scan'] = '1';
        wp_safe_redirect(add_query_arg($args, admin_url('admin.php')));
        exit;
    }
    if ($view === 'scanner') check_admin_referer('ddbc_scanner');
    nocache_headers();
    header('Content-Type: text/html; charset=UTF-8');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: same-origin');
    if ($view === 'scanner') {
        header('Permissions-Policy: camera=(self)');
        header("Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    }
    ddbc_screen_assets($view);
    // These private admin-post documents do not run the usual wp-admin header.
    // Their templates print only the handles registered above, via WordPress APIs.
    require DDBC_DIR.'templates/'.$view.'.php';
    exit;
}
