<?php
declare(strict_types=1);

require __DIR__ . '/../src/bootstrap.php';
require __DIR__ . '/../src/saidas.php';

ini_set('display_errors', '0');
date_default_timezone_set(getenv('APP_TIMEZONE') ?: 'America/Sao_Paulo');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

$db = null;
try {
    $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
    $routes = [
        '/api/saude' => ['GET'],
        '/api/login' => ['POST'],
        '/api/logout' => ['POST'],
        '/api/veiculos' => ['GET'],
        '/api/motoristas' => ['GET'],
        '/api/saidas' => ['GET', 'POST'],
    ];
    $detail = preg_match('~^/api/saidas/([0-9]+)$~D', (string) $path, $idParts);
    $close = preg_match('~^/api/saidas/([0-9]+)/encerrar$~D', (string) $path, $closeParts);
    $allowed = $routes[$path] ?? ($detail ? ['GET'] : ($close ? ['PATCH'] : []));
    if (!$allowed) {
        throw new ApiError(404, 'Rota não encontrada.');
    }
    $method = $_SERVER['REQUEST_METHOD'];
    if (!in_array($method, $allowed, true)) {
        header('Allow: ' . implode(', ', $allowed));
        throw new ApiError(405, 'Método não permitido.');
    }
    $body = in_array($method, ['POST', 'PATCH'], true) ? jsonBody() : [];
    $db = database();
    $status = 200;

    if ($path === '/api/saude') {
        query($db, 'SELECT 1 FROM usuario LIMIT 0');
        $result = ['status' => 'ok'];
    } elseif ($path === '/api/login') {
        $result = login($db, $body);
    } else {
        $user = currentUser($db);
        if ($path === '/api/logout') {
            logout();
            http_response_code(204);
            exit;
        }
        if ($path === '/api/veiculos') {
            $result = query($db, 'SELECT id, placa, tipo, marca, modelo, ano_fabricacao,
                categoria_cnh_minima, quilometragem_atual, status FROM veiculo
                WHERE ativo = TRUE ORDER BY placa')->fetchAll(PDO::FETCH_ASSOC);
        } elseif ($path === '/api/motoristas') {
            $result = query($db, 'SELECT id, nome, matricula, categoria_cnh, validade_cnh
                FROM funcionario WHERE ativo = TRUE ORDER BY nome, id')->fetchAll(PDO::FETCH_ASSOC);
        } elseif ($close) {
            $result = closeDeparture($db, fieldId($closeParts[1], 'saida_id'), $body, $user);
        } elseif ($detail) {
            $result = saida($db, fieldId($idParts[1], 'saida_id'));
        } elseif ($method === 'POST') {
            $result = registerDeparture($db, $body, $user);
            $status = 201;
            header('Location: /api/saidas/' . $result['id']);
        } else {
            $filter = $_GET['status'] ?? null;
            if ($filter !== null && !in_array($filter, ['ABERTA', 'ENCERRADA', 'CANCELADA'], true)) {
                throw new ApiError(422, 'Status inválido.');
            }
            $sql = 'SELECT ' . SAIDA_COLUMNS . SAIDA_FROM;
            $sql .= $filter === null ? '' : ' WHERE s.status = ?';
            $result = query($db, $sql . ' ORDER BY s.id DESC', $filter === null ? [] : [$filter])
                ->fetchAll(PDO::FETCH_ASSOC);
        }
    }

    http_response_code($status);
    echo json_encode(['dados' => $result], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
} catch (Throwable $error) {
    if ($db?->inTransaction()) {
        $db->rollBack();
    }
    if ($error instanceof ApiError) {
        $status = $error->status;
        $message = $error->getMessage();
    } elseif ($error instanceof PDOException && (int) ($error->errorInfo[1] ?? 0) === 1062) {
        $status = 409;
        $message = 'Já existe uma saída aberta para este veículo.';
    } else {
        error_log($error->getMessage());
        $status = 500;
        $message = 'Erro interno da API.';
    }
    http_response_code($status);
    echo json_encode(['erro' => $message], JSON_UNESCAPED_UNICODE);
}
