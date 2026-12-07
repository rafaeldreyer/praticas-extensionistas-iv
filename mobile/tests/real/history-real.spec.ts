import { writeFile } from 'node:fs/promises'
import { expect, test, devices, type Page } from '@playwright/test'
import type { Saida, Usuario, Veiculo } from '../../src/api'
import { departureDate, departureHour, departureTime, formatMileage } from '../../src/format'

test('API real: dois operadores mantêm histórico por autor da saída, com retornos cruzados', async ({ page, context, browser }, testInfo) => {
  const emailA = process.env.REAL_API_EMAIL
  const passwordA = process.env.REAL_API_PASSWORD
  const emailB = process.env.REAL_API_SECOND_EMAIL
  const passwordB = process.env.REAL_API_SECOND_PASSWORD
  test.skip(!emailA || !passwordA || !emailB || !passwordB, 'Configure as credenciais dos dois operadores de teste no ambiente local.')
  const baseURL = process.env.REAL_API_BASE_URL || 'http://127.0.0.1:5173'
  const otherContext = await browser.newContext({ ...devices['Pixel 7'], baseURL, serviceWorkers: 'block' })
  const other = await otherContext.newPage()
  const created: Array<{ id: string; returnMileage: string }> = []
  const result: Record<string, unknown> = {}

  function tripCard(target: Page, id: string | number) {
    return target.locator(`article[data-saida-id="${String(id)}"]`)
  }

  async function login(target: Page, email: string, password: string): Promise<Usuario> {
    await target.goto('/mobile/')
    await target.getByLabel('E-mail', { exact: true }).fill(email)
    await target.getByLabel('Senha', { exact: true }).fill(password)
    const response = target.waitForResponse((res) => res.url().endsWith('/api/login'))
    await target.getByRole('button', { name: 'Entrar', exact: true }).click()
    const logged = await response
    expect(logged.status()).toBe(200)
    await expect(target.getByRole('button', { name: 'Atualizar', exact: true })).toBeEnabled()
    return (await logged.json()).dados
  }

  async function open(target: Page, destination: string) {
    await target.getByRole('button', { name: 'Saídas abertas', exact: true }).click()
    await target.getByRole('button', { name: 'Nova saída' }).click()
    await target.getByLabel('Veículo disponível').selectOption('1')
    await target.getByLabel('Motorista', { exact: true }).selectOption('1')
    await target.getByLabel('Destino', { exact: true }).fill(destination)
    const response = target.waitForResponse((res) => res.request().method() === 'POST' && res.url().endsWith('/api/saidas'))
    await target.getByRole('button', { name: 'Registrar saída', exact: true }).click()
    const opened = await response
    expect(opened.status()).toBe(201)
    const item: Saida = (await opened.json()).dados
    created.push({ id: String(item.id), returnMileage: (Number(item.quilometragem_saida) + 0.5).toFixed(1) })
    await expect(tripCard(target, item.id)).toContainText(destination)
    return item
  }

  async function close(target: Page, departure: Saida) {
    await target.getByRole('button', { name: 'Saídas abertas', exact: true }).click()
    await tripCard(target, departure.id).getByRole('button').click()
    await target.getByLabel('Quilometragem de retorno').fill((Number(departure.quilometragem_saida) + 0.5).toFixed(1).replace('.', ','))
    const response = target.waitForResponse((res) => res.request().method() === 'PATCH' && res.url().endsWith(`/api/saidas/${departure.id}/encerrar`))
    await target.getByRole('button', { name: 'Registrar retorno', exact: true }).click()
    const closed = await response
    expect(closed.status()).toBe(200)
    await expect(target.getByRole('heading', { name: 'Saídas abertas', exact: true })).toBeVisible()
    return (await closed.json()).dados as Saida
  }

  async function showHistory(target: Page, owner: Usuario, expected: string | number, excluded?: string | number) {
    const response = target.waitForResponse((res) => res.url().endsWith('/api/saidas?status=ENCERRADA'))
    await target.getByRole('button', { name: 'Minhas saídas', exact: true }).click()
    const loaded = await response
    expect(loaded.status()).toBe(200)
    const all: Saida[] = (await loaded.json()).dados
    const ownIds = [...new Set(all.filter((item) => String(item.registrado_por_id) === String(owner.id)).map((item) => String(item.id)))]
    const cards = target.getByRole('article')
    await expect(cards).toHaveCount(ownIds.length)
    expect((await cards.evaluateAll((elements) => elements.map((element) => element.getAttribute('data-saida-id')))).sort()).toEqual(ownIds.sort())
    await expect(tripCard(target, expected)).toHaveCount(1)
    if (excluded !== undefined) await expect(tripCard(target, excluded)).toHaveCount(0)
  }

  try {
    const operatorA = await login(page, emailA!, passwordA!)
    const operatorB = await login(other, emailB!, passwordB!)
    expect(String(operatorA.id)).not.toBe(String(operatorB.id))
    const destination = 'Joaçaba'
    const departureA = await open(page, destination)
    const closedA = await close(other, departureA)
    expect(String(closedA.registrado_por_id)).toBe(String(operatorA.id))
    expect(String(closedA.encerrado_por_id)).toBe(String(operatorB.id))
    await showHistory(page, operatorA, departureA.id)

    const departureB = await open(other, destination)
    const closedB = await close(page, departureB)
    expect(String(closedB.registrado_por_id)).toBe(String(operatorB.id))
    expect(String(closedB.encerrado_por_id)).toBe(String(operatorA.id))
    await showHistory(page, operatorA, departureA.id, departureB.id)
    await showHistory(other, operatorB, departureB.id, departureA.id)

    const ownCard = tripCard(page, departureA.id)
    await expect(page.getByRole('heading', { name: departureDate(closedA.data_hora_saida), exact: true })).toHaveCount(1)
    await expect(ownCard).toContainText(departureHour(closedA.data_hora_saida))
    await ownCard.getByRole('button').click()
    await expect(page.getByRole('region', { name: 'Dados da saída' })).toContainText(departureTime(closedA.data_hora_saida))
    await expect(page.getByRole('region', { name: 'Dados da saída' })).toContainText(departureTime(closedA.data_hora_retorno!))
    await expect(page.getByRole('region', { name: 'Dados da saída' })).toContainText(formatMileage(closedA.quilometragem_saida))
    await expect(page.getByRole('region', { name: 'Dados da saída' })).toContainText(formatMileage(closedA.quilometragem_retorno!))
    await expect(page.getByRole('button', { name: 'Registrar retorno', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: '← Minhas saídas', exact: true }).click()
    await page.screenshot({ path: testInfo.outputPath('historico-real-operador-a.png'), fullPage: true })
    await other.screenshot({ path: testInfo.outputPath('historico-real-operador-b.png'), fullPage: true })

    await page.getByRole('button', { name: 'Sair', exact: true }).click()
    await expect(page.getByRole('article')).toHaveCount(0)
    await login(page, emailB!, passwordB!)
    await showHistory(page, operatorB, departureB.id, departureA.id)
    const vehicles: Veiculo[] = (await (await context.request.get('/api/veiculos')).json()).dados
    expect(vehicles.find((item) => String(item.id) === '1')?.status).toBe('DISPONIVEL')
    Object.assign(result, { operador_a: operatorA.id, operador_b: operatorB.id, saida_a: { id: closedA.id, registrado_por_id: closedA.registrado_por_id, encerrado_por_id: closedA.encerrado_por_id }, saida_b: { id: closedB.id, registrado_por_id: closedB.registrado_por_id, encerrado_por_id: closedB.encerrado_por_id }, historicos_separados: true, troca_de_conta: true })
  } finally {
    // Only records created by this test are eligible for cleanup.
    await context.request.post('/api/login', { data: { email: emailA, senha: passwordA } })
    for (const item of created) {
      const response = await context.request.get(`/api/saidas/${item.id}`)
      if (response.ok() && (await response.json()).dados.status === 'ABERTA') {
        const cleanup = await context.request.patch(`/api/saidas/${item.id}/encerrar`, { data: { quilometragem_retorno: item.returnMileage, observacao_retorno: 'Encerramento do teste de histórico' } })
        expect(cleanup.status(), `Encerramento do registro de teste ${item.id}`).toBe(200)
      }
    }
    await writeFile(testInfo.outputPath('resultado-historico-real.json'), JSON.stringify(result, null, 2), 'utf8')
    await context.request.post('/api/logout', { data: {} })
    await otherContext.request.post('/api/logout', { data: {} })
    await otherContext.close()
  }
})
