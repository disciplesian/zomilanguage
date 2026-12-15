<?php
define('ABSPATH', __DIR__);
define('ZLR_REFERENCE_API', 'https://example.com/api/zomi-reference');
$GLOBALS['cache'] = false;
$GLOBALS['calls'] = 0;
$GLOBALS['response'] = array('code'=>503,'body'=>'');
function wp_parse_url($u,$p){return parse_url($u,$p);}
function get_transient($k){return $GLOBALS['cache'];}
function set_transient($k,$v,$ttl){$GLOBALS['cache']=$v;}
function wp_safe_remote_get($u,$args){$GLOBALS['calls']++;return $GLOBALS['response'];}
function is_wp_error($r){return false;}
function wp_remote_retrieve_response_code($r){return $r['code'];}
function wp_remote_retrieve_body($r){return $r['body'];}
function esc_html($s){return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');}
function add_shortcode($n,$f){}
function check($ok){if(!$ok){throw new RuntimeException('Reference check failed');}}
require __DIR__.'/../integrations/wordpress/zomi-language-reference/zomi-language-reference.php';
check(zlr_identity_data()['reference']==='Ka pau leh ka mite ka it hi.');
zlr_identity_data();
check($GLOBALS['calls']===1);
$GLOBALS['cache']=array('source'=>null);
$GLOBALS['response']=array('code'=>200,'body'=>json_encode(array('id'=>'zomi-identity-en-001','language'=>'Zomi','review_status'=>'approved','approval'=>array('reviewer'=>'Sianpu','score'=>20),'training_enabled'=>false,'source'=>'<script>','reference'=>'Example')));
check(strpos(zlr_identity_shortcode(),'&lt;script&gt;')===false);
check(strpos(zlr_identity_shortcode(),'approved by Sianpu (20/20)')!==false);
check(zlr_identity_data()['reference']==='Ka pau leh ka mite ka it hi.');
$GLOBALS['cache']=false;
$GLOBALS['response']['body']='{}';
check(zlr_identity_data()['reference']==='Ka pau leh ka mite ka it hi.');
echo "Reference checks passed\n";
