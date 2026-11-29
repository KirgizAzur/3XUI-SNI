<?php
/**
 * Танчики Онлайн — сервер рекордов, лежит прямо в папке сайта.
 *
 * Ничего устанавливать не нужно: положите папку шаблона на любой хостинг с PHP,
 * и рекорды начнут сохраняться в scores.json рядом с этим файлом.
 *
 *   GET  api.php            -> {"scores": [...], "total": N}
 *   POST api.php            -> {"ok": true, "entry": {...}}
 *   GET  api.php?health=1   -> {"ok": true}
 *
 * Если PHP на хостинге нет или каталог недоступен для записи, игра продолжает
 * работать, но рекорды ведутся только локально (localStorage).
 */

declare(strict_types=1);

const TOP_N = 50;
const MAX_STORED = 500;
const COMPACT_TO = 200;
const MAX_BODY = 4096;
const MAX_SCORE = 10000000;
const MAX_LEVEL = 99;
const MAX_NAME = 16;

$DATA_FILE = __DIR__ . '/scores.json';
$LOCK_FILE = __DIR__ . '/.scores.lock';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

/**
 * Единый формат ответа и выход.
 */
function respond(int $code, array $payload): void
{
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Ник: схлопнуть пробелы, обрезать до 16 символов UTF-8, пустой -> «Игрок».
 */
function norm_name($raw): string
{
    if (!is_string($raw)) {
        return 'Игрок';
    }
    $name = trim(preg_replace('/\s+/u', ' ', $raw) ?? '');
    if (preg_match('/^.{0,' . MAX_NAME . '}/u', $name, $m)) {
        $name = $m[0];
    }
    return $name === '' ? 'Игрок' : $name;
}

function norm_score($raw): int
{
    $score = is_numeric($raw) ? (int) $raw : 0;
    return max(0, min($score, MAX_SCORE));
}

function norm_level($raw): int
{
    $level = is_numeric($raw) ? (int) $raw : 1;
    return max(1, min($level, MAX_LEVEL));
}

/**
 * Отсортировать записи по очкам (и дате при равенстве).
 */
function sort_rows(array $rows): array
{
    usort($rows, static function (array $a, array $b): int {
        return ($b['score'] <=> $a['score']) ?: strcmp($a['date'], $b['date']);
    });
    return $rows;
}

/**
 * Оставить по одной записи на ник (лучший результат) и убрать анонимных.
 */
function best_by_name(array $rows): array
{
    $best = [];
    foreach ($rows as $row) {
        if ($row['name'] === 'Игрок') {
            continue;   // результаты без никнейма в таблицу не попадают
        }
        $key = $row['name'];
        if (!isset($best[$key]) || $row['score'] > $best[$key]['score']) {
            $best[$key] = $row;
        }
    }
    return sort_rows(array_values($best));
}

/**
 * Прочитать, нормализовать и свернуть записи: один ник — один лучший результат.
 */
function read_scores(string $file): array
{
    if (!is_file($file)) {
        return [];
    }
    $raw = @file_get_contents($file);
    if ($raw === false || $raw === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        return [];
    }
    $rows = [];
    foreach ($data as $item) {
        if (!is_array($item)) {
            continue;
        }
        $rows[] = [
            'name' => norm_name($item['name'] ?? ''),
            'score' => norm_score($item['score'] ?? 0),
            'level' => norm_level($item['level'] ?? 1),
            'date' => is_string($item['date'] ?? null) ? substr($item['date'], 0, 16) : '',
        ];
    }
    return best_by_name($rows);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    if (isset($_GET['health'])) {
        $rows = read_scores($DATA_FILE);
        $user = '';
        if (function_exists('posix_geteuid') && function_exists('posix_getpwuid')) {
            $pw = @posix_getpwuid(posix_geteuid());
            if (is_array($pw) && isset($pw['name'])) {
                $user = (string) $pw['name'];
            }
        }
        respond(200, [
            'ok' => true,
            'writable' => is_writable(__DIR__),
            'stored' => count($rows),
            'user' => $user,
            'dir' => __DIR__,
            'file' => is_file($DATA_FILE),
            'file_writable' => is_file($DATA_FILE) ? is_writable($DATA_FILE) : null,
        ]);
    }
    $rows = read_scores($DATA_FILE);
    respond(200, ['scores' => array_slice($rows, 0, TOP_N), 'total' => count($rows)]);
}

if ($method !== 'POST') {
    respond(405, ['error' => 'method not allowed']);
}

$rawBody = file_get_contents('php://input');
if ($rawBody === false || strlen($rawBody) === 0) {
    respond(400, ['error' => 'empty body']);
}
if (strlen($rawBody) > MAX_BODY) {
    respond(400, ['error' => 'body too large']);
}

$data = json_decode($rawBody, true);
if (!is_array($data)) {
    respond(400, ['error' => 'bad json']);
}

$name = norm_name($data['name'] ?? '');
if ($name === 'Игрок') {
    // Без никнейма результат в таблицу не попадает.
    respond(200, ['ok' => true, 'skipped' => 'anonymous']);
}

$entry = [
    'name' => $name,
    'score' => norm_score($data['score'] ?? 0),
    'level' => norm_level($data['level'] ?? 1),
    'date' => date('d.m.Y'),
];

if (!is_writable(__DIR__)) {
    respond(500, ['error' => 'data dir not writable']);
}

$lock = @fopen($LOCK_FILE, 'c');
if ($lock === false) {
    respond(500, ['error' => 'lock failed']);
}
if (!flock($lock, LOCK_EX)) {
    fclose($lock);
    respond(500, ['error' => 'lock failed']);
}

$rows = read_scores($DATA_FILE);
$found = false;
foreach ($rows as $i => $row) {
    if ($row['name'] === $entry['name']) {
        $found = true;
        if ($entry['score'] > $row['score']) {
            $rows[$i] = $entry;   // новый личный рекорд — обновляем запись
        }
        // результат хуже — оставляем прежний рекорд
        break;
    }
}
if (!$found) {
    $rows[] = $entry;
}
$rows = best_by_name($rows);
if (count($rows) > MAX_STORED) {
    $rows = array_slice($rows, 0, COMPACT_TO);
}

$stored = $entry;
foreach ($rows as $row) {
    if ($row['name'] === $entry['name']) {
        $stored = $row;
        break;
    }
}

$json = json_encode($rows, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
$written = ($json !== false) ? @file_put_contents($DATA_FILE, $json . "\n", LOCK_EX) : false;

flock($lock, LOCK_UN);
fclose($lock);

if ($written === false) {
    respond(500, ['error' => 'write failed']);
}

respond(200, ['ok' => true, 'entry' => $stored]);
