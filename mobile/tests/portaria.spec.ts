import { expect, test, type Page } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/mobile/')
  await page.getByLabel('E-mail', { exact: true }).fill('teste@example.invalid')
  await page.getByLabel('Senha', { exact: true }).fill('valor-sintetico-do-teste')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Saídas abertas', exact: true })).toBeVisible()
}

test('login envia JSON, usa cookie PHP, restaura a sessão e logout envia {}', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const loginRequest = page.waitForRequest((req) => req.url().endsWith('/api/login'))
  await login(page)
  expect((await loginRequest).postDataJSON()).toEqual({ email: 'teste@example.invalid', senha: 'valor-sintetico-do-teste' })
  const card = page.getByRole('article', { name: 'Veículo TST1A23' })
  await expect(card).toContainText('Motorista de demonstração')
  await expect(card).toContainText('Unidade Centro')
  await expect(card).toContainText('06/12/2026 às 08:35')
  const cookies = await context.cookies('http://127.0.0.1:4173/api/saidas')
  expect(cookies).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'PHPSESSID', path: '/api', httpOnly: true })]))
  expect(await page.evaluate(() => document.cookie)).not.toContain('PHPSESSID')
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 })
  await page.reload()
  await expect(card).toBeVisible()
  const logoutRequest = page.waitForRequest((req) => req.url().endsWith('/api/logout'))
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  expect((await logoutRequest).postData()).toBe('{}')
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Você saiu')
  expect((await context.request.get('/api/saidas?status=ABERTA')).status()).toBe(401)
  expect(errors).toEqual([])
})

test('lista vazia, erro e recuperação ao atualizar', async ({ page }) => {
  await login(page)
  await expect(page.getByRole('article')).toBeVisible()
  await page.route('**/api/saidas?status=ABERTA', (route) => route.fulfill({ json: { dados: [] } }))
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Nenhuma saída aberta' })).toBeVisible()
  await page.unroute('**/api/saidas?status=ABERTA')
  await page.route('**/api/saidas?status=ABERTA', (route) => route.abort('connectionrefused'))
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Verifique sua conexão')
  await expect(page.getByRole('article')).toHaveCount(0)
  await page.unroute('**/api/saidas?status=ABERTA')
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).click()
  await expect(page.getByRole('article')).toBeVisible()
})

test('401 ao atualizar retorna ao login e limpa a listagem', async ({ page, context }) => {
  await login(page)
  await expect(page.getByRole('article')).toBeVisible()
  await context.clearCookies()
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.getByLabel('Senha', { exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Sua sessão expirou')
  await expect(page.getByRole('article')).toHaveCount(0)
})

test('login inválido mostra erro sem guardar senha e permite repetir', async ({ page }) => {
  await page.goto('/mobile/')
  await page.route('**/api/login', (route) => route.fulfill({ status: 401, json: { erro: 'E-mail ou senha inválidos.' } }))
  await page.getByLabel('E-mail', { exact: true }).fill('teste@example.invalid')
  await page.getByLabel('Senha', { exact: true }).fill('incorreta')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha inválidos.')
  await expect(page.getByLabel('Senha', { exact: true })).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeEnabled()
})

test('logout com erro mantém a tela e permite tentar novamente; 401 encerra a interface', async ({ page }) => {
  await login(page)
  await page.route('**/api/logout', (route) => route.abort('connectionrefused'))
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Não foi possível sair')
  await expect(page.getByRole('article')).toBeVisible()
  await page.unroute('**/api/logout')
  await page.route('**/api/logout', (route) => route.fulfill({ status: 401, json: { erro: 'Sessão inválida.' } }))
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible()
})

test('mostra carregamento enquanto a listagem está pendente', async ({ page }) => {
  await login(page)
  await expect(page.getByRole('article')).toBeVisible()
  let release!: () => void
  const pending = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/saidas?status=ABERTA', async (route) => { await pending; await route.continue() })
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Buscando saídas')
  await expect(page.getByRole('button', { name: 'Atualizar', exact: true })).toBeDisabled()
  release()
  await expect(page.getByRole('article')).toBeVisible()
})

test('falha ao verificar sessão oferece nova tentativa e acesso ao login', async ({ page }) => {
  await page.route('**/api/saidas?status=ABERTA', (route) => route.abort('connectionrefused'))
  await page.goto('/mobile/')
  await expect(page.getByRole('alert')).toContainText('Não foi possível conectar')
  await page.getByRole('button', { name: 'Ir para o login' }).click()
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible()
})

test('layout funciona em 320px sem rolagem horizontal', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/mobile/')
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('login-320.png'), fullPage: true })
  await login(page)
  await expect(page.getByRole('article')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('saidas-320.png'), fullPage: true })
})

test.describe('PWA instalada', () => {
  test.use({ serviceWorkers: 'allow' })

test('PWA em /mobile/ abre shell offline sem servir dados da API em cache', async ({ page, context }) => {
  await login(page)
  await expect(page.getByRole('article')).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }))
    }
  })
  const manifest = await (await context.request.get('/mobile/manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ start_url: '/mobile/', scope: '/mobile/', display: 'standalone' })
  const cachedUrls = await page.evaluate(async () => {
    const result: string[] = []
    for (const name of await caches.keys()) for (const req of await (await caches.open(name)).keys()) result.push(req.url)
    return result
  })
  expect(cachedUrls.some((url) => new URL(url).pathname.startsWith('/api/'))).toBe(false)
  expect(cachedUrls.some((url) => new URL(url).pathname === '/mobile/index.html')).toBe(true)
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Verifique sua conexão')
  await expect(page.getByRole('article')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Preparando seu acesso' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Não foi possível conectar')
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Tentar novamente', exact: true }).click()
  await expect(page.getByRole('article')).toBeVisible()
})
})
