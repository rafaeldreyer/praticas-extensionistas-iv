# API do Controle de Frota

A API JSON usa PHP 8.1+ com `pdo_mysql` e MySQL 8.0+. O administrador e o porteiro podem consultar veículos, motoristas e saídas, além de registrar saídas e retornos. Os cadastros usados nesta etapa são carregados no banco.

## Executar localmente

A partir da raiz do repositório, importe o schema em uma instância MySQL local nova. O segundo comando importa os dados fictícios usados nos exemplos.

```bash
mysql -u root -p < database/schema.sql
mysql -u root -p < database/dev/dados.sql
```

Crie uma conta local no MySQL para a aplicação. Ela precisa de `SELECT` nas quatro tabelas, `INSERT` e `UPDATE` em `saida_veiculo` e `UPDATE` em `veiculo`. Configure a conexão e inicie o servidor de desenvolvimento.

```bash
export DB_DSN='mysql:host=127.0.0.1;dbname=controle_frota;charset=utf8mb4'
export DB_USER='frota_api'
read -rsp 'Senha do MySQL: ' DB_PASSWORD
export DB_PASSWORD
echo
SESSION_COOKIE_SECURE=0 php -S 127.0.0.1:8000 -t api/public api/public/index.php
```

Para hospedar, direcione as rotas `/api/*` ao arquivo `api/public/index.php` e sirva a PWA e a API na mesma origem HTTPS. Configure as credenciais no ambiente do servidor. O cookie exige HTTPS por padrão e a conta fictícia é de uso local. Em produção, cadastre usuários com hashes criados por `password_hash` e configure a política de limitação de tentativas de login no proxy.

## Rotas

| Método | Caminho | Resultado |
|---|---|---|
| GET | `/api/saude` | Verifica a conexão e a presença da tabela de usuários |
| POST | `/api/login` | Recebe `email` e `senha`, retorna o usuário e inicia a sessão |
| POST | `/api/logout` | Recebe `{}`, encerra a sessão e retorna 204 |
| GET | `/api/veiculos` | Lista veículos ativos com categoria, status e quilometragem |
| GET | `/api/motoristas` | Lista motoristas ativos com categoria e validade da CNH |
| GET | `/api/saidas?status=ABERTA` | Lista saídas recentes primeiro. O filtro é opcional e aceita `ABERTA`, `ENCERRADA` ou `CANCELADA` |
| GET | `/api/saidas/{id}` | Consulta uma saída pelo identificador |
| POST | `/api/saidas` | Abre uma saída e retorna 201 e o cabeçalho `Location` |
| PATCH | `/api/saidas/{id}/encerrar` | Encerra uma saída aberta e atualiza a quilometragem do veículo |

Saúde e login são públicos. As demais rotas usam o cookie da sessão emitido no login. A sessão expira até oito horas após o login e o servidor pode descartá-la antes conforme a configuração do PHP. As respostas JSON usam `{"dados": ...}` em caso de sucesso e `{"erro": "mensagem"}` em caso de falha. Os códigos incluem 401 para autenticação, 404 para recurso inexistente, 409 para conflito de estado e 422 para violação de uma validação.

As requisições de escrita usam `Content-Type: application/json`. Quilometragens aceitam números ou strings com até uma casa decimal. `observacao_saida` e `observacao_retorno` são opcionais. O servidor registra os horários no fuso `America/Sao_Paulo` por padrão, configurável por `APP_TIMEZONE`. Para este MVP, a regra de compatibilidade usa a progressão B → C → D → E. Veículos que exigem A precisam de uma CNH que inclua A, sozinha ou combinada com outra categoria.

## Testar com curl

Em outro terminal, execute os comandos na ordem abaixo. Em um banco recém-populado, o veículo, o motorista e a primeira saída têm ID `1`. Em execuções posteriores, use o ID retornado no registro da saída e quilometragens compatíveis com o odômetro atual.

Se receber `Connection refused`, confirme que o comando `php -S` continua rodando no primeiro terminal. Com HTTPie, confira a saúde da API e envie as credenciais fictícias assim:

```bash
http GET http://127.0.0.1:8000/api/saude
http POST http://127.0.0.1:8000/api/login email=portaria@example.test 'senha=FrotaLocal123!'
```

```bash
base=http://127.0.0.1:8000/api
cookies=$(mktemp)

curl -fsS "$base/saude"
curl -fsS -c "$cookies" -H 'Content-Type: application/json' \
  -d '{"email":"portaria@example.test","senha":"FrotaLocal123!"}' "$base/login"

curl -fsS -b "$cookies" "$base/veiculos"
curl -fsS -b "$cookies" "$base/motoristas"

curl -fsS -b "$cookies" -H 'Content-Type: application/json' \
  -d '{"veiculo_id":1,"motorista_id":1,"quilometragem_saida":100,"destino":"Unidade de teste"}' "$base/saidas"

curl -fsS -b "$cookies" "$base/saidas?status=ABERTA"

curl -fsS -b "$cookies" -X PATCH -H 'Content-Type: application/json' \
  -d '{"quilometragem_retorno":125.5}' "$base/saidas/1/encerrar"

curl -fsS -b "$cookies" -H 'Content-Type: application/json' -d '{}' "$base/logout"
rm -f "$cookies"
```
