// Test double only. Production and development use the existing PHP API.
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'

const sessions = new Map()

function initialState(userId) {
  return {
    userId,
    vehicles: [
      { id: '1', placa: 'TST1A23', modelo: 'Veículo em uso', status: 'EM_USO', quilometragem_atual: '75.5' },
      { id: '2', placa: 'TST2B34', modelo: 'Veículo disponível', status: 'DISPONIVEL', quilometragem_atual: '100.5' },
      { id: '3', placa: 'TST3C45', modelo: 'Veículo em manutenção', status: 'MANUTENCAO', quilometragem_atual: '50.0' },
      { id: '4', placa: 'TST4D56', modelo: 'Veículo inativo', status: 'INATIVO', quilometragem_atual: '20.0' },
    ],
    drivers: [
      { id: '1', nome: 'Motorista de demonstração', categoria_cnh: 'AB', validade_cnh: '2099-12-31' },
      { id: '2', nome: 'Motorista com CNH vencida', categoria_cnh: 'B', validade_cnh: '2000-01-01' },
    ],
    departures: [{
      id: '1', veiculo_id: '1', motorista_id: '1', placa: 'TST1A23', motorista: 'Motorista de demonstração',
      destino: 'Unidade Centro', data_hora_saida: '2026-12-06 08:35:00', status: 'ABERTA',
      quilometragem_saida: '75.5', observacao_saida: null, quilometragem_retorno: null, observacao_retorno: null,
      registrado_por_id: 1, encerrado_por_id: null, data_hora_retorno: null,
    }],
    history: [
      { id: '103', placa: 'HIS1A23', registrado_por_id: '1', encerrado_por_id: 2, destino: 'Histórico recente do operador A', data_hora_saida: '2026-12-06 10:00:00', data_hora_retorno: '2026-12-06 11:00:00' },
      { id: '102', placa: 'HIS2B34', registrado_por_id: 2, encerrado_por_id: '1', destino: 'Histórico do operador B', data_hora_saida: '2026-12-05 10:00:00', data_hora_retorno: '2026-12-05 11:00:00' },
      { id: '101', placa: 'HIS3C45', registrado_por_id: 1, encerrado_por_id: '2', destino: 'Histórico antigo do operador A', data_hora_saida: '2026-12-01 10:00:00', data_hora_retorno: '2026-12-01 11:00:00' },
    ].map((item) => ({ ...item, status: 'ENCERRADA', motorista: 'Motorista de demonstração', veiculo_id: '2', motorista_id: '1', quilometragem_saida: '100.5', quilometragem_retorno: '120.7', observacao_saida: null, observacao_retorno: 'Conferido por outro operador' })),
  }
}

createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  const send = (status, payload) => { res.writeHead(status); res.end(JSON.stringify(payload)) }
  if (req.url === '/api/saude') return send(200, { dados: { status: 'ok' } })
  let raw = ''
  for await (const chunk of req) raw += chunk
  const session = /(?:^|;\s*)PHPSESSID=([^;]+)/.exec(req.headers.cookie ?? '')?.[1]
  if (req.method === 'POST' && req.url === '/api/login') {
    const body = JSON.parse(raw)
    // Accept synthetic nonempty test credentials; no real credentials live here.
    if (!body.email || !body.senha) return send(401, { erro: 'E-mail ou senha inválidos.' })
    const id = randomUUID()
    const userId = body.email === 'teste2@example.invalid' ? '2' : 1
    sessions.set(id, initialState(userId))
    res.setHeader('Set-Cookie', `PHPSESSID=${id}; Path=/api; HttpOnly; SameSite=Lax`)
    return send(200, { dados: { id: userId, nome: `Operador ${userId}`, perfil: 'PORTEIRO' } })
  }
  if (!sessions.has(session)) return send(401, { erro: 'Faça login para continuar.' })
  const state = sessions.get(session)
  if (req.method === 'GET' && req.url === '/api/veiculos') return send(200, { dados: state.vehicles })
  if (req.method === 'GET' && req.url === '/api/motoristas') return send(200, { dados: state.drivers })
  if (req.method === 'GET' && req.url === '/api/saidas?status=ABERTA') {
    return send(200, { dados: state.departures.filter((item) => item.status === 'ABERTA').toReversed() })
  }
  if (req.method === 'GET' && req.url === '/api/saidas?status=ENCERRADA') {
    // Deliberately unsorted and unfiltered, to exercise the client's ownership filter.
    return send(200, { dados: [...state.history.toReversed(), ...state.departures.filter((item) => item.status === 'ENCERRADA')] })
  }
  const detail = /^\/api\/saidas\/(\d+)$/.exec(req.url)
  if (req.method === 'GET' && detail) {
    const item = [...state.departures, ...state.history].find((entry) => entry.id === detail[1])
    return item ? send(200, { dados: item }) : send(404, { erro: 'Saída não encontrada.' })
  }
  if (req.method === 'POST' && req.url === '/api/saidas') {
    const body = JSON.parse(raw)
    const vehicle = state.vehicles.find((item) => item.id === String(body.veiculo_id))
    const driver = state.drivers.find((item) => item.id === String(body.motorista_id))
    if (!vehicle || vehicle.status !== 'DISPONIVEL') return send(409, { erro: 'Veículo indisponível para saída.' })
    if (!driver || driver.validade_cnh === '2000-01-01') return send(422, { erro: 'O motorista precisa estar ativo e com CNH válida.' })
    if (Number(body.quilometragem_saida) < Number(vehicle.quilometragem_atual)) return send(422, { erro: 'A quilometragem de saída deve ser igual ou superior à atual.' })
    const item = {
      id: String(state.departures.length + 1), ...body, placa: vehicle.placa, motorista: driver.nome,
      data_hora_saida: '2026-12-06 10:00:00', status: 'ABERTA', observacao_saida: body.observacao_saida ?? null,
      quilometragem_retorno: null, observacao_retorno: null,
      registrado_por_id: state.userId, encerrado_por_id: null, data_hora_retorno: null,
    }
    state.departures.push(item)
    vehicle.status = 'EM_USO'
    return send(201, { dados: item })
  }
  const close = /^\/api\/saidas\/(\d+)\/encerrar$/.exec(req.url)
  if (req.method === 'PATCH' && close) {
    const item = state.departures.find((entry) => entry.id === close[1])
    if (!item) return send(404, { erro: 'Saída não encontrada.' })
    if (item.status !== 'ABERTA') return send(409, { erro: 'Somente uma saída aberta com veículo em uso pode ser encerrada.' })
    const body = JSON.parse(raw)
    if (Number(body.quilometragem_retorno) < Number(item.quilometragem_saida)) return send(422, { erro: 'A quilometragem de retorno deve ser igual ou superior à de saída.' })
    Object.assign(item, body, { status: 'ENCERRADA', encerrado_por_id: state.userId, data_hora_retorno: '2026-12-06 11:00:00' })
    const vehicle = state.vehicles.find((entry) => entry.id === String(item.veiculo_id))
    vehicle.status = 'DISPONIVEL'
    vehicle.quilometragem_atual = body.quilometragem_retorno
    return send(200, { dados: item })
  }
  if (req.method === 'POST' && req.url === '/api/logout') {
    if (raw !== '{}') return send(400, { erro: 'Envie um objeto JSON vazio.' })
    sessions.delete(session)
    res.setHeader('Set-Cookie', 'PHPSESSID=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0')
    res.writeHead(204)
    return res.end()
  }
  send(404, { erro: 'Rota não encontrada.' })
}).listen(18080, '127.0.0.1')
