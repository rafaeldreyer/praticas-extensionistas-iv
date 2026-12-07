param([string]$BaseUrl = 'http://127.0.0.1:8000')

# Smoke test against the real PHP API. Credentials are requested interactively.
$ErrorActionPreference = 'Stop'
$apiUrl = $BaseUrl.TrimEnd('/') + '/api'
$authenticated = $false
try {
    $health = Invoke-RestMethod "$apiUrl/saude" -TimeoutSec 15
    if ($health.dados.status -ne 'ok') { throw 'A API nao confirmou saude.' }
    Write-Output 'OK: saude da API e conexao com o banco.'

    $email = Read-Host 'E-mail da conta ficticia de docs/API.md'
    $password = Read-Host 'Senha da conta ficticia' -AsSecureString
    $credential = [System.Net.NetworkCredential]::new($email, $password)
    $loginBody = @{ email = $email; senha = $credential.Password } | ConvertTo-Json -Compress
    $login = Invoke-RestMethod "$apiUrl/login" -Method Post -ContentType 'application/json' -Body ([System.Text.Encoding]::UTF8.GetBytes($loginBody)) -SessionVariable apiSession -TimeoutSec 15
    $loginBody = $null
    $credential = $null
    $password = $null
    if (-not $login.dados.id) { throw 'Login nao retornou usuario.' }
    $authenticated = $true
    Write-Output 'OK: login e cookie de sessao.'

    $departures = Invoke-RestMethod "$apiUrl/saidas?status=ABERTA" -WebSession $apiSession -TimeoutSec 15
    if ($null -eq $departures.dados -or $departures.dados -isnot [System.Array]) { throw 'Listagem invalida.' }
    Write-Output "OK: listagem autenticada ($($departures.dados.Count) saidas abertas)."

    $logout = Invoke-WebRequest "$apiUrl/logout" -UseBasicParsing -Method Post -ContentType 'application/json' -Body '{}' -WebSession $apiSession -TimeoutSec 15
    if ($logout.StatusCode -ne 204) { throw 'Logout nao retornou 204.' }
    $authenticated = $false
    Write-Output 'OK: logout com {} retornou 204.'

    $protectedStatus = $null
    try {
        Invoke-WebRequest "$apiUrl/saidas?status=ABERTA" -UseBasicParsing -WebSession $apiSession -TimeoutSec 15 | Out-Null
    } catch {
        if ($_.Exception.Response) { $protectedStatus = [int]$_.Exception.Response.StatusCode }
        else { throw }
    }
    if ($protectedStatus -ne 401) { throw 'A rota protegida deveria retornar 401 apos logout.' }
    Write-Output 'OK: rota protegida retorna 401 apos logout.'
} catch {
    Write-Output "FALHA: $($_.Exception.Message)"
    exit 1
} finally {
    if ($authenticated) {
        try {
            Invoke-WebRequest "$apiUrl/logout" -UseBasicParsing -Method Post -ContentType 'application/json' -Body '{}' -WebSession $apiSession -TimeoutSec 15 | Out-Null
        } catch { Write-Warning 'Nao foi possivel encerrar a sessao do teste.' }
    }
    $loginBody = $null
    $credential = $null
    $password = $null
}
