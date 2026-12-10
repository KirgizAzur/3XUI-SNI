<?php
/**
 * Танчики Онлайн — сервер рекордов, лежит прямо в папке сайта.
 *
 * Ничего устанавливать не нужно: положите папку шаблона на любой хостинг с PHP,
 * и рекорды начнут сохраняться в scores.json рядом с этим файлом.
 *
 *   GET  api.php?start=1    -> {"ok": true, "token": "...", "ttl": 10800}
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
const MAX_LEVEL = 100;      // уровней в игре ровно столько
const MAX_NAME = 16;

/*
 * Проверка результата.
 *
 * Партия целиком считается в браузере, поэтому сервер не может пересчитать её
 * по шагам. Зато он знает время, прошедшее с выдачи игровой сессии (токена),
 * и темп игры: сколько врагов на уровне, как часто они появляются и сколько
 * очков дают. Результат, который за это время физически не набрать, отклоняется.
 *
 * Нижняя граница берётся не «на глаз», а из самого темпа спавна: враг не может
 * появиться чаще, чем раз в spawnGap, а между уровнями есть пауза 1.3 с. Значит,
 * пройти уровень быстрее, чем в нём спавнятся танки, нельзя — ни честной игре,
 * ни скрипту. До 100-го уровня набегает около часа, и ровно столько же времени
 * придётся выждать тому, кто захочет нарисовать себе рекорд из консоли.
 *
 * Значения дублируют LEVELS из assets/game.js. Если там поменяются количество
 * врагов, интервал спавна или награда за босса, поправьте level_enemies(),
 * level_spawn_gap() и level_max_score().
 */
const LEVEL_COUNT = 100;
const SESSION_TTL = 10800;          // 3 часа: дольше одна партия не идёт
const MIN_SESSION = 6;              // раньше этого результат принимать нельзя
const MAX_POINTS_PER_SECOND = 150;  // потолок очков в секунду (спавн не чаще 1.33/с)
const TIME_SLACK = 5.0;             // запас на сеть и дрожание часов, секунд

$DATA_FILE = __DIR__ . '/scores.json';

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

/* ---------- Сессии и подпись ---------- */

function b64url_encode(string $raw): string
{
    return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
}

function b64url_decode(string $text): ?string
{
    $pad = strlen($text) % 4;
    if ($pad > 0) {
        $text .= str_repeat('=', 4 - $pad);
    }
    $raw = base64_decode(strtr($text, '-_', '+/'), true);
    return $raw === false ? null : $raw;
}

/**
 * Где искать секретный ключ подписи: [файл, формат].
 *
 * Основное место — системный tmp, вне каталога сайта. Ключ в папке сайта опасен:
 * если веб-сервер выполняет только api.php, а остальные файлы отдаёт как статику
 * (или у .php вообще нет обработчика), ключ можно скачать и подделать токен со
 * старым временем старта. Запасное место — рядом с api.php: на части хостингов
 * tmp закрыт, а каталог сайта доступен на запись (случай «chmod 666 scores.json»),
 * и без ключа общие рекорды перестали бы работать совсем.
 */
function key_files(string $dir): array
{
    return [
        [sys_get_temp_dir() . '/tankcity-' . substr(sha1(__FILE__ . '|' . $dir), 0, 16) . '.key', 'text'],
        [$dir . '/scores.key.php', 'php'],
    ];
}

/**
 * Можно ли доверять файлу ключа. В общем tmp на shared-хостинге чужой
 * пользователь может заранее создать файл с предсказуемым именем и подсунуть
 * свой ключ — тогда он подпишет токен со старым временем старта. Поэтому
 * принимаем только обычный файл (не ссылку) с правами без доступа для других
 * и принадлежащий пользователю PHP. На Windows права так не проверить, там
 * проверка пропускается.
 */
function key_is_trusted(string $file): bool
{
    if (is_link($file)) {
        return false;
    }
    if (DIRECTORY_SEPARATOR !== '/') {
        return true;
    }
    $mode = @fileperms($file);
    if ($mode !== false && ($mode & 0077) !== 0) {
        return false;
    }
    if (function_exists('posix_geteuid')) {
        $owner = @fileowner($file);
        if ($owner !== false && $owner !== posix_geteuid()) {
            return false;
        }
    }
    return true;
}

/**
 * Секретный ключ подписи. Файл создаётся при первом запуске и больше не
 * меняется: по нему проверяются все выданные игровые сессии.
 */
function secret_key(string $dir): ?string
{
    $files = key_files($dir);
    foreach ($files as $candidate) {
        if (!is_file($candidate[0]) || !key_is_trusted($candidate[0])) {
            continue;
        }
        $raw = $candidate[1] === 'php' ? @include $candidate[0] : @file_get_contents($candidate[0]);
        $key = is_string($raw) ? trim($raw) : '';
        if (preg_match('/^[0-9a-f]{64}$/', $key)) {
            return $key;
        }
    }
    try {
        $key = bin2hex(random_bytes(32));
    } catch (Throwable $e) {
        return null;
    }
    foreach ($files as $candidate) {
        $body = $candidate[1] === 'php'
            ? "<?php\n"
                . "// Ключ подписи игровых сессий. Не удаляйте: без него новые рекорды не примутся.\n"
                . "// Расширение .php — чтобы сервер не отдавал файл как текст.\n"
                . "return '" . $key . "';\n"
            : $key . "\n";
        // Не полагаемся на is_writable(): на части хостингов и в Windows она
        // врёт. Пробуем записать и смотрим на результат.
        if (@file_put_contents($candidate[0], $body, LOCK_EX) === false) {
            continue;
        }
        @chmod($candidate[0], 0600);
        return $key;
    }
    return null;
}

/**
 * Можно ли писать в файл (или создать его). is_writable() не везде правдива,
 * поэтому дополнительно пробуем открыть файл на запись.
 */
function can_write_file(string $file): bool
{
    if (is_writable($file)) {
        return true;
    }
    $fp = @fopen($file, 'ab');
    if ($fp === false) {
        return false;
    }
    fclose($fp);
    return true;
}

/**
 * Можно ли создавать файлы в каталоге: пробуем создать и сразу удалить пустой.
 */
function can_write_dir(string $dir): bool
{
    if (is_writable($dir)) {
        return true;
    }
    try {
        $probe = $dir . '/.write-check-' . bin2hex(random_bytes(4));
    } catch (Throwable $e) {
        return false;
    }
    if (@file_put_contents($probe, '') === false) {
        return false;
    }
    @unlink($probe);
    return true;
}

/**
 * Токен начала партии: время выдачи и случайный nonce под HMAC.
 */
function make_token(string $key, int $issued): string
{
    try {
        $nonce = bin2hex(random_bytes(8));
    } catch (Throwable $e) {
        $nonce = substr(hash('sha256', uniqid((string) mt_rand(), true)), 0, 16);
    }
    $payload = $issued . '.' . $nonce;
    $sig = hash_hmac('sha256', $payload, $key, true);
    return b64url_encode($payload) . '.' . b64url_encode($sig);
}

/**
 * Время выдачи токена или null, если подпись не сходится.
 */
function token_issued(string $token, string $key): ?int
{
    $parts = explode('.', $token);
    if (count($parts) !== 2) {
        return null;
    }
    $payload = b64url_decode($parts[0]);
    $sig = b64url_decode($parts[1]);
    if ($payload === null || $sig === null || $sig === '') {
        return null;
    }
    if (!hash_equals(hash_hmac('sha256', $payload, $key, true), $sig)) {
        return null;
    }
    $bits = explode('.', $payload);
    if (count($bits) !== 2 || !preg_match('/^\d{1,10}$/', $bits[0]) || !preg_match('/^[0-9a-f]{16}$/', $bits[1])) {
        return null;
    }
    return (int) $bits[0];
}

/* ---------- Экономика уровней (зеркало LEVELS из game.js) ---------- */

function boss_level(int $index): bool
{
    return (($index + 1) % 10) === 0;
}

function level_enemies(int $index): int
{
    $t = $index / (LEVEL_COUNT - 1);
    $total = 9 + (int) round($t * 31);
    return boss_level($index) ? max(3, $total - 1) : $total;
}

function level_max_score(int $index): int
{
    return level_enemies($index) * 100 + (boss_level($index) ? 500 : 0);
}

/**
 * Интервал спавна врагов на уровне, секунды (1.8 на первом … 0.75 на сотом).
 */
function level_spawn_gap(int $index): float
{
    $t = $index / (LEVEL_COUNT - 1);
    return 1.8 - $t * 1.05;
}

/**
 * Минимальное время, за которое уровень можно пройти: первый враг появляется
 * через 0.8 с, каждый следующий — не чаще раза в spawnGap. Раньше этого
 * уровня физически не закончить, как ни стреляй.
 */
function level_min_seconds(int $index): float
{
    return 0.8 + max(0, level_enemies($index) - 1) * level_spawn_gap($index);
}

/**
 * Сколько секунд минимум нужно, чтобы дойти до уровня $level и набрать на нём
 * $score: время спавна всех пройденных уровней, паузы между уровнями (1.3 с)
 * и время появления убитых на текущем уровне врагов.
 */
function min_elapsed_for(int $level, int $score): float
{
    $limits = score_limits();
    $base = $limits[$level][0];
    $kills = (int) round(($score - $base) / 100);
    if ($kills < 0) {
        $kills = 0;
    }
    $required = 1.3 * ($level - 1);
    for ($i = 0; $i < $level - 1; $i++) {
        $required += level_min_seconds($i);
    }
    if ($kills > 0) {
        $required += 0.8 + ($kills - 1) * level_spawn_gap($level - 1);
    }
    return $required;
}

/**
 * Для каждого уровня (1..100): допустимый коридор очков [минимум, максимум].
 * Минимум — все враги пройденных уровней, максимум — плюс все враги текущего.
 */
function score_limits(): array
{
    static $limits = null;
    if ($limits !== null) {
        return $limits;
    }
    $limits = [];
    $prev = 0;
    for ($i = 0; $i < LEVEL_COUNT; $i++) {
        $max = level_max_score($i);
        $limits[$i + 1] = [$prev, $prev + $max];
        $prev += $max;
    }
    return $limits;
}

/**
 * Причина отказа или null, если результат правдоподобен.
 */
function result_problem(int $score, int $level, int $elapsed): ?string
{
    if ($elapsed < MIN_SESSION) {
        return 'too fast';
    }
    if ($elapsed > SESSION_TTL) {
        return 'session expired';
    }
    if ($score <= 0) {
        return 'no points';
    }
    if ($score % 100 !== 0) {
        return 'bad step';
    }
    $limits = score_limits();
    $range = $limits[$level];
    if ($score < $range[0] || $score > $range[1]) {
        return 'score does not match level';
    }
    // Главная проверка: столько уровней и очков нельзя набрать быстрее, чем
    // в игре успевают появляться враги. Небольшой запас — на сеть и часы.
    if ($elapsed + TIME_SLACK < min_elapsed_for($level, $score)) {
        return 'too fast for claimed progress';
    }
    if ($score > $elapsed * MAX_POINTS_PER_SECOND) {
        return 'score too high';
    }
    return null;
}

/* ---------- Таблица ---------- */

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
 * Разобрать содержимое scores.json: нормализовать, свернуть по нику.
 */
function parse_scores($raw): array
{
    if (!is_string($raw) || $raw === '') {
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

/**
 * Прочитать, нормализовать и свернуть записи: один ник — один лучший результат.
 * Чтение идёт под разделяемой блокировкой, чтобы не поймать файл в момент
 * перезаписи (иначе таблица на секунду могла оказаться пустой).
 */
function read_scores(string $file): array
{
    if (!is_file($file)) {
        return [];
    }
    $fp = @fopen($file, 'rb');
    if ($fp === false) {
        return [];
    }
    if (flock($fp, LOCK_SH)) {
        $raw = stream_get_contents($fp);
        flock($fp, LOCK_UN);
    } else {
        $raw = stream_get_contents($fp);
    }
    fclose($fp);
    return parse_scores($raw);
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
            'writable' => can_write_dir(__DIR__) || (is_file($DATA_FILE) && can_write_file($DATA_FILE)),
            'stored' => count($rows),
            'user' => $user,
            'dir' => __DIR__,
            'file' => is_file($DATA_FILE),
            'file_writable' => is_file($DATA_FILE) ? can_write_file($DATA_FILE) : null,
        ]);
    }

    // Начало партии: выдаём подписанное время старта. Без него результат не примут.
    if (isset($_GET['start'])) {
        $key = secret_key(__DIR__);
        if ($key === null) {
            respond(503, ['ok' => false, 'error' => 'storage not writable']);
        }
        $issued = time();
        respond(200, [
            'ok' => true,
            'token' => make_token($key, $issued),
            'ttl' => SESSION_TTL,
            'now' => $issued,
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

$score = norm_score($data['score'] ?? 0);
$level = norm_level($data['level'] ?? 1);

if ($score <= 0) {
    // Ноль очков — не результат: в таблицу такие партии не пишем.
    respond(200, ['ok' => true, 'skipped' => 'empty']);
}

$key = secret_key(__DIR__);
if ($key === null) {
    respond(503, ['ok' => false, 'error' => 'storage not writable']);
}

$token = isset($data['token']) && is_string($data['token']) ? $data['token'] : '';
$issued = $token === '' ? null : token_issued($token, $key);
if ($issued === null) {
    respond(422, ['ok' => false, 'error' => 'result rejected']);
}

$problem = result_problem($score, $level, time() - $issued);
if ($problem !== null) {
    respond(422, ['ok' => false, 'error' => 'result rejected']);
}

$entry = [
    'name' => $name,
    'score' => $score,
    'level' => $level,
    'date' => date('d.m.Y'),
];

// Блокируем сам файл данных: отдельный lock-файл не нужен.
// Сначала пробуем открыть файл на запись (при необходимости он создастся).
// Если прав на файл нет — открываем только на чтение, а обновлять будем через
// временный файл (тогда нужны права на каталог).
$fp = @fopen($DATA_FILE, 'c+b');
$canWriteInPlace = $fp !== false;
if ($fp === false) {
    $fp = @fopen($DATA_FILE, 'r');
}
if ($fp === false) {
    respond(500, ['error' => 'cannot open scores.json']);
}
if (!flock($fp, LOCK_EX)) {
    fclose($fp);
    respond(500, ['error' => 'lock failed']);
}

// Читаем таблицу из того же дескриптора, что и блокируем: отдельное чтение
// файла под flock на Windows не проходит (файл занят) и вернуло бы пустой
// список, а на Linux это лишний шанс поймать гонку.
rewind($fp);
$rows = parse_scores(stream_get_contents($fp));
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
$written = false;
if ($json !== false) {
    // 1) Обычный путь: запись прямо в открытый файл (нужны права на scores.json).
    if ($canWriteInPlace && ftruncate($fp, 0)) {
        rewind($fp);
        $payload = $json . "\n";
        $written = (fwrite($fp, $payload) === strlen($payload));
        fflush($fp);
    }
    // 2) Если файл только для чтения — пишем через временный файл и заменяем
    //    (в этом случае нужны права на каталог).
    if (!$written) {
        $tmp = $DATA_FILE . '.tmp';
        if (@file_put_contents($tmp, $json . "\n") !== false) {
            $written = @rename($tmp, $DATA_FILE);
            if (!$written && @unlink($DATA_FILE)) {
                $written = @rename($tmp, $DATA_FILE);
            }
            if (!$written) {
                @unlink($tmp);
            }
        }
    }
}
flock($fp, LOCK_UN);
fclose($fp);

if ($written === false) {
    respond(500, ['error' => 'write failed']);
}

respond(200, ['ok' => true, 'entry' => $stored]);
