# Infraestrutura do Controle de Frota

## Configuração no Railway

O projeto tem dois serviços no mesmo ambiente. O serviço `app` usa Apache e PHP 8.3 com a extensão PDO MySQL. O Dockerfile compila a versão mobile com Node.js e Vite e copia o resultado para o Apache. O Apache entrega a interface web na raiz, o PWA em `/mobile/` e direciona as rotas `/api` ao PHP. Assim, a interface e a API funcionam no mesmo endereço HTTPS e compartilham a sessão. O Railway fornece o domínio e o certificado do serviço público.

O serviço `banco` usa MySQL 8.4, com volume persistente em `/var/lib/mysql`. Ele recebe conexões da aplicação pela rede privada do Railway. Somente o serviço `app` recebe um domínio público. No primeiro uso do volume, a imagem `infra/Dockerfile.mysql` importa `database/schema.sql` e usa `infra/permissoes.sql` para limitar os acessos da conta da aplicação.

A aplicação está disponível em [Controle de Frota](https://app-production-c8dc3eed.up.railway.app). A [versão mobile instalável](https://app-production-c8dc3eed.up.railway.app/mobile/) usa a mesma API e sessão da interface web.

## Implantação

1. Crie um projeto no Railway com dois serviços, `banco` e `app`, usando o conteúdo deste repositório como fonte. Para `banco`, configure `RAILWAY_DOCKERFILE_PATH=infra/Dockerfile.mysql` e conecte o volume em `/var/lib/mysql` antes da primeira implantação. Para `app`, use o `Dockerfile` da raiz. É possível conectar o GitHub ou enviar o código com `railway up --service NOME_DO_SERVIÇO` a partir da raiz do repositório.
2. Em `banco`, configure `MYSQL_DATABASE=controle_frota`, `MYSQL_USER=frota_api` e duas senhas distintas em `MYSQL_PASSWORD` e `MYSQL_ROOT_PASSWORD`. Mantenha as senhas no painel do Railway.
3. Em `app`, configure as variáveis abaixo. A sintaxe com `${{...}}` referencia os valores do serviço `banco`.

   ```dotenv
   PORT=80
   DB_DSN=mysql:host=${{banco.RAILWAY_PRIVATE_DOMAIN}};port=3306;dbname=controle_frota;charset=utf8mb4
   DB_USER=frota_api
   DB_PASSWORD=${{banco.MYSQL_PASSWORD}}
   SESSION_COOKIE_SECURE=1
   APP_TIMEZONE=America/Sao_Paulo
   ```

4. Inicie o banco e a aplicação. Configure a verificação de saúde em `/api/saude` e gere um domínio público para `app`, apontando para a porta 80. Em `https://DOMINIO/api/saude`, a resposta esperada é `{"dados":{"status":"ok"}}`.
5. Cadastre uma conta com senha gerada para este ambiente e os registros fictícios necessários para demonstrar a aplicação. Gere o hash com `password_hash` do PHP. O arquivo `database/dev/dados.sql` contém uma credencial conhecida e é destinado ao desenvolvimento local.
