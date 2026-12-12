<?php
// nginx auth_request target for media downloads (see docker/nginx/default.conf).
// 204 = the request carries a valid login session, 401 = it does not.
//
// Called for every media request (each Range chunk, every grid thumbnail), so it is kept
// deliberately small: the session is opened read-only and closed immediately (no lock held,
// concurrent requests never queue behind each other) and no session cookie is ever sent.

// Must match lib/session.php: sessions live 24h, and the default 24 minute gc_maxlifetime
// would let this script's garbage collection delete valid sessions.
ini_set('session.gc_maxlifetime', '86400');
ini_set('session.gc_probability', '0');

session_start(['read_and_close' => true]);

$userId = (int)($_SESSION['user_id'] ?? 0);
if ($userId <= 0) {
    http_response_code(401);
    exit;
}

// The account must still exist (a deleted user's 24h session must stop working)
try {
    $db = new SQLite3(__DIR__ . '/../../db/users.db', SQLITE3_OPEN_READONLY);
    $db->busyTimeout(2000);
    $stmt = $db->prepare('SELECT 1 FROM users WHERE id = :id');
    $stmt->bindValue(':id', $userId, SQLITE3_INTEGER);
    $exists = (bool)$stmt->execute()->fetchArray();
    $db->close();
} catch (Throwable $e) {
    $exists = false; // fail closed
}

http_response_code($exists ? 204 : 401);
