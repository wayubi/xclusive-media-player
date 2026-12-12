<?php

// Errors go to the log (container stderr), never into the response
ini_set('display_errors', '0');
ini_set('log_errors', '1');

$sessionLifetime = 86400;
ini_set('session.gc_maxlifetime', $sessionLifetime);
session_set_cookie_params([
    'lifetime' => $sessionLifetime,
    'path' => '/',
    'domain' => '',
    // TLS is terminated at the reverse proxy, so also honour X-Forwarded-Proto
    'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https',
    'httponly' => true,
    'samesite' => 'Strict'
]);
session_start();

if (!empty($_SESSION['user_id'])) {
    require_once __DIR__ . '/UserDatabase.php';
    $userDb = new UserDatabase();
    $user = $userDb->getUser((int)$_SESSION['user_id']);
    if ($user === null) {
        // Account was deleted: drop the login instead of falling back to a default role
        unset($_SESSION['user_id'], $_SESSION['username'], $_SESSION['user_role']);
    } else {
        $_SESSION['user_role'] = $user['role'] ?? 'user';
    }
}
