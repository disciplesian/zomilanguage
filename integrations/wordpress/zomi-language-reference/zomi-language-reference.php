<?php
/**
 * Plugin Name: Zomi Language Reference
 * Description: Displays a bilingual reference example with transparent review status.
 * Version: 1.0.0
 */
if (!defined('ABSPATH')) { exit; }
function zlr_identity_shortcode() {
    $data = array('source' => 'I love my language and my people.', 'reference' => 'Ka pau leh ka mite ka it hi.');
    return '<section class="zlr-reference"><h3>' . esc_html('Zomi translation example') . '</h3><p lang="en">' . esc_html($data['source']) . '</p><p lang="ctd">' . esc_html($data['reference']) . '</p><small>' . esc_html('Reference example — pending human review; not live model output.') . '</small></section>';
}
add_shortcode('zomi_identity_reference', 'zlr_identity_shortcode');
