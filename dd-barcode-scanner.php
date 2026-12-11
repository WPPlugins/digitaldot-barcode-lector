<?php
/**
 * Plugin Name: digitalDot Barcode Lector
 * Description: Buscador y lector de codigos de barras y QR para WooCommerce, en el administrador y en la tienda.
 * Version: 1.0.4
 * Author: digitalDot
 * Requires at least: 6.4
 * Requires PHP: 8.2
 * Requires Plugins: woocommerce
 * License: GPL-3.0-or-later
 * License URI: https://www.gnu.org/licenses/gpl-3.0.html
 * Text Domain: digitaldot-barcode-lector
 * WC requires at least: 8.2
 */
if (!defined('ABSPATH')) exit;
define('DDBC_VERSION', '1.0.4');
define('DDBC_DIR', plugin_dir_path(__FILE__));
define('DDBC_URL', plugin_dir_url(__FILE__));
require_once DDBC_DIR . 'includes/settings.php';
require_once DDBC_DIR . 'includes/catalog.php';
require_once DDBC_DIR . 'includes/integration.php';
require_once DDBC_DIR . 'includes/admin.php';
add_action('plugins_loaded', static function () {
    if (!class_exists('WooCommerce')) {
        add_action('admin_notices', static function () { if (current_user_can('activate_plugins')) echo '<div class="notice notice-warning"><p>digitalDot Barcode Lector necesita WooCommerce activo.</p></div>'; });
        return;
    }
    ddbc_register_admin();
    ddbc_register_frontend();
    add_action('wp_ajax_ddbc_lookup', 'ddbc_public_lookup');
    add_action('wp_ajax_nopriv_ddbc_lookup', 'ddbc_public_lookup');
    add_action('wp_ajax_ddbc_admin_search', 'ddbc_admin_search');
    add_action('wp_ajax_ddbc_save', 'ddbc_save');
});
add_action('before_woocommerce_init', static function () {
    if (class_exists(\Automattic\WooCommerce\Utilities\FeaturesUtil::class)) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('custom_order_tables', __FILE__, true);
    }
});
