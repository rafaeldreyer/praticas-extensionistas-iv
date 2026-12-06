# Infraestrutura do Controle de Frota

## Configuração

A configuração segue a proposta de uma VPS Ubuntu Server 24.04 LTS com Docker Engine e Docker Compose. O proxy Caddy serve a interface de `web/` e encaminha as rotas `/api` ao Apache com PHP 8.3 e PDO MySQL. A interface e a API usam o mesmo domínio HTTPS para preservar o funcionamento do cookie de sessão e permitir o uso do PWA.

O MySQL 8.4 fica em uma rede interna do Docker, acessível somente pela API, sem publicar a porta 3306. O volume `mysql_data` mantém os registros. O volume `caddy_data` preserva os certificados HTTPS. A conta `frota_api` tem leitura no banco e as operações de gravação usadas no registro de saídas e retornos.

## Implantação

1. Na VPS Ubuntu, instale o Docker Engine e o plugin Compose pelo [guia oficial](https://docs.docker.com/engine/install/ubuntu/) e confirme a instalação com `docker compose version`. Depois, clone o repositório. Aponte o DNS do domínio para a VPS e libere as portas TCP 80 e 443. Restrinja o acesso SSH à administração.
2. Execute `cp .env.example .env`. Preencha `SITE_ADDRESS` com o domínio público, sem protocolo, e defina senhas diferentes para `MYSQL_PASSWORD` e `MYSQL_ROOT_PASSWORD`. Restrinja o arquivo com `chmod 600 .env`.
3. Na raiz do repositório, execute `docker compose up -d --build`. Em um volume novo, o MySQL importa `database/schema.sql` e aplica as permissões de `infra/permissoes.sql`.
4. Use `docker compose ps` para verificar os serviços e acesse `https://DOMINIO/api/saude`. A resposta esperada é `{"dados":{"status":"ok"}}`. Em seguida, abra a página inicial pelo mesmo domínio.
5. Cadastre a conta inicial e os registros autorizados antes de testar o fluxo completo na hospedagem. Use `password_hash` do PHP para a senha do usuário e mantenha `database/dev/dados.sql` restrito aos testes locais. Em uma instalação pública, restrinja tentativas de login na camada de entrada, conforme o [guia da API](API.md).

O Caddy emite e renova o certificado quando o domínio aponta para a VPS e as portas estão acessíveis. Para atualizar, execute `git pull --ff-only` e `docker compose up -d --build`. Preserve o volume do MySQL e use `mysqldump` para guardar cópias do banco fora da VPS antes de mudanças na estrutura.
