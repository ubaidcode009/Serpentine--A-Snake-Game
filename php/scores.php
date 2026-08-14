<?php
/**
 * Serpentine Score API
 *
 * GET  /php/scores.php          → returns top-10 scores as JSON
 * POST /php/scores.php          → body: {name, score, difficulty} → saves & returns top-10
 *
 * Storage strategy:
 *   1. MySQL (preferred) — auto-creates 'serpentine' database table if absent
 *   2. JSON flat file    — falls back to data/scores.json when MySQL is unavailable
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

// Handle CORS preflight
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ── Configuration ──────────────────────────────────────────────────────────────

define('DB_HOST', 'localhost');
define('DB_NAME', 'serpentine');
define('DB_USER', 'root');
define('DB_PASS', '');           // Default XAMPP password is empty

// JSON fallback file lives in /data/ (one level above /php/)
$DATA_DIR   = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data';
$SCORE_FILE = $DATA_DIR . DIRECTORY_SEPARATOR . 'scores.json';

// ── Database Connection (optional) ────────────────────────────────────────────

/** @var PDO|null $pdo */
$pdo = null;

try {
    $pdo = new PDO(
        sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', DB_HOST, DB_NAME),
        DB_USER,
        DB_PASS,
        [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_TIMEOUT            => 2,
        ]
    );

    // Auto-create table if it doesn't exist yet
    $pdo->exec('
        CREATE TABLE IF NOT EXISTS `scores` (
            `id`          INT UNSIGNED    AUTO_INCREMENT PRIMARY KEY,
            `name`        VARCHAR(20)     NOT NULL,
            `score`       INT UNSIGNED    NOT NULL,
            `difficulty`  ENUM("easy","normal","hard") NOT NULL DEFAULT "normal",
            `created_at`  TIMESTAMP       DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_score` (`score` DESC)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ');
} catch (PDOException $e) {
    // MySQL unavailable — fall through to JSON storage
    $pdo = null;
}

// ── Storage Helpers ────────────────────────────────────────────────────────────

function readJson(string $file): array
{
    if (!file_exists($file)) {
        return [];
    }
    $raw = @file_get_contents($file);
    return $raw ? (json_decode($raw, true) ?? []) : [];
}

function writeJson(string $dir, string $file, array $data): void
{
    if (!is_dir($dir)) {
        mkdir($dir, 0755, true);
    }
    file_put_contents(
        $file,
        json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE),
        LOCK_EX
    );
}

function getTopScores(?PDO $pdo, string $file, int $limit = 10): array
{
    if ($pdo !== null) {
        $stmt = $pdo->prepare(
            'SELECT `name`, `score`, `difficulty`
               FROM `scores`
           ORDER BY `score` DESC
              LIMIT ?'
        );
        $stmt->execute([$limit]);
        return $stmt->fetchAll();
    }

    $all = readJson($file);
    return array_slice($all, 0, $limit);
}

function insertScore(
    ?PDO $pdo,
    string $dir,
    string $file,
    string $name,
    int    $score,
    string $difficulty
): void {
    if ($pdo !== null) {
        $stmt = $pdo->prepare(
            'INSERT INTO `scores` (`name`, `score`, `difficulty`) VALUES (?, ?, ?)'
        );
        $stmt->execute([$name, $score, $difficulty]);
        return;
    }

    // JSON fallback
    $all   = readJson($file);
    $all[] = ['name' => $name, 'score' => $score, 'difficulty' => $difficulty];
    usort($all, static fn($a, $b) => $b['score'] - $a['score']);
    $all = array_slice($all, 0, 500); // keep top 500
    writeJson($dir, $file, $all);
}

// ── Input Sanitizers ──────────────────────────────────────────────────────────

function sanitizeName(string $raw): string
{
    // Allow letters (any language), digits, spaces, hyphens, underscores, dots
    $clean = preg_replace('/[^\p{L}\p{N} \-_\.]/u', '', $raw);
    $clean = trim($clean);
    return mb_substr($clean, 0, 20) ?: 'Anonymous';
}

function sanitizeDifficulty(string $raw): string
{
    return in_array($raw, ['easy', 'normal', 'hard'], true) ? $raw : 'normal';
}

// ── Request Router ────────────────────────────────────────────────────────────

$method = $_SERVER['REQUEST_METHOD'];

// ── GET — return leaderboard ──────────────────────────────────────────────────
if ($method === 'GET') {
    $scores = getTopScores($pdo, $SCORE_FILE);
    echo json_encode([
        'success' => true,
        'scores'  => $scores,
        'storage' => $pdo !== null ? 'mysql' : 'json',
    ]);
    exit;
}

// ── POST — submit a new score ─────────────────────────────────────────────────
if ($method === 'POST') {
    $raw   = file_get_contents('php://input');
    $input = json_decode($raw, true);

    if (!is_array($input)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Invalid JSON body']);
        exit;
    }

    $name       = sanitizeName((string)($input['name']       ?? ''));
    $score      = max(0, (int)($input['score']     ?? 0));
    $difficulty = sanitizeDifficulty((string)($input['difficulty'] ?? 'normal'));

    if ($score <= 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Score must be a positive integer']);
        exit;
    }

    try {
        insertScore($pdo, $DATA_DIR, $SCORE_FILE, $name, $score, $difficulty);
        $scores = getTopScores($pdo, $SCORE_FILE);
        echo json_encode(['success' => true, 'scores' => $scores]);
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'Failed to save score']);
    }
    exit;
}

// ── Other methods ─────────────────────────────────────────────────────────────
http_response_code(405);
echo json_encode(['success' => false, 'error' => 'Method not allowed']);
