param([ValidateSet('compose','k8s')][string]$Modo='compose')
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
function Invoke-Checked([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Falha executando $Program" }
}
function New-Key {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    [Convert]::ToBase64String($bytes)
}
if (!(Test-Path .env)) {
    [IO.File]::WriteAllLines((Join-Path $PWD '.env'),@("JWT_SECRET=$(New-Key)","GRAFANA_PASSWORD=$(New-Key)"))
}
if ($Modo -eq 'compose') {
    Invoke-Checked docker @('compose','up','-d','--build')
    return
}
Invoke-Checked docker @('build','-t','nls-shop:b2','.')
$clusters = & kind get clusters
if ($LASTEXITCODE -ne 0) { throw 'Falha ao listar clusters kind' }
if ($clusters -notcontains 'nls-b2') { Invoke-Checked kind @('create','cluster','--name','nls-b2','--wait','180s') }
Invoke-Checked kind @('load','docker-image','nls-shop:b2','--name','nls-b2')
$ctx = @('--context','kind-nls-b2')
& kubectl @ctx get namespace nls-b2 --ignore-not-found -o name | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Cluster inacessivel' }
$existing = & kubectl @ctx get namespace nls-b2 --ignore-not-found -o name
if (!$existing) { Invoke-Checked kubectl ($ctx + @('create','namespace','nls-b2')) }
$secret = & kubectl @ctx -n nls-b2 create secret generic nls-secrets --from-env-file=.env --dry-run=client -o yaml
if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Secret' }
$secret | kubectl @ctx apply -f -
if ($LASTEXITCODE -ne 0) { throw 'Falha ao aplicar Secret' }
Invoke-Checked kubectl ($ctx + @('apply','-k','infra'))
foreach ($service in @('shop','prometheus','grafana','avisos')) {
    Invoke-Checked kubectl ($ctx + @('-n','nls-b2','rollout','status',"deployment/$service",'--timeout=10m'))
}
