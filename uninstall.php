<?php
if (!defined('WP_UNINSTALL_PLUGIN')) exit;
// Remove only plugin preferences; never modify products or barcode data.
if (is_multisite()) {
    $offset=0;
    do {
        $ids=get_sites(['fields'=>'ids','number'=>100,'offset'=>$offset,'orderby'=>'id','order'=>'ASC']);
        foreach ($ids as $id) {switch_to_blog((int)$id);delete_option('ddbc_settings');restore_current_blog();}
        $offset+=count($ids);
    } while (count($ids)===100);
} else {delete_option('ddbc_settings');}
