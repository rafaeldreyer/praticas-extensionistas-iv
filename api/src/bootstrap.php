<?php
declare(strict_types=1);

final class ApiError extends RuntimeException
{
    public function __construct(public readonly int $status, string $message)
    {
        parent::__construct($message);
    }
}

function database(): PDO
{
    $dsn = getenv('DB_DSN') ?: 'mysql:host=127.0.0.1;dbname=controle_frota;charset=utf8mb4';
    $user = getenv('DB_USER');
    $password = getenv('DB_PASSWORD');
    if ($user === false || $password === false) {
        throw new RuntimeException('Configure DB_USER e DB_PASSWORD.');
    }

    return new PDO($dsn, $user, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

function query(PDO $db, string $sql, array $params = []): PDOStatement
{
    $statement = $db->prepare($sql);
    $statement->execute($params);
    return $statement;
}

function jsonBody(): array
{
    $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($type !== 'application/json') {
        throw new ApiError(415, 'Envie Content-Type: application/json.');
    }

    $body = file_get_contents('php://input', false, null, 0, 65537);
    if (strlen($body) > 65536) {
        throw new ApiError(413, 'Corpo da requisição muito grande.');
    }

    try {
        $value = json_decode($body, false, 32, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        throw new ApiError(400, 'JSON inválido.');
    }
    if (!$value instanceof stdClass) {
        throw new ApiError(400, 'Envie um objeto JSON.');
    }
    return (array) $value;
}

function fieldText(array $data, string $field, int $limit, bool $optional = false): ?string
{
    $value = $data[$field] ?? null;
    if ($optional && $value === null) {
        return null;
    }
    if (!is_string($value)) {
        throw new ApiError(422, "Campo inválido: {$field}.");
    }
    $value = trim($value);
    if ($value === '' || preg_match_all('/./us', $value) > $limit) {
        throw new ApiError(422, "Campo inválido: {$field}.");
    }
    return $value;
}

function fieldId(mixed $value, string $field): string
{
    if ((!is_int($value) && !is_string($value))
        || !preg_match('/^[1-9][0-9]{0,19}$/D', (string) $value)
        || (strlen((string) $value) === 20 && strcmp((string) $value, '18446744073709551615') > 0)) {
        throw new ApiError(422, "Identificador inválido: {$field}.");
    }
    return (string) $value;
}

function mileage(array $data, string $field): string
{
    $value = $data[$field] ?? null;
    if ((!is_string($value) && !is_int($value) && !is_float($value))
        || !preg_match('/^(0|[1-9][0-9]{0,10})(\.[0-9])?$/D', (string) $value)) {
        throw new ApiError(422, "Quilometragem inválida: {$field}.");
    }
    return (string) $value;
}

function openSession(): void
{
    session_start([
        'use_strict_mode' => true,
        'use_only_cookies' => true,
        'cookie_httponly' => true,
        'cookie_secure' => getenv('SESSION_COOKIE_SECURE') !== '0',
        'cookie_samesite' => 'Lax',
        'cookie_path' => '/api',
    ]);
}

function currentUser(PDO $db): array
{
    openSession();
    $id = $_SESSION['usuario_id'] ?? null;
    $expires = $_SESSION['expira_em'] ?? 0;
    session_write_close();

    if ($id === null || $expires <= time()) {
        throw new ApiError(401, 'Faça login para continuar.');
    }

    $user = query($db, 'SELECT id, nome, email, perfil FROM usuario
        WHERE id = ? AND ativo = TRUE', [$id])->fetch(PDO::FETCH_ASSOC);
    if (!$user) {
        throw new ApiError(401, 'Sessão inválida.');
    }
    if (!in_array($user['perfil'], ['ADMINISTRADOR', 'PORTEIRO'], true)) {
        throw new ApiError(403, 'Acesso negado.');
    }
    return $user;
}

function login(PDO $db, array $body): array
{
    $email = fieldText($body, 'email', 150);
    $password = $body['senha'] ?? null;
    if (!is_string($password) || $password === '' || strlen($password) > 1024) {
        throw new ApiError(422, 'Senha inválida.');
    }
    $user = query($db, 'SELECT id, nome, email, perfil, ativo, senha_hash
        FROM usuario WHERE email = ?', [$email])->fetch(PDO::FETCH_ASSOC);
    if (!password_verify($password, $user['senha_hash'] ?? '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi')
        || !$user || !$user['ativo']) {
        throw new ApiError(401, 'E-mail ou senha inválidos.');
    }

    openSession();
    session_regenerate_id(true);
    $_SESSION = ['usuario_id' => $user['id'], 'expira_em' => time() + 28800];
    session_write_close();
    unset($user['senha_hash'], $user['ativo']);
    return $user;
}

function logout(): void
{
    openSession();
    $_SESSION = [];
    session_destroy();
    setcookie(session_name(), '', [
        'expires' => time() - 3600,
        'path' => '/api',
        'secure' => getenv('SESSION_COOKIE_SECURE') !== '0',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}
