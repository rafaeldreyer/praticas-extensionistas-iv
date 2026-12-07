import { expect, test, type Page } from '@playwright/test'

async function enterCredentials(page: Page, email = 'teste@example.invalid') {
  await page.getByLabel('E-mail', { exact: true }).fill(email)
  await page.getByLabel('Senha', { exact: true }).fill('valor-sintetico-do-teste')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

async function login(page: Page, email?: string) {
  await page.goto('/mobile/')
  await enterCredentials(page, email)
  await expect(page.getByRole('article', { name: 'Veículo TST1A23' })).toBeVisible()
}

async function history(page: Page) {
  await page.getByRole('button', { name: 'Minhas saídas', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Minhas saídas', exact: true })).toBeVisible()
}

test('dois operadores veem apenas o que abriram, com IDs mistos e retorno registrado pelo outro', async ({ page }) => {
  await login(page)
  await history(page)
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(2)
  await expect(cards.nth(0)).toContainText('Histórico recente do operador A')
  await expect(cards.nth(1)).toContainText('Histórico antigo do operador A')
  await expect(page.getByRole('heading', { name: '06/12/2026', exact: true })).toHaveCount(1)
  await expect(page.getByRole('heading', { name: '01/12/2026', exact: true })).toHaveCount(1)
  await expect(cards.nth(0)).toContainText('Saída 10:00')
  await expect(cards.nth(0)).not.toContainText('06/12/2026')
  await expect(cards.nth(0)).not.toContainText('11:00')
  await expect(cards.nth(0).getByText('Encerrada', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Histórico do operador B', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ver detalhes da saída HIS1A23' }).click()
  await expect(page.getByRole('region', { name: 'Dados da saída' })).toContainText('06/12/2026 às 10:00')
  await expect(page.getByRole('region', { name: 'Dados da saída' })).toContainText('06/12/2026 às 11:00')
  await expect(page.getByRole('region', { name: 'Dados da saída' })).toContainText('100,5 km')
  await expect(page.getByRole('region', { name: 'Dados da saída' })).toContainText('120,7 km')
  await expect(page.getByRole('button', { name: 'Registrar retorno', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '← Minhas saídas', exact: true }).click()
  await expect(cards).toHaveCount(2)
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  await expect(cards).toHaveCount(0)
  await enterCredentials(page, 'teste2@example.invalid')
  await history(page)
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('Histórico do operador B')
  await expect(page.getByText('Histórico recente do operador A', { exact: true })).toHaveCount(0)
})

test('carregamento, lista vazia, erro e recuperação do histórico', async ({ page }) => {
  await login(page)
  let release!: () => void
  const pending = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/saidas?status=ENCERRADA', async (route) => { await pending; await route.fulfill({ json: { dados: [] } }) })
  await history(page)
  await expect(page.getByRole('status')).toContainText('Buscando seu histórico')
  release()
  await expect(page.getByRole('heading', { name: 'Nenhuma saída encerrada' })).toBeVisible()
  await page.unroute('**/api/saidas?status=ENCERRADA')
  await page.route('**/api/saidas?status=ENCERRADA', (route) => route.abort('connectionrefused'))
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Verifique sua conexão')
  await page.unroute('**/api/saidas?status=ENCERRADA')
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).click()
  await expect(page.getByRole('article')).toHaveCount(2)
})

test('retorno atualiza o histórico usando nova consulta da API', async ({ page }) => {
  await login(page)
  await history(page)
  await expect(page.getByRole('article')).toHaveCount(2)
  await page.getByRole('button', { name: 'Saídas abertas', exact: true }).click()
  await page.getByRole('button', { name: 'Ver detalhe da saída TST1A23' }).click()
  await page.getByLabel('Quilometragem de retorno').fill('80,5')
  const refreshed = page.waitForResponse((response) => response.url().includes('/api/saidas?status=ENCERRADA'))
  await page.getByRole('button', { name: 'Registrar retorno', exact: true }).click()
  expect((await refreshed).status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Saídas abertas', exact: true })).toBeVisible()
  await history(page)
  await expect(page.getByRole('article')).toHaveCount(3)
  await expect(page.getByRole('article', { name: 'Saída encerrada TST1A23' })).toBeVisible()
})

test('recarga mantém a operação, mas exige identidade confirmada antes de consultar o histórico', async ({ page }) => {
  await login(page)
  await history(page)
  await expect(page.getByRole('article')).toHaveCount(2)
  await page.reload()
  await expect(page.getByRole('article', { name: 'Veículo TST1A23' })).toBeVisible()
  let historyQueries = 0
  page.on('request', (request) => { if (request.url().includes('/api/saidas?status=ENCERRADA')) historyQueries++ })
  await history(page)
  await expect(page.getByRole('heading', { name: 'Confirme sua conta' })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(0)
  expect(historyQueries).toBe(0)
  await page.getByRole('button', { name: 'Entrar novamente', exact: true }).click()
  await enterCredentials(page, 'teste2@example.invalid')
  await expect(page.getByRole('heading', { name: 'Minhas saídas', exact: true })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByRole('article')).toContainText('Histórico do operador B')
})

test('resposta atrasada do operador anterior não reaparece após troca de conta', async ({ page }) => {
  await login(page)
  await history(page)
  await expect(page.getByRole('article')).toHaveCount(2)
  let release!: () => void
  const pending = new Promise<void>((resolve) => { release = resolve })
  let started!: () => void
  const requested = new Promise<void>((resolve) => { started = resolve })
  let finished!: () => void
  const handled = new Promise<void>((resolve) => { finished = resolve })
  await page.route('**/api/saidas?status=ENCERRADA', async (route) => {
    const response = await route.fetch()
    started()
    await pending
    try {
      await route.fulfill({ response })
    } catch (failure) {
      // The app intentionally aborts the previous account's request on logout.
      if (!(failure instanceof Error) || !failure.message.includes('Route is already handled')) throw failure
    } finally { finished() }
  })
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await requested
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  release()
  await handled
  await page.unroute('**/api/saidas?status=ENCERRADA')
  await enterCredentials(page, 'teste2@example.invalid')
  await history(page)
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByRole('article')).toContainText('Histórico do operador B')
})

test('401 no histórico volta ao login e apaga dados da conta', async ({ page }) => {
  await login(page)
  await history(page)
  await expect(page.getByRole('article')).toHaveCount(2)
  await page.route('**/api/saidas?status=ENCERRADA', (route) => route.fulfill({ status: 401, json: { erro: 'Sessão inválida.' } }))
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(0)
})

test('detalhe do histórico rejeita resposta de outro operador', async ({ page }) => {
  await login(page)
  await history(page)
  await page.route('**/api/saidas/103', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    body.dados.registrado_por_id = 2
    await route.fulfill({ json: body })
  })
  await page.getByRole('button', { name: 'Ver detalhes da saída HIS1A23' }).click()
  await expect(page.getByRole('alert')).toContainText('Esta saída não faz parte do seu histórico.')
  await expect(page.getByRole('region', { name: 'Dados da saída' })).toHaveCount(0)
})

test('troca de conta em outra aba limpa a identidade e o histórico', async ({ page, context }) => {
  await login(page)
  await history(page)
  await expect(page.getByRole('article')).toHaveCount(2)
  const otherTab = await context.newPage()
  await otherTab.goto('/mobile/')
  await expect(otherTab.getByRole('article', { name: 'Veículo TST1A23' })).toBeVisible()
  await history(otherTab)
  await otherTab.getByRole('button', { name: 'Entrar novamente', exact: true }).click()
  await enterCredentials(otherTab, 'teste2@example.invalid')
  await expect(otherTab.getByRole('article')).toHaveCount(1)
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(0)
})

for (const width of [320, 375, 390, 430]) {
test(`histórico compacto em ${width}px com destino longo e detalhe completo`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 844 })
  await login(page)
  const longDestination = 'Centro de distribuição regional — acesso pelo portão lateral, próximo à unidade de manutenção e ao depósito de materiais, setor de recebimento de mercadorias. Referência: ' + 'A'.repeat(80)
  await page.route('**/api/saidas?status=ENCERRADA', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    body.dados.find((item: { id: string }) => item.id === '103').destino = longDestination
    await route.fulfill({ json: body })
  })
  await page.route('**/api/saidas/103', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    body.dados.destino = longDestination
    await route.fulfill({ json: body })
  })
  await history(page)
  await expect(page.getByRole('article')).toHaveCount(2)
  const card = page.getByRole('article').nth(0)
  await expect(card).toContainText(longDestination)
  const dimensions = await card.evaluate((element) => {
    const destination = element.querySelector('.history-destination dd')!
    const style = getComputedStyle(destination)
    return { height: element.getBoundingClientRect().height, destinationHeight: destination.getBoundingClientRect().height, lineHeight: parseFloat(style.lineHeight), actionHeight: element.querySelector('button')!.getBoundingClientRect().height }
  })
  expect(dimensions.height).toBeLessThan(190)
  expect(dimensions.destinationHeight).toBeLessThanOrEqual(dimensions.lineHeight * 2 + 1)
  expect(dimensions.actionHeight).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath(`minhas-saidas-${width}.png`), fullPage: true })
  await card.getByRole('button', { name: 'Ver detalhes da saída HIS1A23' }).click()
  const detail = page.getByRole('region', { name: 'Dados da saída' })
  await expect(detail).toContainText(longDestination)
  await expect(detail).toContainText('06/12/2026 às 10:00')
  await expect(detail).toContainText('06/12/2026 às 11:00')
  await expect(detail).toContainText('100,5 km')
  await expect(detail).toContainText('120,7 km')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath(`detalhe-historico-${width}.png`), fullPage: true })
})
}
