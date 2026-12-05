<?php
declare(strict_types=1);

const SAIDA_COLUMNS = 's.id, s.veiculo_id, v.placa, s.motorista_id, f.nome AS motorista,
    s.registrado_por_id, s.encerrado_por_id, s.data_hora_saida, s.quilometragem_saida,
    s.destino, s.observacao_saida, s.data_hora_retorno, s.quilometragem_retorno,
    s.observacao_retorno, s.status';

const SAIDA_FROM = ' FROM saida_veiculo s JOIN veiculo v ON v.id = s.veiculo_id
    JOIN funcionario f ON f.id = s.motorista_id';

function saida(PDO $db, string $id): array
{
    $row = query($db, 'SELECT ' . SAIDA_COLUMNS . SAIDA_FROM . ' WHERE s.id = ?', [$id])
        ->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        throw new ApiError(404, 'Saída não encontrada.');
    }
    return $row;
}

function categoryAllows(string $license, string $required): bool
{
    $license = strtoupper(trim($license));
    $required = strtoupper(trim($required));
    $coverage = [
        'A' => 'A', 'B' => 'B', 'C' => 'BC', 'D' => 'BCD', 'E' => 'BCDE',
        'AB' => 'AB', 'AC' => 'ABC', 'AD' => 'ABCD', 'AE' => 'ABCDE',
    ];
    return isset($coverage[$license], $coverage[$required])
        && strspn($required, $coverage[$license]) === strlen($required);
}

function registerDeparture(PDO $db, array $body, array $user): array
{
    $vehicleId = fieldId($body['veiculo_id'] ?? null, 'veiculo_id');
    $driverId = fieldId($body['motorista_id'] ?? null, 'motorista_id');
    $distance = mileage($body, 'quilometragem_saida');
    $destination = fieldText($body, 'destino', 255);
    $notes = fieldText($body, 'observacao_saida', 4000, true);

    $db->beginTransaction();
    $vehicle = query($db, 'SELECT status, ativo, categoria_cnh_minima, quilometragem_atual
        FROM veiculo WHERE id = ? FOR UPDATE', [$vehicleId])->fetch(PDO::FETCH_ASSOC);
    if (!$vehicle) {
        throw new ApiError(404, 'Veículo não encontrado.');
    }
    if (!$vehicle['ativo'] || $vehicle['status'] !== 'DISPONIVEL'
        || query($db, 'SELECT id FROM saida_veiculo WHERE veiculo_em_uso_id = ?', [$vehicleId])->fetchColumn()) {
        throw new ApiError(409, 'Veículo indisponível para saída.');
    }
    if ($distance < $vehicle['quilometragem_atual']) {
        throw new ApiError(422, 'A quilometragem de saída deve ser igual ou superior à atual.');
    }

    $driver = query($db, 'SELECT ativo, numero_cnh, validade_cnh, categoria_cnh
        FROM funcionario WHERE id = ? FOR SHARE', [$driverId])->fetch(PDO::FETCH_ASSOC);
    if (!$driver) {
        throw new ApiError(404, 'Motorista não encontrado.');
    }
    $now = new DateTimeImmutable();
    if (!$driver['ativo'] || trim($driver['numero_cnh']) === '' || $driver['validade_cnh'] < $now->format('Y-m-d')) {
        throw new ApiError(422, 'O motorista precisa estar ativo e com CNH válida.');
    }
    if (!categoryAllows($driver['categoria_cnh'], $vehicle['categoria_cnh_minima'])) {
        throw new ApiError(422, 'Categoria da CNH incompatível com o veículo.');
    }

    query($db, 'INSERT INTO saida_veiculo
        (veiculo_id, motorista_id, registrado_por_id, data_hora_saida, quilometragem_saida, destino, observacao_saida)
        VALUES (?, ?, ?, ?, ?, ?, ?)',
        [$vehicleId, $driverId, $user['id'], $now->format('Y-m-d H:i:s'), $distance, $destination, $notes]);
    $id = $db->lastInsertId();
    query($db, "UPDATE veiculo SET status = 'EM_USO' WHERE id = ?", [$vehicleId]);
    $result = saida($db, $id);
    $db->commit();
    return $result;
}

function closeDeparture(PDO $db, string $id, array $body, array $user): array
{
    $distance = mileage($body, 'quilometragem_retorno');
    $notes = fieldText($body, 'observacao_retorno', 4000, true);
    $vehicleId = query($db, 'SELECT veiculo_id FROM saida_veiculo WHERE id = ?', [$id])->fetchColumn();
    if ($vehicleId === false) {
        throw new ApiError(404, 'Saída não encontrada.');
    }

    $db->beginTransaction();
    $vehicleStatus = query($db, 'SELECT status FROM veiculo WHERE id = ? FOR UPDATE', [$vehicleId])->fetchColumn();
    $departure = query($db, 'SELECT status, data_hora_saida, quilometragem_saida
        FROM saida_veiculo WHERE id = ? AND veiculo_id = ? FOR UPDATE',
        [$id, $vehicleId])->fetch(PDO::FETCH_ASSOC);
    if (!$departure || $departure['status'] !== 'ABERTA' || $vehicleStatus !== 'EM_USO') {
        throw new ApiError(409, 'Somente uma saída aberta com veículo em uso pode ser encerrada.');
    }
    if ($distance < $departure['quilometragem_saida']) {
        throw new ApiError(422, 'A quilometragem de retorno deve ser igual ou superior à de saída.');
    }
    $now = (new DateTimeImmutable())->format('Y-m-d H:i:s');
    if ($now < $departure['data_hora_saida']) {
        throw new ApiError(409, 'O horário atual é anterior ao da saída.');
    }

    query($db, "UPDATE saida_veiculo SET status = 'ENCERRADA', encerrado_por_id = ?,
        data_hora_retorno = ?, quilometragem_retorno = ?, observacao_retorno = ? WHERE id = ?",
        [$user['id'], $now, $distance, $notes, $id]);
    query($db, "UPDATE veiculo SET status = 'DISPONIVEL', quilometragem_atual = ? WHERE id = ?",
        [$distance, $vehicleId]);
    $result = saida($db, $id);
    $db->commit();
    return $result;
}
