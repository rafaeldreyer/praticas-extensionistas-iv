# Portaria mobile

Interface mobile do Controle de Frota em React, TypeScript e Vite, preparada como PWA: login, consulta de saídas abertas, nova saída, detalhe, registro de retorno, histórico **Minhas saídas** e logout. Todos os arquivos do aplicativo estão em `mobile/`; o backend PHP existente é usado sem alterações.

## Windows e VS Code

Abra a raiz do repositório no VS Code (a pasta que contém `api/`, `database/` e `mobile/`). Use dois terminais PowerShell. Pré-requisitos: Node.js 20.19+ ou 22.12+, npm, PHP 8.1+ com `pdo_mysql` e MySQL 8+. Use os executáveis `php.exe` e `mysql.exe` pelo PATH ou pelo caminho completo. Confira com `node --version`, `npm.cmd --version`, `php --version` e `php -m`. Para reproduzir a validação já realizada, use a seção **Reiniciar o ambiente isolado no Windows**, abaixo; ela usa o PHP portátil local e uma base de desenvolvimento separada.

### 1. Preparar e iniciar a API

Siga também o [guia da API](../docs/API.md). Em um banco local **novo**, importe o schema e os dados fictícios (não repita em banco já populado):

```powershell
# Na raiz do repositório. Cada comando solicita a senha do administrador MySQL.
mysql.exe -u root -p --execute="source database/schema.sql"
mysql.exe -u root -p --execute="source database/dev/dados.sql"
```

Crie uma conta MySQL para a aplicação com as permissões documentadas em `docs/API.md`: `SELECT` nas quatro tabelas, `INSERT` e `UPDATE` em `saida_veiculo`, `UPDATE` em `veiculo`. A conta MySQL e a conta da portaria são contas distintas.

No primeiro terminal, configure as variáveis para essa sessão do PowerShell e inicie a API:

```powershell
$env:DB_DSN = 'mysql:host=127.0.0.1;dbname=controle_frota;charset=utf8mb4'
$env:DB_USER = Read-Host 'Usuário MySQL da aplicação'
$dbSecret = Read-Host 'Senha MySQL da aplicação' -AsSecureString
$dbCredential = [System.Net.NetworkCredential]::new('', $dbSecret)
$env:DB_PASSWORD = $dbCredential.Password
Remove-Variable dbSecret, dbCredential
$env:SESSION_COOKIE_SECURE = '0' # Somente no desenvolvimento HTTP local.
php -S 127.0.0.1:8000 -t api/public api/public/index.php
```

Mantenha esse terminal aberto. No segundo terminal, confirme a saúde:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/saude
```

O resultado esperado é `dados.status = ok`. Se houver falha, confira as variáveis, a extensão `pdo_mysql`, o serviço MySQL e a importação das tabelas. Ao encerrar o PHP, remova a senha do ambiente desse terminal com `Remove-Item Env:DB_PASSWORD`.

### 2. Iniciar a interface

No segundo terminal, a partir da raiz:

```powershell
cd mobile
npm.cmd ci
npm.cmd run dev -- --host 0.0.0.0
```

Abra **http://localhost:5173/mobile/**. O proxy encaminha `/api/...` para `http://127.0.0.1:8000`, preservando os cookies. Se a API estiver em outra porta, copie `.env.example` para `.env` e ajuste `API_PROXY_TARGET`; reinicie o Vite. Essa variável é exclusiva do servidor de desenvolvimento/preview. O frontend sempre usa URLs relativas `/api/...`.

Use a conta fictícia **`portaria@example.test`** e a senha informada na seção **“Testar com curl”** de [docs/API.md](../docs/API.md). Os dados dessa conta vêm de `database/dev/dados.sql`; o app não preenche nem inclui credenciais de demonstração. Essa conta é somente para uso local.

Depois do login, a interface consulta `GET /api/saidas?status=ABERTA`. O seed contém veículos e motoristas, mas **nenhuma saída**: a tela vazia é o resultado esperado em banco recém-importado. Use **Nova saída** para registrar uma saída real no banco de desenvolvimento; em cada cartão, **Ver detalhe e registrar retorno** abre os dados atuais e o formulário de retorno.

## Operação da portaria — etapa 2

- **Nova saída:** consulta `GET /api/veiculos` e `GET /api/motoristas`. A seleção oferece apenas veículos com status `DISPONIVEL`; escolher um veículo sugere sua `quilometragem_atual`. Informe motorista, quilometragem de saída e destino. A observação é opcional. O envio usa `POST /api/saidas`.
- **Detalhe e retorno:** consulta `GET /api/saidas/{id}` antes de exibir placa, motorista, destino, horário, quilometragem de saída e observação existente. Para uma saída `ABERTA`, informe quilometragem de retorno e observação opcional; o envio usa `PATCH /api/saidas/{id}/encerrar`. Saídas já encerradas/canceladas não oferecem o formulário.
- **Quilometragens:** aceitam vírgula ou ponto, sem separador de milhar e com até uma casa decimal. Por exemplo, `125,5` é enviado como a string JSON `"125.5"`. O app rejeita formatos inválidos; CNH, disponibilidade, categorias e comparação das quilometragens são verificadas pelo backend.
- **Falhas:** mensagens retornadas pelo servidor aparecem na tela e os campos permanecem preenchidos. Falhas de rede permitem tentar novamente. Durante a escrita, um bloqueio síncrono impede envios duplicados e os controles de envio/navegação ficam desativados. Um 401 em qualquer consulta ou escrita protegida limpa a operação e volta ao login.
- **Atualização:** após criar uma saída ou registrar retorno, a lista aberta é consultada novamente na API; não há inserção/remoção otimista. Ao abrir novamente **Nova saída**, veículos e motoristas são consultados outra vez, incluindo disponibilidade e odômetro após o retorno. Rascunhos ficam somente na memória; cancelar, sair ou recarregar descarta os campos.

## Minhas saídas

A navegação da portaria inclui **Saídas abertas** e **Minhas saídas**. O histórico consulta `GET /api/saidas?status=ENCERRADA` e exibe apenas registros cujo `registrado_por_id` corresponde ao ID confirmado pelo `POST /api/login`. Os IDs são comparados como texto, aceitando tanto números quanto strings, sem converter strings de IDs para `Number`. `encerrado_por_id` não define a autoria: uma saída aberta pelo operador A e encerrada pelo B pertence ao histórico do A.

Cada resposta substitui a lista anterior. IDs repetidos são normalizados como texto (`103` e `"103"` representam uma única saída); em caso de repetição na mesma resposta, vale a última ocorrência. Placa, motorista e destino não são usados para eliminar registros: viagens com IDs distintos permanecem separadas, mesmo no mesmo dia e com os mesmos dados.

O histórico é agrupado pelo dia de saída, com a data uma única vez por grupo (`06/12/2026`), mantendo os dias e as viagens mais recentes primeiro. Cada cartão compacto mostra placa, horário de saída (`16:44`), destino, motorista e **Ver detalhes**. Destinos longos ocupam até duas linhas na lista. O detalhe busca novamente o registro na API e mostra o destino completo, saída/retorno em `DD/MM/AAAA às HH:mm`, quilometragens inicial/final e observações. Os horários são formatados a partir do texto enviado pela API, sem conversão de fuso do telefone. O detalhe do histórico também confere status e autoria e não oferece novo retorno para uma saída encerrada. A API mantém sua consulta geral por perfil; o filtro solicitado é aplicado na interface.

Há estados de carregamento, histórico vazio e erro com nova tentativa. O histórico é consultado após salvar uma operação e ao abrir/atualizar a aba, incluindo retornos realizados por outro operador. Identidade e dados ficam apenas na memória, são apagados ao sair/trocar de conta e respostas antigas são canceladas/descartadas. Em navegadores com `BroadcastChannel`, login/logout em outra aba deste app também limpa a identidade e os dados das demais abas.

**Identidade após recarga:** a API existente só retorna o usuário no login e não tem uma rota de sessão como `/api/me`. Assim, a operação de saídas abertas continua sendo restaurada pelo cookie, mas o histórico exige **Entrar novamente** após recarregar o app, para obter o ID real da sessão. O app não infere o operador pelas saídas, não reutiliza um ID salvo no navegador e não persiste credenciais. Após confirmar o login, retorna diretamente a **Minhas saídas**. Uma recuperação automática da identidade após recarga exigiria uma rota de sessão no backend; nenhum endpoint foi adicionado neste trabalho.

### 3. Testar no celular

1. Conecte computador e celular à mesma rede Wi-Fi.
2. Use `ipconfig` para localizar o IPv4 do computador, por exemplo `192.168.1.20`.
3. Com Vite em `--host 0.0.0.0`, acesse `http://192.168.1.20:5173/mobile/` no celular. Permita o acesso do Node à porta 5173 na rede privada do Firewall do Windows, se necessário.
4. Faça login, registre uma saída, confira o cartão, abra o detalhe e registre o retorno. Use também **Atualizar** e **Sair**. O telefone acessa a API pelo proxy do computador; não use `localhost:8000` no celular e não é preciso expor o PHP à rede.

HTTP pelo IP da rede permite testar a interface e a sessão com `SESSION_COOKIE_SECURE=0`, mas o navegador exige um contexto seguro para instalar a PWA e ativar seu service worker. Para testar instalação no celular, publique o build em uma origem **HTTPS confiável pelo celular**, com `/mobile/` e `/api/` nessa mesma origem. No Android/Chrome, use “Instalar aplicativo” ou “Adicionar à tela inicial”; no iOS/Safari, Compartilhar → Adicionar à Tela de Início.

## Build, testes e preview

```powershell
# Dentro de mobile/
npm.cmd run build
npm.cmd run preview -- --host 0.0.0.0
# http://localhost:4173/mobile/
```

O build verifica TypeScript e gera `dist/`, manifesto, ícones e service worker. O preview usa o mesmo proxy para a API local. Em `localhost`, o navegador aceita service worker mesmo por HTTP. O service worker fica desativado no servidor `dev`.

Para executar a suíte de navegador:

```powershell
# Dentro de mobile/; requer a instalação inicial de dependências com npm ci.
npx.cmd playwright install chromium
npm.cmd test
```

Alternativamente, se o Microsoft Edge já estiver instalado:

```powershell
$env:PLAYWRIGHT_CHANNEL = 'msedge'
npm.cmd test
Remove-Item Env:PLAYWRIGHT_CHANNEL
```

Os testes usam o build de produção com viewport mobile. Iniciam um servidor de teste em `127.0.0.1:18080` e o preview em `127.0.0.1:4173`; essas portas devem estar livres. O servidor de teste simula o contrato PHP com cookie `HttpOnly`, sem acessar o banco. A suíte cobre login/JSON/cookie, recuperação de sessão ao recarregar, listagem, carregamento, lista vazia, falha de conexão e recuperação, login inválido, 401, logout com `{}`, falha de logout, layout de 320 px e shell offline sem cache de dados da API. Esses testes **não substituem** a validação com PHP/MySQL reais.

Os testes operacionais em `tests/operacao.spec.ts` exercitam abertura → listagem → detalhe → retorno → disponibilidade/odômetro atualizados; seleção de disponíveis; conversão de vírgula; erro de CNH vencida e retorno inferior (422); conflito de disponibilidade (409); preservação dos campos; falhas e novas tentativas; duplo envio de POST/PATCH; 401 em consultas/escritas; saída já encerrada e layout de 320 px. As respostas de negócio desses testes vêm de um servidor simulado, com estado isolado por sessão.

`tests/historico.spec.ts` cobre os dois operadores com IDs em texto/número, retorno registrado pelo outro operador, ordenação, datas, detalhe de quilometragens, estados de carregamento/vazio/erro, atualização após retorno, logout/troca de conta, resposta atrasada, identificação após recarga, mudança em outra aba, 401 e layout de 320 px.

`tests/historico-ids.spec.ts` valida uma resposta com o mesmo ID numérico/textual repetido, substituição da lista ao atualizar e duas viagens distintas do mesmo veículo no mesmo dia, com placa/motorista/destino iguais. Também confere agrupamento pelo dia de saída quando o retorno ocorre no dia seguinte e horários preservados com o navegador no fuso `Asia/Tokyo`.

No refinamento visual dos cartões, o build e os **12 testes do histórico** passaram. O layout foi conferido nas larguras **320, 375, 390 e 430 px**, com destino longo e trecho sem espaços: cartões com até duas linhas de destino, botão com pelo menos 44 px de altura, detalhe completo e ausência de rolagem horizontal. Para repetir, dentro de `mobile/`, execute `npm.cmd run build` e, com `PLAYWRIGHT_CHANNEL=msedge`, `npx.cmd playwright test tests/historico.spec.ts`. As capturas ficam em `test-results/`. Essa conferência usa navegador com viewport ajustado, sem execução em iPhone físico.

Validação local desta revisão (06/12/2026): build aprovado (TypeScript + Vite + PWA) e **41 testes aprovados** por `npm test` com `PLAYWRIGHT_CHANNEL=msedge`, incluindo os dois casos de IDs repetidos/viagens distintas. A suíte real também passou nos **4 testes**, usando destinos legíveis e seleção dos registros pelo ID. A consulta inicial à API retornou 7 registros e 7 IDs únicos; após os testes, havia 10 registros e 10 IDs únicos. Nenhum destino existente foi reescrito. As capturas conferem os cartões agrupados em largura de 375 px e o layout entre 320 e 430 px, sem rolagem horizontal. Para executar apenas o histórico depois do build: `npx.cmd playwright test tests/historico.spec.ts tests/historico-ids.spec.ts`.

Com a API real iniciada, execute também o smoke test abaixo. Ele solicita as credenciais fictícias de `docs/API.md` sem gravá-las e verifica saúde, login, consulta, logout 204 e GET protegido 401 após sair:

```powershell
powershell -NoProfile -File scripts/Test-Api.ps1
# Para usar o proxy do Vite em vez da porta PHP:
powershell -NoProfile -File scripts/Test-Api.ps1 -BaseUrl http://127.0.0.1:5173
```

Checklist manual com a API real:

1. Login com a conta fictícia: sucesso; senha errada: mensagem da API.
2. Listagem vazia ou cartões com placa, motorista, destino e data/hora de saída.
3. Recarregar mantém o acesso via cookie PHP; remover o cookie `PHPSESSID` e atualizar retorna ao login.
4. Desligar a API e atualizar mostra erro com nova tentativa. Religar e tentar novamente recupera a lista.
5. Sair envia `POST /api/logout` com `{}` e recebe 204; o próximo GET protegido recebe 401.
6. Em HTTPS/localhost com o build, confira Application → Manifest / Service Workers / Cache Storage no DevTools. Apenas arquivos estáticos de `/mobile/` podem estar no cache. Em modo offline, a interface abre, mas a consulta de saídas falha e não reapresenta dados antigos.

### Fluxo completo com PHP/MySQL reais — concluído em 06/12/2026

Ambiente usado: MySQL **8.0.46**, serviço `MySQL80`, e PHP **8.6.0 NTS x64**, com `PDO` e `pdo_mysql` ativos. O PHP não foi localizado no PATH, nas pastas usuais nem nas buscas em `C:\Users` e `D:\`; foi baixada uma cópia portátil da [distribuição oficial para Windows](https://www.php.net/downloads.php?os=windows). O arquivo foi verificado pelo SHA256 publicado (`d4783fffe1f4ab072600daff1622a7a2df936957a787a338c59e3dbd4d846d98`) e extraído em `mobile/.cache/php/`, sem instalar globalmente ou alterar o PATH. Executável usado:

```text
D:\area de trabalho\Controle frota GitHub\praticas-extensionistas-iv\mobile\.cache\php\php.exe
```

Foi criada a base isolada **`controle_frota_mobile_dev`**, importando o schema e o seed do repositório com apenas o nome da base substituído **em memória**. Os arquivos SQL originais e o banco existente `unoesc_db` foram preservados. A conta local `frota_mobile_dev` tem `SELECT` apenas nessa base, `INSERT/UPDATE` em `saida_veiculo` e `UPDATE` em `veiculo`. Sua senha foi gerada aleatoriamente, passada por stdin ao cliente MySQL e mantida no ambiente local do servidor PHP; não está em arquivos de configuração ou código. O backend não foi alterado.

**Quatro testes no Edge com viewport mobile passaram**, sem mock de rede, usando Vite → PHP → MySQL:

| Verificação real | Resultado |
|---|---|
| Saúde direta na porta 8000 e pelo proxy 5173 | 200, `dados.status = ok` |
| Login válido, cookie PHP `HttpOnly`/`SameSite=Lax`/`Path=/api`, recarga autenticada | Aprovado |
| Login inválido | 401, erro mostrado na interface |
| Seleção apenas de disponíveis e sugestão do odômetro | Aprovado |
| Motorista fictício com CNH vencida | 422, campos preservados |
| Abertura de saída e consulta na lista aberta/detalhe | 201, status `ABERTA`, veículo `EM_USO` |
| Retorno com quilometragem inferior | 422, campos preservados |
| Retorno válido digitado com vírgula | 200, JSON enviado com ponto, saída `ENCERRADA` |
| Nova consulta de veículos após retorno | `DISPONIVEL`, odômetro atualizado e sugerido no formulário |
| Logout e consulta protegida posterior | 204 seguido de 401 |
| Remoção do cookie e atualização da lista | 401, interface volta ao login |
| Histórico com dois operadores e retornos cruzados | Cada um vê apenas o que abriu, inclusive após trocar de conta |
| Detalhe do histórico | Quilometragens inicial/final e horários consultados na API |

Na última validação, `ABC1D23` ficou **DISPONIVEL com 221,5 km**, sem saídas abertas. Os registros anteriores da base foram preservados. O teste operacional criou/encerrou o registro `8`; o teste do histórico criou/encerrou `9` e `10`, todos com destino **Joaçaba**. A saída `9` foi aberta pelo usuário `1` e encerrada pelo `2`; a saída `10` foi aberta pelo `2` e encerrada pelo `1`. A interface exibiu `9` somente no histórico do operador `1` e `10` somente no do operador `2`, também após logout/login com outra conta. As saídas `8` e `9` do mesmo operador/veículo/destino permaneceram distintas. As rejeições de CNH/retorno não deixaram registros adicionais nem alteraram a quilometragem indevidamente. O teste também confirmou o detalhe com quilometragens inicial e final.

Para esse teste foi acrescentada **somente à base isolada** a conta fictícia `portaria2@example.test`, perfil `PORTEIRO`, usando a mesma senha fictícia publicada para a conta original em `docs/API.md`. O hash foi copiado dentro do MySQL, sem gravar senha em código. `database/dev/dados.sql` e os usuários existentes não foram alterados. O seed original continua trazendo apenas um operador; em uma base nova, prepare uma segunda conta de teste antes de executar o caso de dois operadores.

O relatório `resultado-historico-real.json` e as capturas `historico-real-operador-a.png` / `historico-real-operador-b.png` estão no diretório do teste em `mobile/.cache/real-api-test-results/`, fora do Git. A suíte de interface também verifica que erros simultâneos de autenticação não apagam o aviso de sessão expirada.

O acesso pelo IP Ethernet do computador, **http://192.168.0.7:5173/mobile/**, retornou 200 e o proxy `/api/saude` retornou `ok`. O teste de saúde/login/cookie/recarga/logout/login inválido também passou novamente nesse endereço, além da suíte completa em `127.0.0.1`. Esse é o endereço para abrir no celular conectado à mesma rede. O teste em aparelho físico e a instalação da PWA por HTTPS não foram executados; as operações foram validadas no navegador com viewport mobile.

#### Reiniciar o ambiente isolado no Windows

Se a API atual já estiver na porta 8000, use-a. Para iniciar novamente depois de encerrá-la, na raiz do repositório:

```powershell
powershell -NoProfile -File mobile/scripts/Start-LocalApi.ps1
```

O script usa o executável portátil já extraído e o cliente em `C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe`. Para outra instalação, passe `-PhpPath 'C:\caminho\php.exe'` e/ou `-MySqlPath 'C:\caminho\mysql.exe'`. Ele exige acesso administrativo local ao MySQL como `root`, pela configuração normal do cliente/ambiente. Não salva a credencial administrativa. Cria a base e importa o seed somente se a base isolada ainda não existir; em reinícios, preserva os dados e renova apenas a senha da conta dedicada, depois configura `DB_*` no ambiente desse processo. Se a base estiver incompleta ou a conta tiver privilégios fora dela, interrompe com erro. O PHP é iniciado com `pdo_mysql` e sessões em `.cache/php-sessions`, sem depender do `php.ini` global.

Em outro terminal, na raiz:

```powershell
cd mobile
npm.cmd run dev -- --host 0.0.0.0
```

#### Repetir os testes no navegador com a API real

Com PHP e Vite em execução, dentro de `mobile/`:

```powershell
$env:REAL_API_BASE_URL = 'http://127.0.0.1:5173'
$env:REAL_API_EMAIL = Read-Host 'E-mail fictício de docs/API.md'
$testSecret = Read-Host 'Senha fictícia de docs/API.md' -AsSecureString
$testCredential = [System.Net.NetworkCredential]::new('', $testSecret)
$env:REAL_API_PASSWORD = $testCredential.Password
Remove-Variable testSecret, testCredential
$env:REAL_API_SECOND_EMAIL = Read-Host 'E-mail do segundo operador fictício'
$secondSecret = Read-Host 'Senha do segundo operador fictício' -AsSecureString
$secondCredential = [System.Net.NetworkCredential]::new('', $secondSecret)
$env:REAL_API_SECOND_PASSWORD = $secondCredential.Password
Remove-Variable secondSecret, secondCredential
$env:PLAYWRIGHT_CHANNEL = 'msedge'
try {
    npm.cmd run test:real
} finally {
    Remove-Item Env:REAL_API_EMAIL,Env:REAL_API_PASSWORD,Env:REAL_API_SECOND_EMAIL,Env:REAL_API_SECOND_PASSWORD
}
```

`playwright.real.config.ts` usa apenas os testes de `tests/real/`, sem iniciar servidor simulado. `npm test` executa somente os testes isolados da interface. As credenciais vêm do ambiente; traces e vídeo estão desativados para não capturar o payload de login. O teste operacional grava e encerra uma saída, e o teste de histórico grava e encerra mais duas com operadores alternados. Cada registro aumenta o odômetro em `0,5 km`: use somente a base de desenvolvimento. São necessários os dados fictícios do seed e `ABC1D23` disponível. Os testes tentam encerrar os registros criados se houver falha. O teste com dois operadores é marcado como pendente se `REAL_API_SECOND_EMAIL` / `REAL_API_SECOND_PASSWORD` não forem configuradas. Não reimporte o seed sobre uma base populada para repetir o fluxo.

Os testes reais usam destinos legíveis, como **Joaçaba**, e identificam os registros pelo ID retornado no POST, inclusive ao abrir o detalhe, conferir o histórico e encerrar registros criados pelo próprio teste. Não acrescentam timestamps ao destino. Os textos dos registros já cadastrados são preservados integralmente; esta revisão não corrige nem remove sufixos de destinos existentes.

## Publicação em /mobile/

Copie o **conteúdo** de `mobile/dist/` para `/mobile/` no servidor HTTPS da API. Configure `/api/*` para o PHP existente e `/mobile/*` para os arquivos estáticos; o fallback da SPA, se usado, deve ser restrito a `/mobile/`. Não encaminhe `/api/*` ao HTML da PWA. Sirva `.webmanifest` como `application/manifest+json` e arquivos `.js` com um tipo JavaScript válido. O proxy do Vite é apenas local e não existe no build.

Mantenha `SESSION_COOKIE_SECURE=1` (ou a variável ausente) em produção. O backend já define cookie `HttpOnly`, `SameSite=Lax` e `Path=/api`. O app usa `credentials: 'same-origin'`, não lê o cookie em JavaScript e não grava senha, token ou listagem em `localStorage`/`sessionStorage`/IndexedDB. Ao abrir ou recarregar, confirma a sessão consultando a listagem; qualquer 401 protegido retorna ao login. A sessão PHP dura até oito horas, conforme o guia da API.

O manifesto tem `start_url`, `scope` e `id` em `/mobile/`. Workbox faz precache somente dos arquivos estáticos gerados, restringe o fallback a `/mobile/` e usa `NetworkOnly` para GETs `/api/*`. As escritas vão diretamente à rede; o cliente usa `cache: 'no-store'` em todas as requisições. O backend também envia `Cache-Control: no-store`. Configure proxy/CDN para respeitar esse cabeçalho e nunca armazenar respostas de `/api/*`. Não há operação com dados da frota offline; ao atualizar sem conexão, os cartões são removidos e a interface mostra erro.

Sirva `sw.js`, `index.html` e o manifesto com revalidação (`Cache-Control: no-cache`); arquivos em `assets/` têm hash e podem usar cache longo. Ícones PNG já estão versionados. Para regenerá-los no Windows: `powershell -NoProfile -File scripts/generate-icons.ps1` (dentro de `mobile/`). Os horários SQL são apresentados como enviados pelo PHP, sem conversão para o fuso do telefone; o fuso padrão da API é `America/Sao_Paulo`.

O `overrides` do npm atualiza o `glob` transitivo de `workbox-build` para a versão corrigida; a geração do precache e o comportamento offline são cobertos pelo build e pela suíte de navegador. Use `npm ci` para respeitar o lockfile.
