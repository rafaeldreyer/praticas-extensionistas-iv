import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, errorMessage, request, type Motorista, type Saida, type Veiculo } from './api'
import { departureTime, formatMileage, normalizeMileage } from './format'

interface Props {
  busy: boolean
  onBack: () => void
  onSaved: (message: string) => void
  onUnauthorized: () => void
  onBusyChange: (busy: boolean) => void
}

type Resource<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T }

function useSave({ busy, onBusyChange, onSaved, onUnauthorized }: Props) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)

  async function save(action: () => Promise<unknown>, message: string) {
    // Synchronous lock also covers two submit events before React renders.
    if (pending.current || busy) return
    pending.current = true
    setSaving(true)
    onBusyChange(true)
    setError('')
    try {
      await action()
      onSaved(message)
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onUnauthorized()
      else setError(errorMessage(failure))
    } finally {
      pending.current = false
      setSaving(false)
      onBusyChange(false)
    }
  }
  return { saving, error, save }
}

function FormHeading({ title, subtitle, onBack, disabled, backLabel = 'Saídas abertas' }: { title: string; subtitle: string; onBack: () => void; disabled: boolean; backLabel?: string }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  return <>
    <button className="back-button" onClick={onBack} disabled={disabled}>← {backLabel}</button>
    <section className="page-heading" aria-labelledby="page-title">
      <span className="eyebrow">OPERAÇÃO DA PORTARIA</span>
      <h1 id="page-title" tabIndex={-1} ref={heading}>{title}</h1>
      <p>{subtitle}</p>
    </section>
  </>
}

function LoadError({ message, retry, disabled }: { message: string; retry: () => void; disabled: boolean }) {
  return <div className="state-panel form-state" role="alert">
    <h2>Não foi possível carregar</h2><p>{message}</p>
    <button className="primary" onClick={retry} disabled={disabled}>Tentar novamente</button>
  </div>
}

export function NewDeparture(props: Props) {
  const [options, setOptions] = useState<Resource<{ vehicles: Veiculo[]; drivers: Motorista[] }>>({ status: 'loading' })
  const [reload, setReload] = useState(0)
  const [vehicle, setVehicle] = useState('')
  const [driver, setDriver] = useState('')
  const [mileage, setMileage] = useState('')
  const [destination, setDestination] = useState('')
  const [notes, setNotes] = useState('')
  const { saving, error, save } = useSave(props)
  const locked = saving || props.busy
  const { onUnauthorized } = props

  useEffect(() => {
    const controller = new AbortController()
    setOptions({ status: 'loading' })
    Promise.all([
      request<Veiculo[]>('veiculos', { signal: controller.signal }),
      request<Motorista[]>('motoristas', { signal: controller.signal }),
    ]).then(([vehicles, drivers]) => {
      if (controller.signal.aborted) return
      if (!Array.isArray(vehicles) || !Array.isArray(drivers)) throw new Error('A API retornou opções inválidas. Tente novamente.')
      setOptions({ status: 'ready', data: { vehicles: vehicles.filter((item) => item.status === 'DISPONIVEL'), drivers } })
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) onUnauthorized()
      else setOptions({ status: 'error', message: errorMessage(failure) })
      controller.abort()
    })
    return () => controller.abort()
  }, [reload, onUnauthorized])

  function selectVehicle(id: string) {
    setVehicle(id)
    const selected = options.status === 'ready' ? options.data.vehicles.find((item) => String(item.id) === id) : undefined
    setMileage(selected ? String(selected.quilometragem_atual).replace('.', ',') : '')
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save(async () => {
      await request<Saida>('saidas', {
        method: 'POST',
        body: {
          veiculo_id: vehicle,
          motorista_id: driver,
          quilometragem_saida: normalizeMileage(mileage),
          destino: destination.trim(),
          ...(notes.trim() ? { observacao_saida: notes.trim() } : {}),
        },
      })
    }, 'Saída registrada. A lista foi consultada novamente.')
  }

  const empty = options.status === 'ready' && (!options.data.vehicles.length || !options.data.drivers.length)

  return <>
    <FormHeading title="Nova saída" subtitle="Identifique o veículo e o motorista para registrar a saída." onBack={props.onBack} disabled={locked} />
    {options.status === 'loading' && <p className="loading-text" role="status"><span className="spinner" />Consultando veículos e motoristas…</p>}
    {options.status === 'error' && <LoadError message={options.message} retry={() => setReload((value) => value + 1)} disabled={locked} />}
    {options.status === 'ready' && (empty ? <div className="state-panel form-state" role="status">
      <h2>{!options.data.vehicles.length ? 'Nenhum veículo disponível' : 'Nenhum motorista cadastrado'}</h2>
      <p>Atualize a consulta ou retorne à lista de saídas.</p>
      <button className="primary" onClick={() => setReload((value) => value + 1)} disabled={locked}>Atualizar opções</button>
    </div> : <form className="operation-form" onSubmit={submit} aria-busy={saving}>
      <fieldset disabled={locked}>
        <legend className="form-legend">Dados da saída</legend>
        <label htmlFor="vehicle">Veículo disponível</label>
        <select id="vehicle" required value={vehicle} onChange={(event) => selectVehicle(event.target.value)}>
          <option value="">Selecione um veículo</option>
          {options.data.vehicles.map((item) => <option key={item.id} value={String(item.id)}>{item.placa} · {item.modelo}</option>)}
        </select>
        <label htmlFor="driver">Motorista</label>
        <select id="driver" required value={driver} onChange={(event) => setDriver(event.target.value)}>
          <option value="">Selecione um motorista</option>
          {options.data.drivers.map((item) => <option key={item.id} value={String(item.id)}>{item.nome} · CNH {item.categoria_cnh}</option>)}
        </select>
        <p className="field-help">A CNH precisa estar válida e ser compatível com o veículo.</p>
        <label htmlFor="departure-mileage">Quilometragem de saída (km)</label>
        <input id="departure-mileage" type="text" inputMode="decimal" required maxLength={13} value={mileage} onChange={(event) => setMileage(event.target.value)} aria-describedby="departure-mileage-help" />
        <p className="field-help" id="departure-mileage-help">Sugestão: odômetro atual do veículo. Até uma casa decimal, por exemplo 125,5.</p>
        <label htmlFor="destination">Destino</label>
        <input id="destination" type="text" required maxLength={255} value={destination} onChange={(event) => setDestination(event.target.value)} placeholder="Para onde o veículo vai?" />
        <label htmlFor="departure-notes">Observação de saída <span className="optional">(opcional)</span></label>
        <textarea id="departure-notes" rows={3} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions"><button className="primary" type="submit" disabled={locked}>{saving ? <><span className="spinner" />Salvando saída…</> : 'Registrar saída'}</button><button className="text-button" type="button" onClick={props.onBack} disabled={locked}>Cancelar</button></div>
    </form>)}
  </>
}

export function DepartureDetail(props: Props & { id: string; historyUserId?: string | null }) {
  const [detail, setDetail] = useState<Resource<Saida>>({ status: 'loading' })
  const [reload, setReload] = useState(0)
  const [mileage, setMileage] = useState('')
  const [notes, setNotes] = useState('')
  const { saving, error, save } = useSave(props)
  const locked = saving || props.busy
  const { id, onUnauthorized, historyUserId } = props

  useEffect(() => {
    const controller = new AbortController()
    setDetail({ status: 'loading' })
    request<Saida>(`saidas/${encodeURIComponent(id)}`, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return
      if (historyUserId !== undefined && (historyUserId === null || data.status !== 'ENCERRADA' || String(data.registrado_por_id) !== historyUserId)) {
        throw new Error('Esta saída não faz parte do seu histórico.')
      }
      if (!controller.signal.aborted) setDetail({ status: 'ready', data })
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) onUnauthorized()
      else setDetail({ status: 'error', message: errorMessage(failure) })
    })
    return () => controller.abort()
  }, [id, reload, onUnauthorized, historyUserId])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save(async () => {
      await request<Saida>(`saidas/${encodeURIComponent(id)}/encerrar`, {
        method: 'PATCH',
        body: {
          quilometragem_retorno: normalizeMileage(mileage),
          ...(notes.trim() ? { observacao_retorno: notes.trim() } : {}),
        },
      })
    }, 'Retorno registrado. A lista foi consultada novamente.')
  }

  return <>
    <FormHeading title="Detalhe da saída" subtitle={historyUserId !== undefined ? 'Consulte os dados e as quilometragens da saída encerrada.' : 'Confira os dados e registre o retorno do veículo.'} onBack={props.onBack} disabled={locked} backLabel={historyUserId !== undefined ? 'Minhas saídas' : 'Saídas abertas'} />
    {detail.status === 'loading' && <p className="loading-text" role="status"><span className="spinner" />Consultando saída…</p>}
    {detail.status === 'error' && <LoadError message={detail.message} retry={() => setReload((value) => value + 1)} disabled={locked} />}
    {detail.status === 'ready' && <>
      <section className="detail-summary" aria-label="Dados da saída">
        <div className="detail-heading"><h2>{detail.data.placa}</h2><span className="status-badge">{detail.data.status === 'ABERTA' ? 'Em saída' : detail.data.status === 'ENCERRADA' ? 'Encerrada' : 'Cancelada'}</span></div>
        <dl><div><dt>Motorista</dt><dd>{detail.data.motorista}</dd></div><div><dt>Destino</dt><dd>{detail.data.destino}</dd></div><div><dt>Quilometragem de saída</dt><dd>{formatMileage(detail.data.quilometragem_saida)}</dd></div><div><dt>Horário de saída</dt><dd>{departureTime(detail.data.data_hora_saida)}</dd></div>
          {detail.data.observacao_saida && <div><dt>Observação de saída</dt><dd className="notes-text">{detail.data.observacao_saida}</dd></div>}
          {detail.data.status === 'ENCERRADA' && <><div><dt>Quilometragem de retorno</dt><dd>{detail.data.quilometragem_retorno !== null ? formatMileage(detail.data.quilometragem_retorno) : 'Não informada'}</dd></div><div><dt>Horário de retorno</dt><dd>{detail.data.data_hora_retorno ? departureTime(detail.data.data_hora_retorno) : 'Não informado'}</dd></div>
            {detail.data.observacao_retorno && <div><dt>Observação de retorno</dt><dd className="notes-text">{detail.data.observacao_retorno}</dd></div>}</>}
        </dl>
      </section>
      {detail.data.status === 'ABERTA' ? <form className="operation-form" onSubmit={submit} aria-busy={saving}>
        <fieldset disabled={locked}>
          <legend className="form-legend">Registrar retorno</legend>
          <label htmlFor="return-mileage">Quilometragem de retorno (km)</label>
          <input id="return-mileage" type="text" inputMode="decimal" required maxLength={13} value={mileage} onChange={(event) => setMileage(event.target.value)} aria-describedby="return-mileage-help" />
          <p className="field-help" id="return-mileage-help">Deve ser igual ou maior que a quilometragem de saída. Até uma casa decimal.</p>
          <label htmlFor="return-notes">Observação de retorno <span className="optional">(opcional)</span></label>
          <textarea id="return-notes" rows={3} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions"><button className="primary" type="submit" disabled={locked}>{saving ? <><span className="spinner" />Salvando retorno…</> : 'Registrar retorno'}</button><button className="text-button" type="button" onClick={() => setReload((value) => value + 1)} disabled={locked}>Atualizar detalhe</button></div>
      </form> : <p className="notice" role="status">{historyUserId !== undefined ? 'Saída encerrada. Este detalhe é apenas para consulta.' : 'Esta saída não está mais aberta. Volte à lista para consultar as saídas atuais.'}</p>}
    </>}
  </>
}
