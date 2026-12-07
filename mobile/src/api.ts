export interface Usuario {
  id: number | string
  nome: string
  email?: string
  perfil: 'PORTEIRO' | 'ADMINISTRADOR'
}

export interface Saida {
  id: number | string
  placa: string
  motorista: string
  destino: string
  data_hora_saida: string
  veiculo_id: number | string
  motorista_id: number | string
  registrado_por_id: number | string
  encerrado_por_id: number | string | null
  data_hora_retorno: string | null
  quilometragem_saida: number | string
  observacao_saida: string | null
  status: 'ABERTA' | 'ENCERRADA' | 'CANCELADA'
  quilometragem_retorno: number | string | null
  observacao_retorno: string | null
}

export interface Veiculo {
  id: number | string
  placa: string
  modelo: string
  status: 'DISPONIVEL' | 'EM_USO' | 'MANUTENCAO' | 'INATIVO'
  quilometragem_atual: number | string
}

export interface Motorista {
  id: number | string
  nome: string
  categoria_cnh: string
  validade_cnh: string
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'PATCH'
  body?: object
  signal?: AbortSignal
}

export async function request<T>(path: string, options: Options = {}): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  options.signal?.addEventListener('abort', abort, { once: true })
  if (options.signal?.aborted) abort()
  const timeout = window.setTimeout(abort, 15_000)

  try {
    const response = await fetch(`/api/${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    })
    if (response.status === 204) return undefined as T
    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      throw new ApiError(response.status,
        typeof payload?.erro === 'string' ? payload.erro : 'Não foi possível concluir a solicitação. Tente novamente.')
    }
    if (!payload || typeof payload !== 'object' || !('dados' in payload)) {
      throw new Error('A API retornou uma resposta inválida. Tente novamente.')
    }
    return payload.dados as T
  } catch (error) {
    if (options.signal?.aborted) throw error
    if (controller.signal.aborted) throw new Error('A conexão demorou demais. Tente novamente.')
    if (error instanceof TypeError) throw new Error('Não foi possível conectar à API. Verifique sua conexão e tente novamente.')
    throw error
  } finally {
    window.clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abort)
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Não foi possível concluir a solicitação. Tente novamente.'
}
