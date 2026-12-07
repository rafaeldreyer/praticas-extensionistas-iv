import { expect, test, type Page } from '@playwright/test'
import type { Saida } from '../src/api'

async function login(page: Page) {
  await page.goto('/mobile/')
  await page.getByLabel('E-mail', { exact: true }).fill('teste@example.invalid')
  await page.getByLabel('Senha', { exact: true }).fill('valor-sintetico-do-teste')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('article', { name: 'Veículo TST1A23' })).toBeVisible()
}

async function openHistory(page: Page) {
  await page.getByRole('button', { name: 'Minhas saídas', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Minhas saídas', exact: true })).toBeVisible()
}

test('IDs em texto/número são únicos e atualizar substitui a resposta anterior', async ({ page }) => {
  await login(page)
  let snapshot = 0
  await page.route('**/api/saidas?status=ENCERRADA', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    const current: Saida = body.dados.find((item: Saida) => String(item.id) === '103')
    body.dados = snapshot === 0
      ? [current, { ...current, id: 103 }, body.dados.find((item: Saida) => String(item.id) === '101')]
      : [{ ...current, destino: 'Joaçaba — portão lateral' }, { ...current, id: 103, destino: 'Joaçaba — portão lateral' }]
    await route.fulfill({ json: body })
  })
  await openHistory(page)
  await expect(page.getByRole('article')).toHaveCount(2)
  await expect(page.locator('article[data-saida-id="103"]')).toHaveCount(1)
  await expect(page.locator('article[data-saida-id="101"]')).toHaveCount(1)
  await expect(page.getByLabel('2 saídas encerradas', { exact: true })).toBeVisible()
  snapshot = 1
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.locator('article[data-saida-id="103"]')).toContainText('Joaçaba — portão lateral')
  await expect(page.locator('article[data-saida-id="101"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByLabel('1 saídas encerradas', { exact: true })).toBeVisible()
})

test.describe('Horários preservados mesmo com outro fuso no celular', () => {
  test.use({ timezoneId: 'Asia/Tokyo' })

  test('duas viagens iguais no mesmo dia ficam separadas pelo ID e agrupadas uma vez pela data de saída', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 844 })
    await login(page)
    let trips: Saida[] = []
    await page.route('**/api/saidas?status=ENCERRADA', async (route) => {
      const response = await route.fetch()
      const body = await response.json()
      const base: Saida = body.dados.find((item: Saida) => String(item.id) === '103')
      // Same vehicle, driver, destination and day. The API IDs identify the trips.
      trips = [
        { ...base, id: '103', destino: 'Joaçaba', data_hora_saida: '2026-12-06 09:15:00', data_hora_retorno: '2026-12-07 00:20:00' },
        { ...base, id: 104, destino: 'Joaçaba', data_hora_saida: '2026-12-06 16:44:00', data_hora_retorno: '2026-12-06 17:10:00' },
      ]
      await route.fulfill({ json: { dados: trips } })
    })
    await page.route(/\/api\/saidas\/(103|104)$/, (route) => {
      const id = route.request().url().split('/').at(-1)
      return route.fulfill({ json: { dados: trips.find((item) => String(item.id) === id) } })
    })
    await openHistory(page)
    await expect(page.getByRole('article')).toHaveCount(2)
    await expect(page.getByRole('region', { name: 'Saídas de 06/12/2026', exact: true })).toHaveCount(1)
    await expect(page.getByRole('heading', { name: '06/12/2026', exact: true })).toHaveCount(1)
    await expect(page.getByRole('heading', { name: '07/12/2026', exact: true })).toHaveCount(0)
    await expect(page.getByRole('article').nth(0)).toHaveAttribute('data-saida-id', '104')
    await expect(page.getByRole('article').nth(1)).toHaveAttribute('data-saida-id', '103')
    await expect(page.locator('article[data-saida-id="104"]')).toContainText('Saída 16:44')
    await expect(page.locator('article[data-saida-id="103"]')).toContainText('Saída 09:15')
    await expect(page.getByRole('article').getByText('Joaçaba', { exact: true })).toHaveCount(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('duas-viagens-375.png'), fullPage: true })
    await page.locator('article[data-saida-id="103"]').getByRole('button').click()
    const summary = page.getByRole('region', { name: 'Dados da saída' })
    await expect(summary).toContainText('06/12/2026 às 09:15')
    await expect(summary).toContainText('07/12/2026 às 00:20')
    await expect(summary).toContainText('100,5 km')
    await expect(summary).toContainText('120,7 km')
  })
})
