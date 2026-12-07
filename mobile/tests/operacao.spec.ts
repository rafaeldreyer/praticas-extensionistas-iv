import { expect, test, type Page } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/mobile/')
  await page.getByLabel('E-mail', { exact: true }).fill('teste@example.invalid')
  await page.getByLabel('Senha', { exact: true }).fill('valor-sintetico-do-teste')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('article')).toBeVisible()
}

async function newDeparture(page: Page) {
  await page.getByRole('button', { name: 'Nova saída' }).click()
  await page.getByLabel('Veículo disponível').selectOption('2')
  await page.getByLabel('Motorista', { exact: true }).selectOption('1')
  await page.getByLabel('Destino', { exact: true }).fill('Unidade Leste')
  await page.getByLabel('Observação de saída').fill('Conferido na portaria')
}

async function detail(page: Page) {
  await page.getByRole('button', { name: 'Ver detalhe da saída TST1A23' }).click()
  await expect(page.getByRole('region', { name: 'Dados da saída' })).toBeVisible()
  await page.getByLabel('Quilometragem de retorno').fill('80,5')
  await page.getByLabel('Observação de retorno').fill('Retorno conferido')
}

test('fluxo completo consulta opções, abre saída com vírgula, retorna e consulta disponibilidade atual', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await login(page)
  await newDeparture(page)
  const options = page.getByLabel('Veículo disponível').getByRole('option')
  await expect(options).toHaveCount(2)
  await expect(options).toContainText(['Selecione um veículo', 'TST2B34'])
  await expect(page.getByLabel('Quilometragem de saída')).toHaveValue('100,5')
  await page.getByLabel('Quilometragem de saída').fill('101,7')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('nova-saida-320.png'), fullPage: true })
  const post = page.waitForRequest((req) => req.method() === 'POST' && req.url().endsWith('/api/saidas'))
  await page.getByRole('button', { name: 'Registrar saída', exact: true }).click()
  expect((await post).postDataJSON()).toEqual({ veiculo_id: '2', motorista_id: '1', quilometragem_saida: '101.7', destino: 'Unidade Leste', observacao_saida: 'Conferido na portaria' })
  const card = page.getByRole('article', { name: 'Veículo TST2B34' })
  await expect(card).toContainText('Unidade Leste')
  const detailRequest = page.waitForRequest((req) => /\/api\/saidas\/2$/.test(req.url()))
  await page.getByRole('button', { name: 'Ver detalhe da saída TST2B34' }).click()
  await detailRequest
  await expect(page.getByRole('region', { name: 'Dados da saída' })).toContainText('101,7 km')
  await expect(page.getByRole('region', { name: 'Dados da saída' })).toContainText('Conferido na portaria')
  await page.getByLabel('Quilometragem de retorno').fill('125,5')
  await page.getByLabel('Observação de retorno').fill('Sem avarias')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('retorno-320.png'), fullPage: true })
  const patch = page.waitForRequest((req) => req.method() === 'PATCH' && req.url().endsWith('/api/saidas/2/encerrar'))
  await page.getByRole('button', { name: 'Registrar retorno', exact: true }).click()
  expect((await patch).postDataJSON()).toEqual({ quilometragem_retorno: '125.5', observacao_retorno: 'Sem avarias' })
  await expect(page.getByRole('heading', { name: 'Saídas abertas', exact: true })).toBeVisible()
  await expect(card).toHaveCount(0)
  await newDeparture(page)
  await expect(page.getByLabel('Quilometragem de saída')).toHaveValue('125,5')
})

test('CNH vencida mostra 422 da API, preserva campos e permite corrigir o motorista', async ({ page }) => {
  await login(page)
  await newDeparture(page)
  await page.getByLabel('Motorista', { exact: true }).selectOption('2')
  await page.getByLabel('Quilometragem de saída').fill('120,3')
  await page.getByRole('button', { name: 'Registrar saída', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('O motorista precisa estar ativo e com CNH válida.')
  await expect(page.getByLabel('Motorista', { exact: true })).toHaveValue('2')
  await expect(page.getByLabel('Veículo disponível')).toHaveValue('2')
  await expect(page.getByLabel('Quilometragem de saída')).toHaveValue('120,3')
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Unidade Leste')
  await expect(page.getByLabel('Observação de saída')).toHaveValue('Conferido na portaria')
  await page.getByLabel('Motorista', { exact: true }).selectOption('1')
  await page.getByRole('button', { name: 'Registrar saída', exact: true }).click()
  await expect(page.getByRole('article', { name: 'Veículo TST2B34' })).toBeVisible()
})

test('retorno inferior mostra 422 da API e preserva quilometragem e observação', async ({ page }) => {
  await login(page)
  await detail(page)
  await page.getByLabel('Quilometragem de retorno').fill('70,1')
  await page.getByRole('button', { name: 'Registrar retorno', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('A quilometragem de retorno deve ser igual ou superior à de saída.')
  await expect(page.getByLabel('Quilometragem de retorno')).toHaveValue('70,1')
  await expect(page.getByLabel('Observação de retorno')).toHaveValue('Retorno conferido')
  await page.getByLabel('Quilometragem de retorno').fill('90.8')
  await page.getByRole('button', { name: 'Registrar retorno', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Nenhuma saída aberta' })).toBeVisible()
})

test('rejeita mais de uma casa decimal sem enviar uma escrita à API', async ({ page }) => {
  await login(page)
  await newDeparture(page)
  let writes = 0
  page.on('request', (req) => { if (req.method() === 'POST' && req.url().endsWith('/api/saidas')) writes++ })
  await page.getByLabel('Quilometragem de saída').fill('101,75')
  await page.getByRole('button', { name: 'Registrar saída', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('até uma casa decimal')
  await expect(page.getByLabel('Quilometragem de saída')).toHaveValue('101,75')
  expect(writes).toBe(0)
})

for (const operation of ['saída', 'retorno'] as const) {
  test(`${operation}: bloqueia envios duplicados e navegação durante a escrita`, async ({ page }) => {
    await login(page)
    if (operation === 'saída') await newDeparture(page)
    else await detail(page)
    const url = operation === 'saída' ? '**/api/saidas' : '**/api/saidas/1/encerrar'
    let count = 0
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    await page.route(url, async (route) => { count++; await pending; await route.continue() })
    await page.locator('form').evaluate((form: HTMLFormElement) => { form.requestSubmit(); form.requestSubmit() })
    await expect(page.getByRole('button', { name: operation === 'saída' ? 'Salvando saída…' : 'Salvando retorno…' })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: '← Saídas abertas', exact: true })).toBeDisabled()
    await expect.poll(() => count).toBe(1)
    release()
    await expect(page.getByRole('heading', { name: 'Saídas abertas', exact: true })).toBeVisible()
    expect(count).toBe(1)
  })

  test(`${operation}: falha de rede mantém campos e permite nova tentativa`, async ({ page }) => {
    await login(page)
    if (operation === 'saída') await newDeparture(page)
    else await detail(page)
    const url = operation === 'saída' ? '**/api/saidas' : '**/api/saidas/1/encerrar'
    await page.route(url, (route) => route.abort('connectionrefused'))
    await page.getByRole('button', { name: `Registrar ${operation}`, exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('Verifique sua conexão')
    await expect(page.getByLabel(`Observação de ${operation}`)).toHaveValue(operation === 'saída' ? 'Conferido na portaria' : 'Retorno conferido')
    await expect(page.getByLabel(`Quilometragem de ${operation}`)).toHaveValue(operation === 'saída' ? '100,5' : '80,5')
    await page.unroute(url)
    await page.getByRole('button', { name: `Registrar ${operation}`, exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Saídas abertas', exact: true })).toBeVisible()
  })
}

for (const endpoint of ['veiculos', 'motoristas', 'saidas', 'saidas/1', 'saidas/1/encerrar']) {
  test(`401 em ${endpoint} limpa a operação e retorna ao login`, async ({ page }) => {
    await login(page)
    await page.route(`**/api/${endpoint}`, (route) => route.fulfill({ status: 401, json: { erro: 'Sessão inválida.' } }))
    if (endpoint === 'veiculos' || endpoint === 'motoristas') {
      await page.getByRole('button', { name: 'Nova saída' }).click()
    } else if (endpoint === 'saidas') {
      await newDeparture(page)
      await page.getByRole('button', { name: 'Registrar saída', exact: true }).click()
    } else if (endpoint === 'saidas/1') {
      await page.getByRole('button', { name: 'Ver detalhe da saída TST1A23' }).click()
    } else {
      await detail(page)
      await page.getByRole('button', { name: 'Registrar retorno', exact: true }).click()
    }
    await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible()
    await expect(page.getByRole('status')).toContainText('Sua sessão expirou')
    await expect(page.getByLabel('Destino', { exact: true })).toHaveCount(0)
    await expect(page.getByLabel('Quilometragem de retorno')).toHaveCount(0)
  })
}

test('opções indisponíveis e detalhe com erro oferecem nova consulta', async ({ page }) => {
  await login(page)
  await page.route('**/api/veiculos', (route) => route.abort('connectionrefused'))
  await page.getByRole('button', { name: 'Nova saída' }).click()
  await expect(page.getByRole('alert')).toContainText('Verifique sua conexão')
  await page.unroute('**/api/veiculos')
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByLabel('Veículo disponível')).toBeVisible()
  await page.getByRole('button', { name: '← Saídas abertas', exact: true }).click()
  await page.route('**/api/saidas/1', (route) => route.fulfill({ status: 404, json: { erro: 'Saída não encontrada.' } }))
  await page.getByRole('button', { name: 'Ver detalhe da saída TST1A23' }).click()
  await expect(page.getByRole('alert')).toContainText('Saída não encontrada.')
  await page.unroute('**/api/saidas/1')
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByLabel('Quilometragem de retorno')).toBeVisible()
})

test('nenhum veículo disponível impede abertura e permite atualizar opções', async ({ page }) => {
  await login(page)
  await page.route('**/api/veiculos', (route) => route.fulfill({ json: { dados: [] } }))
  await page.getByRole('button', { name: 'Nova saída' }).click()
  await expect(page.getByRole('heading', { name: 'Nenhum veículo disponível' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Registrar saída', exact: true })).toHaveCount(0)
  await page.unroute('**/api/veiculos')
  await page.getByRole('button', { name: 'Atualizar opções' }).click()
  await expect(page.getByLabel('Veículo disponível')).toBeVisible()
})

test('conflito 409 de disponibilidade preserva dados para revisão', async ({ page }) => {
  await login(page)
  await newDeparture(page)
  await page.route('**/api/saidas', (route) => route.fulfill({ status: 409, json: { erro: 'Veículo indisponível para saída.' } }))
  await page.getByRole('button', { name: 'Registrar saída', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Veículo indisponível para saída.')
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Unidade Leste')
  await expect(page.getByLabel('Veículo disponível')).toHaveValue('2')
})

test('logout pendente bloqueia a operação e sua falha preserva o formulário', async ({ page }) => {
  await login(page)
  await newDeparture(page)
  let release!: () => void
  const pending = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/logout', async (route) => { await pending; await route.abort('connectionrefused') })
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Registrar saída', exact: true })).toBeDisabled()
  await expect(page.getByLabel('Destino', { exact: true })).toBeDisabled()
  release()
  await expect(page.getByRole('alert')).toContainText('Não foi possível sair')
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Unidade Leste')
  await expect(page.getByRole('button', { name: 'Registrar saída', exact: true })).toBeEnabled()
})

test('saída encerrada por outra sessão não oferece novo retorno', async ({ page }) => {
  await login(page)
  await page.route('**/api/saidas/1', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    body.dados.status = 'ENCERRADA'
    await route.fulfill({ json: body })
  })
  await page.getByRole('button', { name: 'Ver detalhe da saída TST1A23' }).click()
  await expect(page.getByRole('status')).toContainText('Esta saída não está mais aberta')
  await expect(page.getByRole('button', { name: 'Registrar retorno', exact: true })).toHaveCount(0)
})
