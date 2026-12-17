<?php
// request_lib.php - De onde vem a requisição (direta, proxy ou túnel) e limite de tentativas

require_once __DIR__ . '/config.php';

const KWX_ATTEMPTS_MAX = 5;
const KWX_ATTEMPTS_WINDOW = 900; // 15 minutos

/** Valid IP without the IPv4-mapped prefix (::ffff:127.0.0.1), or '' when it isn't an IP. */
function kwx_norm_ip($ip) {
    $ip = trim((string)$ip, " \t[]\"");
    if (stripos($ip, '::ffff:') === 0 && strpos($ip, '.') !== false) $ip = substr($ip, 7);
    // IPv4 with port, sent by some proxies
    if (preg_match('/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/', $ip, $m)) $ip = $m[1];
    return filter_var($ip, FILTER_VALIDATE_IP) ? $ip : '';
}

function kwx_is_loopback($ip) {
    return $ip === '::1' || strpos($ip, '127.') === 0;
}

/** Loopback (Tailscale Serve, cloudflared, ngrok...) or an address listed in TRUSTED_PROXIES (.env, comma separated). */
function kwx_is_trusted_proxy($ip) {
    global $env;
    if ($ip === '') return false;
    if (kwx_is_loopback($ip)) return true;
    $list = array_map('kwx_norm_ip', explode(',', (string)($env['TRUSTED_PROXIES'] ?? '')));
    return in_array($ip, $list, true);
}

/**
 * Address of who is really accessing. X-Forwarded-For only counts when the connection comes from a
 * trusted proxy, and is read from right to left: what is on the left may have been typed by the visitor.
 */
function kwx_client_ip() {
    $remote = kwx_norm_ip($_SERVER['REMOTE_ADDR'] ?? '');
    if (!kwx_is_trusted_proxy($remote)) return $remote;
    foreach (array_reverse(explode(',', (string)($_SERVER['HTTP_X_FORWARDED_FOR'] ?? ''))) as $hop) {
        $ip = kwx_norm_ip($hop);
        if ($ip === '') break;
        if (!kwx_is_trusted_proxy($ip)) return $ip;
    }
    return $remote;
}

/**
 * True only for someone using the browser on the server itself: loopback connection, no sign of a
 * proxy or tunnel, and a local address in the Host (a tunnel or a malicious domain has its own name there).
 */
function kwx_is_local_request() {
    if (!kwx_is_loopback(kwx_norm_ip($_SERVER['REMOTE_ADDR'] ?? ''))) return false;
    foreach (['HTTP_X_FORWARDED_FOR', 'HTTP_X_FORWARDED_HOST', 'HTTP_X_FORWARDED_PROTO', 'HTTP_FORWARDED',
              'HTTP_X_REAL_IP', 'HTTP_VIA', 'HTTP_CF_CONNECTING_IP', 'HTTP_TAILSCALE_USER_LOGIN'] as $h) {
        if (!empty($_SERVER[$h])) return false;
    }
    $host = strtolower(preg_replace('/:\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? '')));
    return in_array($host, ['localhost', '127.0.0.1', '[::1]'], true);
}

/** Key for the attempts limit. One IPv6 connection owns a whole /64, so it counts as one. */
function kwx_attempts_key($scope = '') {
    $ip = kwx_client_ip();
    if (strpos($ip, ':') !== false) {
        $ip = inet_ntop(substr(inet_pton($ip), 0, 8) . str_repeat("\0", 8)) . '/64';
    }
    return $scope . ($ip === '' ? 'unknown' : $ip);
}

/** Runs $fn on the attempts list with the file locked, dropping the expired ones. */
function kwx_attempts_update($fn) {
    $fp = @fopen(kwx_data_dir() . '/login_attempts.json', 'c+');
    if (!$fp) return $fn([])[0];
    flock($fp, LOCK_EX);
    $all = json_decode((string)stream_get_contents($fp), true);
    $list = [];
    foreach (is_array($all) ? $all : [] as $k => $times) {
        $times = array_values(array_filter((array)$times, fn($t) => $t > time() - KWX_ATTEMPTS_WINDOW));
        if ($times) $list[$k] = $times;
    }
    [$result, $list] = $fn($list);
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode((object)$list));
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    return $result;
}

/**
 * Counts one attempt and tells whether it may go on. It is counted before checking the password,
 * so many requests at the same time don't get past the limit.
 */
function kwx_attempt_allowed($key) {
    return kwx_attempts_update(function ($list) use ($key) {
        if (count($list[$key] ?? []) >= KWX_ATTEMPTS_MAX) return [false, $list];
        $list[$key][] = time();
        return [true, $list];
    });
}

function kwx_attempts_clear($key) {
    kwx_attempts_update(function ($list) use ($key) {
        unset($list[$key]);
        return [true, $list];
    });
}
