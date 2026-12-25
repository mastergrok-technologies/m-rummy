<?php
// Local PHP development server only. Apache/LiteSpeed uses .htaccess instead.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($path === '/__responsive-test' && getenv('RUMMY_DEV') === '1') {
    readfile(__DIR__ . '/../test/responsive.html'); return true;
}
if (preg_match('#^/api/([a-z]+)$#', $path, $matches)) {
    $_GET['route'] = $matches[1]; require __DIR__ . '/api.php'; return true;
}
if ($path === '/admin') { readfile(__DIR__ . '/admin.html'); return true; }
if ($path === '/') { readfile(__DIR__ . '/index.html'); return true; }
// UI modules and source artwork are shipped static files. Restrict the path and
// extension rather than letting the development server expose arbitrary files.
if (preg_match('#^/(?:(?:ui|app|voice)/(?:[a-z0-9-]+/)*[a-z0-9-]+\.js|assets/figma/(?:[a-z0-9-]+/)*[a-z0-9-]+\.(?:png|svg)|fonts/[a-z0-9-]+\.woff2|styles/[a-z0-9-]+\.css)$#D', $path)
    && is_file(__DIR__ . $path)
    && str_starts_with(realpath(__DIR__ . $path), __DIR__ . '/')) return false;
if (in_array($path, ['/index.html', '/admin.html', '/admin.js', '/admin.css', '/app.js', '/board-state.js', '/voice.js', '/sound.js', '/tutorial.js', '/design-system.css', '/favicon.svg', '/manifest.webmanifest', '/sw.js', '/offline.html', '/offline.js', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'], true)) return false;
http_response_code(404); header('Content-Type: application/json'); echo '{"error":"Not found."}';
