=== digitalDot Barcode Lector ===
Contributors: digitaldot
Tags: woocommerce, barcode, qr code, sku, product search
Requires at least: 6.4
Tested up to: 7.1
Requires PHP: 8.2
Stable tag: 1.0.4
License: GPL-3.0-or-later
License URI: https://www.gnu.org/licenses/gpl-3.0.html

Search WooCommerce products and variations using barcodes, SKU, ID and QR codes from the store or the WordPress administration area.

== Description ==

Search the WooCommerce catalog by barcode, SKU, product ID or a QR code containing a product link. The administration search supports product editing, and the optional storefront scanner can be placed as a global button, a block or a shortcode.

* Scan using the device camera, or enter a code manually. The administration scanner can also read images.
* Native BarcodeDetector when available, with local 1D and jsQR fallback decoders.
* Search products and variations by barcode or SKU, including configurable barcode metadata fields.
* Customize the storefront button, placement, colors, search integration and availability filtering.
* Restrict administrative results by WordPress capabilities and public results by product visibility.
* All included features are available without a license key, paid activation or external service.

== Installation ==

1. Install and activate WooCommerce (8.2 or later).
2. Upload and activate digitalDot Barcode Lector.
3. Open Barcode Lector > Buscador to find products, or Barcode Lector > Configuracion to configure the storefront scanner.
4. Enable the global button, add the DD Escaner de codigos block, or insert `[ddbc_barcode_scanner]` where needed.

Camera access requires HTTPS (or localhost), a compatible browser and camera permission.

== Frequently Asked Questions ==

= Does the scanner send images to an external server? =

No. Camera frames and images are decoded locally in the browser. The barcode or product URL is sent to the WordPress site for product lookup. This plugin does not retain search histories or images. The hosting provider or site infrastructure may retain its normal access logs. When APCu is available, a short-lived hashed rate-limit key is stored locally to limit repeated lookup requests.

= Does it use external libraries or services? =

The plugin includes the unmodified jsQR 1.4.0 distribution locally under Apache-2.0. No external service or CDN is required by the plugin. The original source, build instructions and license are available at https://github.com/cozmo/jsQR and https://www.npmjs.com/package/jsqr/v/1.4.0. The distributed file and license are included under assets/vendor/jsqr. The remaining scanner and interface code is provided in readable source form.

= What happens when I uninstall the plugin? =

Only the plugin settings are removed. Product records, stock and barcode metadata are not modified.

== Upgrade Notice ==

= 1.0.4 =
Updates the catalog lookup to use a fixed, fully prepared SQL statement. Existing settings and scanner placement are unchanged.

= 1.0.1 =
The shortcode is now `[ddbc_barcode_scanner]`. Replace any existing `[dd_barcode_scanner]` shortcodes. Existing plugin settings and the editor block are retained.

== Changelog ==

= 1.0.4 =
* Use a fixed prepared statement for exact barcode and SKU lookups, including table identifiers and all search values.
* Add the WordPress compatibility header to the readme.

= 1.0.1 =
* Enqueue scripts and styles using WordPress APIs.
* Render product search and settings in the native administration area.
* Sanitize and validate request inputs, including product URLs.
* Use a plugin-specific shortcode prefix.
* Bundle jsQR locally, remove external script loading and document licensing and privacy.
* Protect the administration camera page with a WordPress nonce.

= 1.0.0 =
* Initial release.
