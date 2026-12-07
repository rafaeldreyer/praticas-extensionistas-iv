import { expect, test, type Page } from '@playwright/test'
import type { Motorista, Saida, Veiculo } from '../../src/api'
import { formatMileage } from '../../src/format'

const email = process.env.REAL_API_EMAIL
const password = process.env.REAL_API_PASSWORD
if (!email || !password) throw new Error('Configure REAL_API_EMAIL e REAL_API_PASSWORD no ambiente local, conforme mobile/README.md.')

async function login(page: Page) {
  await page.goto('/mobile/')
  await page.getByLabel('E-mail', { exact: true }).fill(email!)
  await page.getByLabel('Senha', { exact: true }).fill(password!)
  const response = page.waitForResponse((res) => res.url().endsWith('/api/login'))
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  expect((await response).status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Saídas abertas', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Atualizar', exact: true })).toBeEnabled()
}

test('API real: saúde, cookie, recarga, logout e login inválido', async ({ page, context }) => {
  const health = await context.request.get('/api/saude')
  expect(health.status()).toBe(200)
  expect(await health.json()).toEqual({ dados: { status: 'ok' } })
  expect(health.headers()['cache-control']).toContain('no-store')
  expect((await context.request.get('/api/saidas?status=ABERTA')).status()).toBe(401)
  await login(page)
  const cookies = await context.cookies(`${new URL(page.url()).origin}/api/saidas`)
  expect(cookies).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'PHPSESSID', path: '/api', httpOnly: true, sameSite: 'Lax' })]))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Saídas abertas', exact: true })).toBeVisible()
  const logout = page.waitForResponse((res) => res.url().endsWith('/api/logout'))
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  expect((await logout).status()).toBe(204)
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible()
  expect((await context.request.get('/api/saidas?status=ABERTA')).status()).toBe(401)
  await page.getByLabel('E-mail', { exact: true }).fill(email!)
  await page.getByLabel('Senha', { exact: true }).fill(`${password!}-incorreta`)
  const invalidLogin = page.waitForResponse((res) => res.url().endsWith('/api/login'))
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  expect((await invalidLogin).status()).toBe(401)
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha inválidos.')
})

test('API real: CNH vencida, saída aberta, retorno inferior e veículo disponível com odômetro atualizado', async ({ page, context }, testInfo) => {
  await login(page)
  const vehicles: Veiculo[] = (await (await context.request.get('/api/veiculos')).json()).dados
  const drivers: Motorista[] = (await (await context.request.get('/api/motoristas')).json()).dados
  const vehicle = vehicles.find((item) => item.placa === 'ABC1D23' && item.status === 'DISPONIVEL')
  const driver = drivers.find((item) => item.nome === 'Motorista de teste')
  const expiredDriver = drivers.find((item) => item.nome === 'Motorista com CNH vencida')
  expect(vehicle, 'O veículo fictício ABC1D23 deve estar disponível na base de desenvolvimento.').toBeTruthy()
  expect(driver, 'Motorista válido do seed.').toBeTruthy()
  expect(expiredDriver, 'Motorista com CNH vencida do seed.').toBeTruthy()
  const startMileage = Number(vehicle!.quilometragem_atual)
  const endMileage = (startMileage + 0.5).toFixed(1)
  let createdId: string | undefined
  let closed = false
  const results: Record<string, unknown> = { placa: vehicle!.placa, quilometragem_saida: startMileage }

  try {
    await page.getByRole('button', { name: 'Nova saída' }).click()
    const vehicleSelect = page.getByLabel('Veículo disponível')
    for (const unavailable of vehicles.filter((item) => item.status !== 'DISPONIVEL')) {
      await expect(vehicleSelect.locator(`option[value="${unavailable.id}"]`)).toHaveCount(0)
    }
    await vehicleSelect.selectOption(String(vehicle!.id))
    await expect(page.getByLabel('Quilometragem de saída')).toHaveValue(String(vehicle!.quilometragem_atual).replace('.', ','))
    await page.getByLabel('Motorista', { exact: true }).selectOption(String(expiredDriver!.id))
    const destination = 'Joaçaba'
    await page.getByLabel('Destino', { exact: true }).fill(destination)
    await page.getByLabel('Observação de saída').fill('Teste de navegador com PHP/MySQL reais')
    const expired = page.waitForResponse((res) => res.request().method() === 'POST' && res.url().endsWith('/api/saidas'))
    await page.getByRole('button', { name: 'Registrar saída', exact: true }).click()
    expect((await expired).status()).toBe(422)
    results.cnh_vencida = 422
    await expect(page.getByRole('alert')).toHaveText('O motorista precisa estar ativo e com CNH válida.')
    await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(destination)
    await expect(page.getByLabel('Motorista', { exact: true })).toHaveValue(String(expiredDriver!.id))
    await expect(page.getByLabel('Observação de saída')).toHaveValue('Teste de navegador com PHP/MySQL reais')

    await page.getByLabel('Motorista', { exact: true }).selectOption(String(driver!.id))
    const created = page.waitForResponse((res) => res.request().method() === 'POST' && res.url().endsWith('/api/saidas'))
    await page.getByRole('button', { name: 'Registrar saída', exact: true }).click()
    const createdResponse = await created
    expect(createdResponse.status()).toBe(201)
    const departure: Saida = (await createdResponse.json()).dados
    createdId = String(departure.id)
    results.saida_id = createdId
    results.abertura = 201
    const createdCard = page.locator(`article[data-saida-id="${createdId}"]`)
    await expect(createdCard).toContainText(destination)
    const open: Saida[] = (await (await context.request.get('/api/saidas?status=ABERTA')).json()).dados
    expect(open.some((item) => String(item.id) === createdId && item.status === 'ABERTA')).toBe(true)
    const inUse: Veiculo[] = (await (await context.request.get('/api/veiculos')).json()).dados
    expect(inUse.find((item) => String(item.id) === String(vehicle!.id))?.status).toBe('EM_USO')
    await page.screenshot({ path: testInfo.outputPath('saida-real-aberta.png'), fullPage: true })

    await createdCard.getByRole('button').click()
    const summary = page.getByRole('region', { name: 'Dados da saída' })
    await expect(summary).toContainText(formatMileage(startMileage))
    await expect(summary).toContainText(driver!.nome)
    await expect(summary).toContainText(destination)
    const lowerMileage = (startMileage - 0.1).toFixed(1).replace('.', ',')
    await page.getByLabel('Quilometragem de retorno').fill(lowerMileage)
    await page.getByLabel('Observação de retorno').fill('Conferência do retorno real')
    const lowerReturn = page.waitForResponse((res) => res.request().method() === 'PATCH' && res.url().endsWith(`/api/saidas/${createdId}/encerrar`))
    await page.getByRole('button', { name: 'Registrar retorno', exact: true }).click()
    expect((await lowerReturn).status()).toBe(422)
    results.retorno_inferior = 422
    await expect(page.getByRole('alert')).toHaveText('A quilometragem de retorno deve ser igual ou superior à de saída.')
    await expect(page.getByLabel('Quilometragem de retorno')).toHaveValue(lowerMileage)
    await expect(page.getByLabel('Observação de retorno')).toHaveValue('Conferência do retorno real')
    await page.screenshot({ path: testInfo.outputPath('retorno-real-rejeitado.png'), fullPage: true })

    await page.getByLabel('Quilometragem de retorno').fill(endMileage.replace('.', ','))
    const returned = page.waitForResponse((res) => res.request().method() === 'PATCH' && res.url().endsWith(`/api/saidas/${createdId}/encerrar`))
    await page.getByRole('button', { name: 'Registrar retorno', exact: true }).click()
    const returnedResponse = await returned
    expect(returnedResponse.status()).toBe(200)
    expect(returnedResponse.request().postDataJSON().quilometragem_retorno).toBe(endMileage)
    expect((await returnedResponse.json()).dados.status).toBe('ENCERRADA')
    closed = true
    results.retorno = 200
    await expect(page.getByRole('heading', { name: 'Saídas abertas', exact: true })).toBeVisible()
    await expect(createdCard).toHaveCount(0)
    const updated: Veiculo[] = (await (await context.request.get('/api/veiculos')).json()).dados
    const available = updated.find((item) => String(item.id) === String(vehicle!.id))!
    expect(available.status).toBe('DISPONIVEL')
    expect(Number(available.quilometragem_atual)).toBe(Number(endMileage))
    const closedDeparture = (await (await context.request.get(`/api/saidas/${createdId}`)).json()).dados
    expect(closedDeparture.status).toBe('ENCERRADA')
    results.status_final = available.status
    results.quilometragem_final = available.quilometragem_atual
    await page.getByRole('button', { name: 'Nova saída' }).click()
    await page.getByLabel('Veículo disponível').selectOption(String(vehicle!.id))
    await expect(page.getByLabel('Quilometragem de saída')).toHaveValue(String(available.quilometragem_atual).replace('.', ','))
    await page.screenshot({ path: testInfo.outputPath('veiculo-real-disponivel.png'), fullPage: true })
  } finally {
    if (createdId && !closed) {
      const cleanup = await context.request.patch(`/api/saidas/${createdId}/encerrar`, { data: { quilometragem_retorno: endMileage, observacao_retorno: 'Encerramento do registro de validação após falha no teste' } })
      results.encerramento_apos_falha = cleanup.status()
    }
    await testInfo.attach('resultado-api-real.json', { body: JSON.stringify(results, null, 2), contentType: 'application/json' })
    await context.request.post('/api/logout', { data: {} })
  }
})

test('API real: perda do cookie retorna da lista ao login', async ({ page, context }) => {
  await login(page)
  await context.clearCookies()
  const unauthorized = page.waitForResponse((res) => res.url().includes('/api/saidas?status=ABERTA'))
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  expect((await unauthorized).status()).toBe(401)
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Sua sessão expirou')
})
