param(
    [string]$PhpPath = (Join-Path $PSScriptRoot '../.cache/php/php.exe'),
    [string]$MySqlPath = 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe'
)

# Dedicated local development database. Never imports into an existing schema.
# The MySQL administrator can use its normal client configuration / MYSQL_PWD.
$ErrorActionPreference = 'Stop'
$mobileRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$repoRoot = Split-Path -Parent $mobileRoot
$phpExecutable = (Resolve-Path -LiteralPath $PhpPath).Path
$phpRoot = Split-Path -Parent $phpExecutable
$databaseName = 'controle_frota_mobile_dev'
$applicationUser = 'frota_mobile_dev'

function Invoke-LocalSql([string]$Sql) {
    # SQL goes through stdin, never through command-line arguments.
    $result = $Sql | & $MySqlPath --host=127.0.0.1 --port=3306 --user=root --default-character-set=utf8mb4 --batch --raw --skip-column-names
    if ($LASTEXITCODE -ne 0) { throw 'Falha no MySQL local. Confira acesso de root/configuracao do cliente.' }
    return $result
}

$port = New-Object System.Net.Sockets.TcpClient
try {
    $port.Connect('127.0.0.1', 8000)
    throw 'A porta 8000 ja esta ocupada. Use a API existente ou encerre o processo antes de iniciar outra.'
} catch [System.Net.Sockets.SocketException] {
    # Connection refused means the port is free.
} finally { $port.Dispose() }

$modules = & $phpExecutable -n -d "extension_dir=$phpRoot/ext" -d extension=pdo_mysql -m
if ($LASTEXITCODE -ne 0 -or $modules -notcontains 'pdo_mysql') { throw 'pdo_mysql indisponivel neste PHP.' }
Write-Output "PHP: $phpExecutable (pdo_mysql ativo)."

$previousEncoding = $OutputEncoding
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$previousDbDsn = $env:DB_DSN
$previousDbUser = $env:DB_USER
$previousDbPassword = $env:DB_PASSWORD
$previousSecure = $env:SESSION_COOKIE_SECURE
try {
    $exists = Invoke-LocalSql "SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='$databaseName';"
    if ([int]$exists -eq 0) {
        $schema = Get-Content -LiteralPath (Join-Path $repoRoot 'database/schema.sql') -Encoding UTF8 -Raw
        $seed = Get-Content -LiteralPath (Join-Path $repoRoot 'database/dev/dados.sql') -Encoding UTF8 -Raw
        # Only the database selector changes in memory; repository SQL is untouched.
        Invoke-LocalSql ($schema.Replace('controle_frota', $databaseName) + "`n" + $seed.Replace('USE controle_frota;', "USE $databaseName;")) | Out-Null
        Write-Output "Base de desenvolvimento criada com schema e seed: $databaseName."
    } else {
        Write-Output "Base de desenvolvimento existente preservada: $databaseName."
    }
    $tables = Invoke-LocalSql "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$databaseName' AND TABLE_NAME IN ('usuario','funcionario','veiculo','saida_veiculo');"
    if ([int]$tables -ne 4) { throw 'Base de desenvolvimento incompleta. Verifique as quatro tabelas; nada sera sobrescrito.' }
    $testUser = Invoke-LocalSql "SELECT COUNT(*) FROM $databaseName.usuario WHERE email='portaria@example.test' AND ativo=TRUE;"
    if ([int]$testUser -ne 1) { throw 'A conta ficticia esta ausente/inativa na base de desenvolvimento; nada sera sobrescrito.' }

    # Never repurpose an account that has privileges on another database.
    $grantee = "CONCAT(CHAR(39), '$applicationUser', CHAR(39), '@', CHAR(39), '127.0.0.1', CHAR(39))"
    $otherGrants = Invoke-LocalSql "SELECT (SELECT COUNT(*) FROM information_schema.USER_PRIVILEGES WHERE GRANTEE=$grantee AND PRIVILEGE_TYPE<>'USAGE') + (SELECT COUNT(*) FROM information_schema.SCHEMA_PRIVILEGES WHERE GRANTEE=$grantee AND TABLE_SCHEMA<>'$databaseName') + (SELECT COUNT(*) FROM information_schema.TABLE_PRIVILEGES WHERE GRANTEE=$grantee AND TABLE_SCHEMA<>'$databaseName');"
    if ([int]$otherGrants -gt 0) { throw 'A conta de desenvolvimento tem permissoes fora da base isolada. Revise manualmente.' }
    $randomBytes = New-Object byte[] 32
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $generator.GetBytes($randomBytes)
    $generator.Dispose()
    $localPassword = [Convert]::ToBase64String($randomBytes)
    Invoke-LocalSql @"
CREATE USER IF NOT EXISTS '$applicationUser'@'127.0.0.1' IDENTIFIED BY '$localPassword';
ALTER USER '$applicationUser'@'127.0.0.1' IDENTIFIED BY '$localPassword';
GRANT SELECT ON $databaseName.* TO '$applicationUser'@'127.0.0.1';
GRANT INSERT, UPDATE ON $databaseName.saida_veiculo TO '$applicationUser'@'127.0.0.1';
GRANT UPDATE ON $databaseName.veiculo TO '$applicationUser'@'127.0.0.1';
"@ | Out-Null

    $sessionPath = Join-Path $mobileRoot '.cache/php-sessions'
    New-Item -ItemType Directory -Path $sessionPath -Force | Out-Null
    $env:DB_DSN = "mysql:host=127.0.0.1;dbname=$databaseName;charset=utf8mb4"
    $env:DB_USER = $applicationUser
    $env:DB_PASSWORD = $localPassword
    $env:SESSION_COOKIE_SECURE = '0'
    $localPassword = $null
    Write-Output 'API local em http://127.0.0.1:8000; credenciais somente no ambiente do processo.'
    & $phpExecutable -n -d "extension_dir=$phpRoot/ext" -d extension=pdo_mysql -d "session.save_path=$sessionPath" -S 127.0.0.1:8000 -t (Join-Path $repoRoot 'api/public') (Join-Path $repoRoot 'api/public/index.php')
    if ($LASTEXITCODE -ne 0) { throw 'O servidor PHP encerrou com erro.' }
} finally {
    $OutputEncoding = $previousEncoding
    $env:DB_DSN = $previousDbDsn
    $env:DB_USER = $previousDbUser
    $env:DB_PASSWORD = $previousDbPassword
    $env:SESSION_COOKIE_SECURE = $previousSecure
}
