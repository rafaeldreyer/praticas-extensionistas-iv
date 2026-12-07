import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, errorMessage, request, type Saida, type Usuario } from './api'
import { NewDeparture, DepartureDetail } from './DepartureForms'
import { MyDepartures, useMyDepartures } from './MyDepartures'
import { departureTime } from './format'

type Screen = 'checking' | 'login' | 'departures'
type View = { name: 'list' | 'new' | 'history' } | { name: 'detail'; id: string; source: 'list' | 'history' }
type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: Saida[]; updatedAt: Date }

function Icon({ name, className = '' }: { name: 'car' | 'refresh' | 'exit' | 'arrow' | 'check' | 'alert'; className?: string }) {
  const paths = {
    car: <><path d="m5 10 2-5h10l2 5v9H5zM5 10h14M7 19v2m10-2v2M8 14h1m6 0h1" /></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6.1 6.1A8 8 0 0 1 20 12M4 12a8 8 0 0 0 13.9 5.9" /></>,
    exit: <><path d="M10 4H4v16h6m5-12 4 4-4 4m-7-4h11" /></>,
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    check: <path d="m5 12 4 4L19 6" />,
    alert: <><path d="M12 8v5m0 3h.01M12 3 2 21h20z" /></>,
  }
  return <svg className={className} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function Brand({ busy }: { busy: boolean }) {
  return <a className="brand" href="/mobile/" aria-label="Controle de Frota — início" aria-disabled={busy || undefined} tabIndex={busy ? -1 : undefined} onClick={(event) => { if (busy) event.preventDefault() }}>
    <span className="brand-symbol"><Icon name="car" /></span>
    <span>Controle de Frota<small>PORTARIA</small></span>
  </a>
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('checking')
  const [user, setUser] = useState<Usuario | null>(null)
  const [view, setView] = useState<View>({ name: 'list' })
  const [success, setSuccess] = useState('')
  const [list, setList] = useState<ListState>({ status: 'loading' })
  const [reload, setReload] = useState(0)
  const [notice, setNotice] = useState('')
  const [loginError, setLoginError] = useState('')
  const [logoutError, setLogoutError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const hasSession = useRef(false)
  const historyAfterLogin = useRef(false)
  const sessionEvents = useRef<BroadcastChannel | null>(null)
  const queryEnabled = screen !== 'login'

  useEffect(() => { heading.current?.focus() }, [screen, view.name])

  const leaveSession = useCallback((message: string) => {
    hasSession.current = false
    historyAfterLogin.current = false
    setUser(null)
    setList({ status: 'loading' })
    setEmail('')
    setPassword('')
    setNotice(message)
    setLoginError('')
    setLogoutError('')
    setSuccess('')
    setView({ name: 'list' })
    setScreen('login')
  }, [])

  const onUnauthorized = useCallback(() => {
    leaveSession('Sua sessão expirou. Entre novamente para continuar.')
  }, [leaveSession])

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel('frota-portaria-session')
    sessionEvents.current = channel
    channel.onmessage = () => leaveSession('A conta foi alterada em outra aba. Entre novamente para continuar.')
    return () => { channel.close(); sessionEvents.current = null }
  }, [leaveSession])

  const currentUserId = user === null ? null : String(user.id)
  const history = useMyDepartures(currentUserId, reload, onUnauthorized)

  useEffect(() => {
    if (!queryEnabled) return
    const controller = new AbortController()
    const wasAuthenticated = hasSession.current
    setList({ status: 'loading' })
    request<Saida[]>('saidas?status=ABERTA', { signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return
        if (!Array.isArray(items)) throw new Error('A API retornou uma lista inválida. Tente novamente.')
        hasSession.current = true
        setList({ status: 'ready', items, updatedAt: new Date() })
        setScreen('departures')
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          leaveSession(wasAuthenticated ? 'Sua sessão expirou. Entre novamente para continuar.' : '')
        } else {
          setList({ status: 'error', message: errorMessage(error) })
        }
      })
    return () => controller.abort()
  }, [queryEnabled, reload, leaveSession])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setLoginError('')
    setNotice('')
    try {
      const identity = await request<Usuario>('login', { method: 'POST', body: { email: email.trim(), senha: password } })
      if (!identity || !['string', 'number'].includes(typeof identity.id) || String(identity.id) === '') {
        throw new Error('Não foi possível identificar sua conta. Tente entrar novamente.')
      }
      setUser(identity)
      sessionEvents.current?.postMessage('changed')
      hasSession.current = true
      setPassword('')
      setView({ name: historyAfterLogin.current ? 'history' : 'list' })
      historyAfterLogin.current = false
      setScreen('departures')
    } catch (error) {
      setLoginError(errorMessage(error))
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    if (busy) return
    setBusy(true)
    setLoggingOut(true)
    setLogoutError('')
    try {
      await request('logout', { method: 'POST', body: {} })
      sessionEvents.current?.postMessage('changed')
      leaveSession('Você saiu da sua conta.')
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        leaveSession('Sua sessão expirou. Entre novamente para continuar.')
      } else {
        setLogoutError(`Não foi possível sair. ${errorMessage(error)}`)
      }
    } finally {
      setLoggingOut(false)
      setBusy(false)
    }
  }

  function operationSaved(message: string) {
    setSuccess(message)
    setList({ status: 'loading' })
    setView({ name: 'list' })
    setReload((value) => value + 1)
  }

  function backToList() {
    const destination = view.name === 'detail' ? view.source : 'list'
    setView({ name: destination === 'history' ? 'history' : 'list' })
    setReload((value) => value + 1)
  }

  function identifyForHistory() {
    leaveSession('Entre novamente para identificar sua conta e consultar seu histórico.')
    historyAfterLogin.current = true
  }

  const inHistory = view.name === 'history' || (view.name === 'detail' && view.source === 'history')

  const formProps = { busy, onBack: backToList, onSaved: operationSaved, onUnauthorized, onBusyChange: setBusy }

  const loading = list.status === 'loading'

  return <div className="app">
    <header className="topbar"><div className="topbar-inner">
      <Brand busy={busy} />
      {screen === 'departures' && <button className="logout" onClick={logout} disabled={busy}>
        <Icon name="exit" />{loggingOut ? 'Saindo…' : 'Sair'}
      </button>}
    </div></header>

    <main className={screen === 'login' ? 'main login-main' : 'main'}>
      {screen === 'departures' && <nav className="section-nav" aria-label="Portaria">
        <button aria-current={!inHistory ? 'page' : undefined} disabled={busy} onClick={() => { setSuccess(''); setLogoutError(''); setView({ name: 'list' }); setReload((value) => value + 1) }}>Saídas abertas</button>
        <button aria-current={inHistory ? 'page' : undefined} disabled={busy} onClick={() => { setSuccess(''); setLogoutError(''); setView({ name: 'history' }); history.refresh() }}>Minhas saídas</button>
      </nav>}
      {screen === 'departures' && logoutError && <p className="error logout-error" role="alert">{logoutError}</p>}
      {screen === 'login' ? <>
        <section className="welcome" aria-labelledby="page-title">
          <span className="eyebrow">CONTROLE NA PALMA DA MÃO</span>
          <h1 id="page-title" tabIndex={-1} ref={heading}>Bem-vindo<br />à portaria.</h1>
          <p>Acesse sua conta para acompanhar<br className="desktop-break" /> os veículos em saída.</p>
        </section>
        <section className="login-panel" aria-label="Acesso à portaria">
          <div className="panel-title"><span className="accent-line" /><h2>Entre na sua conta</h2></div>
          {notice && <p className="notice" role="status">{notice}</p>}
          <form onSubmit={login} aria-busy={busy}>
            <label htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} maxLength={150} required placeholder="Seu e-mail de acesso" value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} />
            <label htmlFor="password">Senha</label>
            <input id="password" name="senha" type="password" autoComplete="current-password" required placeholder="Sua senha" value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
            {loginError && <p className="error" role="alert">{loginError}</p>}
            <button className="primary login-submit" type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}{busy ? <span className="spinner" /> : <Icon name="arrow" />}</button>
          </form>
          <p className="login-footnote">Acesso exclusivo à equipe de portaria.</p>
        </section>
      </> : screen === 'checking' ? <section className="session-panel" aria-labelledby="page-title">
        <span className="eyebrow">PORTARIA</span>
        <h1 id="page-title" tabIndex={-1} ref={heading}>Preparando seu acesso</h1>
        {list.status === 'error' ? <>
          <div className="state-panel" role="alert"><Icon name="alert" /><h2>Não foi possível conectar</h2><p>{list.message}</p></div>
          <button className="primary" onClick={() => setReload((value) => value + 1)}><Icon name="refresh" />Tentar novamente</button>
          <button className="text-button" onClick={() => setScreen('login')}>Ir para o login</button>
        </> : <p className="loading-text" role="status"><span className="spinner" />Verificando sua sessão…</p>}
      </section> : view.name === 'new' ? <NewDeparture {...formProps} /> : view.name === 'history' ? <MyDepartures state={history.state} userName={user?.nome} busy={busy} onRefresh={history.refresh} onIdentify={identifyForHistory} onDetail={(id) => setView({ name: 'detail', id, source: 'history' })} /> : view.name === 'detail' ? <DepartureDetail key={`${view.source}-${view.id}`} id={view.id} historyUserId={view.source === 'history' ? currentUserId : undefined} {...formProps} /> : <>
        <section className="page-heading" aria-labelledby="page-title">
          <span className="eyebrow">ACOMPANHAMENTO DA FROTA</span>
          <div className="title-row"><h1 id="page-title" tabIndex={-1} ref={heading}>Saídas abertas</h1>
            {list.status === 'ready' && <span className="count" aria-label={`${list.items.length} saídas abertas`}>{list.items.length}</span>}
          </div>
          <p>Veículos que ainda não retornaram.</p>
          <button className="primary new-departure" disabled={busy} onClick={() => { setSuccess(''); setLogoutError(''); setView({ name: 'new' }) }}>+ Nova saída</button>
        </section>
        {success && <p className="notice" role="status">{success}</p>}
        <div className="list-toolbar">
          <span>{list.status === 'ready' ? `Atualizado às ${list.updatedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Consulta de saídas'}</span>
          <button className="refresh" disabled={loading || busy} onClick={() => { setLogoutError(''); setReload((value) => value + 1) }}><Icon name="refresh" />Atualizar</button>
        </div>
        <section aria-label="Lista de saídas abertas" aria-busy={loading}>
          {loading && <div className="state-panel" role="status"><span className="spinner" /><h2>Buscando saídas…</h2><p>Aguarde enquanto consultamos a frota.</p></div>}
          {list.status === 'error' && <div className="state-panel" role="alert"><span className="state-icon warning"><Icon name="alert" /></span><h2>Não foi possível carregar</h2><p>{list.message}</p><button className="primary" onClick={() => setReload((value) => value + 1)} disabled={busy}><Icon name="refresh" />Tentar novamente</button></div>}
          {list.status === 'ready' && (list.items.length === 0 ? <div className="state-panel" role="status"><span className="state-icon"><Icon name="check" /></span><h2>Nenhuma saída aberta</h2><p>Não há veículos aguardando retorno.<br />Use Atualizar para consultar novamente.</p></div> : <ul className="departure-list">{list.items.map((item) => <li key={item.id}><article className="departure-card" data-saida-id={String(item.id)} aria-label={`Veículo ${item.placa}`}>
            <div className="card-heading"><div className="vehicle"><span className="vehicle-icon"><Icon name="car" /></span><div><span className="field-caption">PLACA</span><h2>{item.placa}</h2></div></div><span className="status-badge"><span />Em saída</span></div>
            <dl><div><dt>Motorista</dt><dd>{item.motorista}</dd></div><div><dt>Destino</dt><dd>{item.destino}</dd></div><div className="departure-time"><dt>Saída</dt><dd><time dateTime={item.data_hora_saida.replace(' ', 'T')}>{departureTime(item.data_hora_saida)}</time></dd></div></dl>
            <button className="detail-button" aria-label={`Ver detalhe da saída ${item.placa}`} disabled={busy} onClick={() => { setSuccess(''); setLogoutError(''); setView({ name: 'detail', id: String(item.id), source: 'list' }) }}>Ver detalhe e registrar retorno <Icon name="arrow" /></button>
          </article></li>)}</ul>)}
        </section>
        <p className="data-footnote">Horários de saída no fuso da API.<br />As informações são atualizadas ao consultar.</p>
      </>}
    </main>
    <footer className="footer">CONTROLE DE FROTA<span>·</span>PORTARIA</footer>
  </div>
}
