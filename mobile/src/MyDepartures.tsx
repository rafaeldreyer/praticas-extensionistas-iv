import { useEffect, useRef, useState } from 'react'
import { ApiError, errorMessage, request, type Saida } from './api'
import { departureDate, departureHour } from './format'

type HistoryState =
  | { owner: string | null; status: 'loading' }
  | { owner: string; status: 'error'; message: string }
  | { owner: string; status: 'ready'; items: Saida[]; updatedAt: Date }

export function useMyDepartures(userId: string | null, version: number, onUnauthorized: () => void) {
  const [state, setState] = useState<HistoryState>({ owner: null, status: 'loading' })
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setState({ owner: userId, status: 'loading' })
    if (userId === null) return () => controller.abort()
    request<Saida[]>('saidas?status=ENCERRADA', { signal: controller.signal }).then((items) => {
      if (controller.signal.aborted) return
      if (!Array.isArray(items)) throw new Error('A API retornou uma lista inválida. Tente novamente.')
      // Match identifiers as text: PHP/MySQL can serialize IDs as strings or numbers.
      // Ownership belongs to the opening operator, regardless of who closed it.
      // A new map for each response replaces the previous snapshot. Only the ID
      // defines a record: separate trips can share every other displayed field.
      const byId = new Map<string, Saida>()
      for (const item of items) {
        if (item.status === 'ENCERRADA' && String(item.registrado_por_id) === userId) byId.set(String(item.id), item)
      }
      const own = [...byId.values()]
      own.sort((a, b) => b.data_hora_saida.localeCompare(a.data_hora_saida))
      setState({ owner: userId, status: 'ready', items: own, updatedAt: new Date() })
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) onUnauthorized()
      else setState({ owner: userId, status: 'error', message: errorMessage(failure) })
    })
    return () => controller.abort()
  }, [userId, version, refresh, onUnauthorized])

  // Hide the previous owner's data immediately, before the effect runs.
  const visible: HistoryState = userId !== null && state.owner === userId ? state : { owner: userId, status: 'loading' }
  return { state: visible, refresh: () => setRefresh((value) => value + 1) }
}

interface Props {
  state: HistoryState
  userName?: string
  busy: boolean
  onRefresh: () => void
  onIdentify: () => void
  onDetail: (id: string) => void
}

export function MyDepartures({ state, userName, busy, onRefresh, onIdentify, onDetail }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const days = new Map<string, Saida[]>()
  if (state.status === 'ready') {
    for (const item of state.items) {
      const day = item.data_hora_saida.slice(0, 10)
      const group = days.get(day)
      if (group) group.push(item)
      else days.set(day, [item])
    }
  }
  return <>
    <section className="page-heading" aria-labelledby="page-title">
      <span className="eyebrow">SEU HISTÓRICO</span>
      <div className="title-row"><h1 id="page-title" tabIndex={-1} ref={heading}>Minhas saídas</h1>
        {state.status === 'ready' && <span className="count" aria-label={`${state.items.length} saídas encerradas`}>{state.items.length}</span>}
      </div>
      <p>Saídas que você registrou e já foram encerradas.</p>
      {userName && <p className="current-operator">Operador: <strong>{userName}</strong></p>}
    </section>
    {state.owner === null ? <section className="state-panel form-state" aria-label="Identificação da conta">
      <h2>Confirme sua conta</h2><p>Entre novamente para identificar sua conta e consultar seu histórico.</p>
      <button className="primary" onClick={onIdentify} disabled={busy}>Entrar novamente</button>
    </section> : <>
      <div className="list-toolbar"><span>{state.status === 'ready' ? `Atualizado às ${state.updatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Consulta do histórico'}</span>
        <button className="refresh" onClick={onRefresh} disabled={state.status === 'loading' || busy}>Atualizar</button>
      </div>
      <section aria-label="Histórico de minhas saídas" aria-busy={state.status === 'loading'}>
        {state.status === 'loading' && <div className="state-panel" role="status"><span className="spinner" /><h2>Buscando seu histórico…</h2><p>Aguarde enquanto consultamos suas saídas.</p></div>}
        {state.status === 'error' && <div className="state-panel" role="alert"><h2>Não foi possível carregar o histórico</h2><p>{state.message}</p><button className="primary" onClick={onRefresh} disabled={busy}>Tentar novamente</button></div>}
        {state.status === 'ready' && (state.items.length === 0 ? <div className="state-panel" role="status"><h2>Nenhuma saída encerrada</h2><p>Você ainda não tem saídas encerradas registradas nesta conta.</p></div> : [...days].map(([day, items]) => <section className="history-day" key={day} aria-label={`Saídas de ${departureDate(day)}`}>
          <h2 className="history-day-title"><time dateTime={day}>{departureDate(day)}</time></h2>
          <ul className="departure-list history-list">{items.map((item) => <li key={String(item.id)}><article className="departure-card history-card" data-saida-id={String(item.id)} aria-label={`Saída encerrada ${item.placa}`}>
          <div className="history-card-heading"><h3>{item.placa}</h3><time dateTime={item.data_hora_saida.replace(' ', 'T')}>Saída {departureHour(item.data_hora_saida)}</time></div>
          <dl className="history-card-data">
            <div className="history-destination"><dt className="visually-hidden">Destino</dt><dd>{item.destino}</dd></div>
            <div className="history-driver"><dt>Motorista</dt><dd>{item.motorista}</dd></div>
          </dl>
          <button className="detail-button history-detail-button" aria-label={`Ver detalhes da saída ${item.placa}`} disabled={busy} onClick={() => onDetail(String(item.id))}>Ver detalhes <span aria-hidden="true">→</span></button>
        </article></li>)}</ul></section>))}
      </section>
    </>}
  </>
}
