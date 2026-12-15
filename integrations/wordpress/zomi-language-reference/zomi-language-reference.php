<?php
/**
 * Plugin Name: Zomi Language Reference
 * Description: Displays a bilingual reference example with transparent review status.
 * Version: 1.1.1
 */
if (!defined('ABSPATH')) { exit; }
function zlr_identity_data() {
    $fallback = array('source' => 'I love my language and my people.', 'reference' => 'Ka pau leh ka mite ka it hi.');
    if (!defined('ZLR_REFERENCE_API') || !is_string(ZLR_REFERENCE_API) || wp_parse_url(ZLR_REFERENCE_API, PHP_URL_SCHEME) !== 'https') { return $fallback; }
    $key = 'zlr_' . md5(ZLR_REFERENCE_API);
    $cached = get_transient($key);
    if (is_array($cached) && is_string($cached['source'] ?? null) && is_string($cached['reference'] ?? null) && trim($cached['source']) !== '' && trim($cached['reference']) !== '') { return $cached; }
    $response = wp_safe_remote_get(ZLR_REFERENCE_API, array('timeout' => 3, 'redirection' => 0, 'limit_response_size' => 8192));
    if (is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200) { set_transient($key, $fallback, 60); return $fallback; }
    $data = json_decode(wp_remote_retrieve_body($response), true);
    if (!is_array($data) || ($data['id'] ?? '') !== 'zomi-identity-en-001' || ($data['language'] ?? '') !== 'Zomi' || ($data['review_status'] ?? '') !== 'needs_human_review' || ($data['training_enabled'] ?? null) !== false || !is_string($data['source'] ?? null) || !is_string($data['reference'] ?? null) || trim($data['source']) === '' || trim($data['reference']) === '') { return $fallback; }
    $result = array('source' => $data['source'], 'reference' => $data['reference']);
    set_transient($key, $result, 300);
    return $result;
}
function zlr_identity_shortcode() {
    $data = zlr_identity_data();
    return '<section class="zlr-reference"><h3>' . esc_html('Zomi translation example') . '</h3><p lang="en">' . esc_html($data['source']) . '</p><p lang="ctd">' . esc_html($data['reference']) . '</p><small>' . esc_html('Reference example — pending human review; not live model output.') . '</small></section>';
}
add_shortcode('zomi_identity_reference', 'zlr_identity_shortcode');
