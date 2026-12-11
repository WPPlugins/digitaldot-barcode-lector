<?php
if (!defined('ABSPATH')) exit;
function ddbc_valid_code(string $code): bool { return (bool)preg_match('~^[A-Za-z0-9 ._:/()+-]{3,64}$~D',$code) && !str_contains($code,'://'); }
function ddbc_candidates(string $code): array {
    if (preg_match('/^\d{12}$/D',$code)) return [$code,'0'.$code];
    if (preg_match('/^0\d{12}$/D',$code)) return [$code,substr($code,1)];
    return [$code];
}
function ddbc_origin(string $url): string {
    $p=wp_parse_url($url);
    if (!is_array($p) || !isset($p['scheme'],$p['host']) || !in_array(strtolower($p['scheme']),['http','https'],true) || isset($p['user']) || isset($p['pass'])) return '';
    $scheme=strtolower($p['scheme']); $port=$p['port']??($scheme==='https'?443:80);
    return $scheme.'://'.strtolower($p['host']).':'.$port;
}
function ddbc_same_origin(string $url,string $base): bool { $origin=ddbc_origin($url); return $origin!=='' && $origin===ddbc_origin($base); }
function ddbc_product_url_id(string $url): int {
    $url = esc_url_raw($url, ['http','https']);
    if (!ddbc_same_origin($url,home_url('/'))) return 0;
    $p=wp_parse_url($url); $path=$p['path']??'/';
    $admin=wp_parse_url(admin_url(),PHP_URL_PATH);
    if (str_starts_with($path,(string)$admin) || preg_match('~(?:^|/)(?:wp-admin|wp-login\.php|wp-json)(?:/|$)~i',$path)) return 0;
    // Resolve WordPress permalinks (including plain ?p=ID and custom product bases) locally; no HTTP request.
    $id=url_to_postid($url);
    if (!$id || get_post_type($id)!=='product') return 0;
    $canonical=get_permalink($id);
    if (!is_string($canonical) || !ddbc_same_origin($canonical,home_url('/'))) return 0;
    // url_to_postid may prioritize ?p= on arbitrary paths; require the actual product path.
    $canonicalPath=wp_parse_url($canonical,PHP_URL_PATH) ?: '/';
    if (untrailingslashit(rawurldecode($path))!==untrailingslashit(rawurldecode($canonicalPath))) return 0;
    return (int)$id;
}
function ddbc_admin_id(string $code): int {
    if (preg_match('/^[1-9]\d{0,18}$/D',$code)) return (int)$code;
    if (!preg_match('~^https?://~i',$code)) return 0;
    $code = esc_url_raw($code, ['http','https']);
    if ($code === '') return 0;
    if (ddbc_same_origin($code,admin_url('/')) && wp_parse_url($code,PHP_URL_PATH)===wp_parse_url(admin_url('post.php'),PHP_URL_PATH)) {
        parse_str((string)wp_parse_url($code,PHP_URL_QUERY),$query);
        if (($query['action']??'')==='edit' && is_string($query['post']??null) && preg_match('/^[1-9]\d{0,18}$/D',$query['post'])) return (int)$query['post'];
    }
    return ddbc_product_url_id($code);
}
function ddbc_barcodes($product): array {
    $values=[];
    if (method_exists($product,'get_global_unique_id')) $values[]=(string)$product->get_global_unique_id('edit');
    foreach (ddbc_parse_keys(ddbc_settings()['barcode_keys']) as $key) {
        $value=get_post_meta($product->get_id(),$key,true);
        if (is_scalar($value)) $values[]=(string)$value;
    }
    return array_values(array_unique(array_filter(array_map('trim',$values),static fn($v)=>$v!=='')));
}
function ddbc_parent($product) { return $product->is_type('variation') ? wc_get_product($product->get_parent_id()) : $product; }
function ddbc_allowed_admin($product): bool {
    return $product && $product->get_status()!=='auto-draft' && current_user_can('edit_post',$product->get_id());
}
function ddbc_allowed_public($product,$parent,bool $available): bool {
    if (!$product || !$parent || $parent->get_status()!=='publish' || $product->get_status()!=='publish' || $parent->get_catalog_visibility()==='hidden' || get_post_field('post_password',$parent->get_id())!=='') return false;
    return !$available || ($product->is_in_stock() && $parent->is_in_stock() && $product->is_purchasable());
}
function ddbc_exact_ids(string $field,string $code,bool $public,int $after=0): array {
    global $wpdb;
    $keys=$field==='sku'?['_sku']:ddbc_parse_keys(ddbc_settings()['barcode_keys']);
    $values=$field==='barcode'?ddbc_candidates($code):[$code];

    // ddbc_parse_keys() allows 1-20 keys and ddbc_candidates() returns 1-2 values.
    // Repeating existing IN values preserves matching without interpolating SQL fragments.
    $keys = array_pad($keys, 20, $keys[0]);
    $values = array_pad($values, 2, $values[0]);
    $args = array_merge([$wpdb->posts, $wpdb->postmeta, (int) $public, $after], $keys, $values);

    // Keep keyset pagination and exact metadata matching for products and variations.
    return array_map('intval', $wpdb->get_col($wpdb->prepare(
        "SELECT DISTINCT p.ID
         FROM %i AS p
         INNER JOIN %i AS m ON m.post_id = p.ID
         WHERE p.post_type IN ('product', 'product_variation')
           AND (p.post_status = 'publish' OR (%d = 0 AND p.post_status NOT IN ('auto-draft', 'inherit')))
           AND p.ID > %d
           AND m.meta_key IN (
               %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
               %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
           )
           AND m.meta_value IN (%s, %s)
         ORDER BY p.ID ASC
         LIMIT 100",
        $args
    )));
}
function ddbc_matching_value($product,string $field,string $code): ?string {
    $values=$field==='sku'?[(string)$product->get_sku('edit')]:ddbc_barcodes($product);
    foreach ($values as $actual) foreach ($field==='barcode'?ddbc_candidates($code):[$code] as $wanted) if ($actual!=='' && strcasecmp(trim($actual),$wanted)===0) return $actual;
    return null;
}
function ddbc_variant_title($product): string {
    if (!$product->is_type('variation')) return 'Default Title';
    return wp_strip_all_tags(wc_get_formatted_variation($product,true,false,true));
}
function ddbc_image($product,$parent): ?string {
    $id=$product->get_image_id() ?: $parent->get_image_id();
    $url=$id?wp_get_attachment_image_url($id,'woocommerce_thumbnail'):false;
    return is_string($url) && preg_match('~^https?://~i',$url)?$url:null;
}
function ddbc_match($product,string $field,string $actual=''): array {
    $stock=$product->get_stock_quantity();
    return ['variant_id'=>(string)$product->get_id(),'variant_title'=>ddbc_variant_title($product),'sku'=>(string)$product->get_sku('edit'),'barcode'=>$field==='barcode'&&$actual!==''?$actual:(ddbc_barcodes($product)[0]??''),'price'=>(string)$product->get_price(),'compare_at_price'=>(string)$product->get_regular_price(),'inventory_quantity'=>is_numeric($stock)?0+$stock:null,'matched_by'=>$field];
}
function ddbc_total_stock($product): int|float|null {
    if ($product->managing_stock()) return $product->get_stock_quantity();
    if (!$product->is_type('variable')) return null;
    $total=0; $found=false;
    foreach ($product->get_children() as $id) { $v=wc_get_product($id); if ($v && $v->managing_stock() && $v->get_manage_stock('edit') && is_numeric($v->get_stock_quantity())) {$total+=$v->get_stock_quantity();$found=true;} }
    return $found?$total:null;
}
function ddbc_admin_row($parent,$product,string $field,string $code): array {
    $match=ddbc_match($product,$field,$field==='barcode'?$code:'');
    $status=match($parent->get_status()) {'publish'=>'ACTIVE','draft','auto-draft'=>'DRAFT','trash'=>'ARCHIVED','private'=>'PRIVATE','pending'=>'PENDING','future'=>'FUTURE',default=>strtoupper($parent->get_status())};
    $brands=taxonomy_exists('product_brand')?wp_get_post_terms($parent->get_id(),'product_brand',['fields'=>'names']):[];
    if (is_wp_error($brands)) $brands=[];
    return array_merge(['product_id'=>(string)$parent->get_id(),'title'=>$parent->get_name(),'status'=>$status,'vendor'=>implode(', ',$brands),'product_type'=>$parent->get_type(),'total_inventory'=>ddbc_total_stock($parent),'image'=>ddbc_image($product,$parent),'currency'=>get_woocommerce_currency(),'code'=>$code,'url'=>admin_url('post.php?post='.$parent->get_id().'&action=edit'),'matches'=>[$match]],$match);
}
function ddbc_find_admin(string $code,string $field): array {
    $id=ddbc_admin_id($code); $link=str_contains($code,'://') || str_starts_with($code,'//') || (bool)preg_match('~^(?:javascript|data|mailto|file|ftp):~i',$code);
    if ($link && !$id) throw new InvalidArgumentException('El QR no contiene un enlace de producto de esta tienda. No se abrirá ningún enlace externo.');
    if ($field==='id' && !$id) throw new InvalidArgumentException('ID o enlace de producto inválido.');
    if (!$id && !ddbc_valid_code($code)) throw new InvalidArgumentException('Código o SKU inválido (3-64 caracteres).');
    if ($link && $id) $field='id';
    $rows=[]; $truncated=false;
    $fields=$field==='auto'?['barcode','sku']:($field==='id'?[]:[$field]);
    foreach ($fields as $f) {
        if (!ddbc_valid_code($code)) continue;
        $after=0;
        for ($page=0;$page<10;$page++) {
            $ids=ddbc_exact_ids($f,$code,false,$after);
            foreach ($ids as $pid) {
                $after=$pid; $v=wc_get_product($pid); if (!$v) continue;
                $p=ddbc_parent($v); if (!ddbc_allowed_admin($p)) continue;
                $actual=ddbc_matching_value($v,$f,$code); if ($actual===null) continue;
                $key=$p->get_id();
                if (!isset($rows[$key])) { if (count($rows)>=20) {$truncated=true;break 3;} $rows[$key]=ddbc_admin_row($p,$v,$f,$actual); }
                elseif (!in_array((string)$pid,array_column($rows[$key]['matches'],'variant_id'),true)) {
                    if (count($rows[$key]['matches'])<12) $rows[$key]['matches'][]=ddbc_match($v,$f,$actual); else $truncated=true;
                }
            }
            if (count($ids)<100) break;
            if ($page===9) $truncated=true;
        }
    }
    if ($id && ($field==='id' || ($field==='auto' && !$rows))) {
        $v=wc_get_product($id); $p=$v?ddbc_parent($v):false;
        if (ddbc_allowed_admin($p)) {
            $variants=[];
            if ($v->is_type('variation')) $variants=[$v];
            elseif ($p->is_type('variable')) foreach (array_slice($p->get_children(),0,10) as $child) { $item=wc_get_product($child); if ($item) $variants[]=$item; }
            if (!$variants) $variants=[$p];
            $row=ddbc_admin_row($p,$variants[0],'id',(string)$id);
            $row['matches']=array_map(static fn($v)=>ddbc_match($v,'id'),$variants); $rows[$p->get_id()]=$row;
            if ($p->is_type('variable') && count($p->get_children())>10 && !$v->is_type('variation')) $truncated=true;
        }
    }
    return ['code'=>$code,'field'=>$field,'results'=>array_values($rows),'truncated'=>$truncated];
}
function ddbc_public_row($p,$v,string $code): array {
    $url=$v->get_permalink();
    if (!ddbc_same_origin($url,home_url('/'))) $url=$p->get_permalink();
    return ['product_id'=>(string)$p->get_id(),'variant_id'=>(string)$v->get_id(),'title'=>$p->get_name(),'variant_title'=>ddbc_variant_title($v),'image'=>ddbc_image($v,$p),'available'=>$v->is_in_stock() && $v->is_purchasable(),'code'=>$code,'url'=>$url];
}
function ddbc_find_public(string $code,bool $url=false): array {
    $settings=ddbc_settings(); $rows=[];
    if ($url) {
        $id=ddbc_product_url_id($code); $p=$id?wc_get_product($id):false;
        if ($p && ddbc_allowed_public($p,$p,false)) {
            $v=$p;
            if ($p->is_type('variable')) {
                parse_str((string)wp_parse_url($code,PHP_URL_QUERY),$query);
                $vid=isset($query['variation_id']) && is_string($query['variation_id']) && ctype_digit($query['variation_id']) ? (int)$query['variation_id'] : 0;
                $attributes=[];
                foreach ($p->get_variation_attributes() as $name=>$values) {
                    $key='attribute_'.sanitize_title($name);
                    if (isset($query[$key]) && is_string($query[$key])) $attributes[$key]=sanitize_text_field($query[$key]);
                }
                if (!$vid && $attributes) $vid=WC_Data_Store::load('product')->find_matching_product_variation($p,$attributes);
                if ($vid) {
                    $candidate=wc_get_product($vid);
                    if (!$candidate || !$candidate->is_type('variation') || $candidate->get_parent_id()!==$p->get_id()) return ['results'=>[]];
                    $v=$candidate;
                }
            }
            if (ddbc_allowed_public($v,$p,$settings['onlyAvailable'])) $rows[]=ddbc_public_row($p,$v,'');
        }
        return ['results'=>$rows];
    }
    if (!ddbc_valid_code($code)) throw new InvalidArgumentException('Código inválido (3-64 caracteres).');
    $fields=$settings['lookupField']==='both'?['barcode','sku']:[$settings['lookupField']];
    foreach ($fields as $f) {
        $after=0;
        for ($page=0;$page<10;$page++) {
            $ids=ddbc_exact_ids($f,$code,true,$after);
            foreach ($ids as $id) {
                $after=$id; if (isset($rows[$id])) continue;
                $v=wc_get_product($id); if (!$v) continue; $p=ddbc_parent($v);
                if (!ddbc_allowed_public($v,$p,$settings['onlyAvailable'])) continue;
                $actual=ddbc_matching_value($v,$f,$code); if ($actual===null) continue;
                $rows[$id]=ddbc_public_row($p,$v,$actual);
                if (count($rows)>=6) break 3;
            }
            if (count($ids)<100) break;
        }
        if ($rows) break; // Original storefront prioritizes barcode before SKU.
    }
    return ['code'=>$code,'results'=>array_values($rows)];
}
function ddbc_rate_limit(): void {
    if (!function_exists('apcu_inc') || !ini_get('apc.enabled')) return;
    $ip = isset($_SERVER['REMOTE_ADDR']) && is_string($_SERVER['REMOTE_ADDR']) ? sanitize_text_field(wp_unslash($_SERVER['REMOTE_ADDR'])) : '';
    if (!filter_var($ip, FILTER_VALIDATE_IP)) $ip = '';
    $key = 'ddbc:'.hash('sha256',get_current_blog_id().':'.$ip.':'.floor(time()/60));
    if (!apcu_add($key,1,75) && apcu_inc($key,1)>45) wp_send_json(['message'=>'Demasiadas consultas. Inténtalo de nuevo en un minuto.'],429);
}
/** Sanitize and validate raw lookup input before it reaches any catalog function. */
function ddbc_sanitize_lookup_input(string $value, int $max, bool $allow_url = false, bool $url_only = false): string {
    if (strlen($value)>$max || preg_match('/[\x00-\x1f\x7f]/',$value)) throw new InvalidArgumentException('Entrada inválida.');
    $value = trim($value);
    if ($value === '') return '';
    if ($url_only || ($allow_url && preg_match('~^https?://~i',$value))) {
        if (!preg_match('~^https?://~i',$value)) throw new InvalidArgumentException('Enlace de producto inválido.');
        $url = esc_url_raw($value, ['http','https']);
        if ($url === '' || ddbc_origin($url) === '') throw new InvalidArgumentException('Enlace de producto inválido.');
        return $url;
    }
    if (preg_match('~^(?:javascript|data|mailto|file|ftp):~i',$value) || str_starts_with($value,'//')) throw new InvalidArgumentException('Código o enlace inválido.');
    $clean = sanitize_text_field($value);
    // Never reinterpret a malformed barcode as another existing product code.
    if ($clean !== $value || (!ddbc_valid_code($clean) && !preg_match('/^[1-9]\d{0,18}$/D',$clean))) throw new InvalidArgumentException('Código o SKU inválido.');
    return $clean;
}
function ddbc_admin_search(): void {
    if (!current_user_can('edit_products') || !check_ajax_referer('ddbc_admin','nonce',false)) wp_send_json(['message'=>'No tienes permiso o la sesión ha caducado.'],403);
    ddbc_rate_limit();
    try {
        if (!isset($_GET['code'],$_GET['field']) || !is_string($_GET['code']) || !is_string($_GET['field'])) throw new InvalidArgumentException('Entrada inválida.');
        // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- ddbc_sanitize_lookup_input sanitizes as an HTTP URL or exact code and rejects invalid input.
        $code = ddbc_sanitize_lookup_input(wp_unslash($_GET['code']),512,true);
        $field = sanitize_key(wp_unslash($_GET['field']));
        if (!in_array($field,['auto','barcode','sku','id'],true) || $code==='') throw new InvalidArgumentException('Introduce un código válido.');
        wp_send_json(ddbc_find_admin($code,$field));
    } catch (InvalidArgumentException $e) {wp_send_json(['message'=>$e->getMessage()],400);}
    catch (Throwable $e) {wp_send_json(['message'=>'No se ha podido consultar el catálogo.'],500);}
}
function ddbc_public_lookup(): void {
    ddbc_rate_limit();
    try {
        if ((isset($_GET['url']) && !is_string($_GET['url'])) || (isset($_GET['code']) && !is_string($_GET['code']))) throw new InvalidArgumentException('Entrada inválida.');
        // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- The helper uses esc_url_raw and validates the HTTP(S) URL.
        $url = isset($_GET['url']) ? ddbc_sanitize_lookup_input(wp_unslash($_GET['url']),2048,true,true) : '';
        // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- The helper uses sanitize_text_field and validates the exact code.
        $code = $url!=='' ? $url : (isset($_GET['code']) ? ddbc_sanitize_lookup_input(wp_unslash($_GET['code']),64) : '');
        wp_send_json(ddbc_find_public($code,$url!==''));
    } catch (InvalidArgumentException $e) {wp_send_json(['message'=>$e->getMessage()],400);}
    catch (Throwable $e) {wp_send_json(['message'=>'No se ha podido consultar el catálogo.'],500);}
}
