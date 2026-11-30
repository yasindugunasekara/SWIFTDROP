param(
  [Parameter(Mandatory=$true)][string]$Context,
  [ValidateSet('local','production')][string]$Overlay='local',
  [string]$SecretEnvFile,
  [switch]$BuildImages,
  [switch]$Apply
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
Set-Location (Split-Path $PSScriptRoot -Parent)
function Invoke-Checked([string]$Executable,[string[]]$Arguments) {
  & $Executable @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Executable failed; deployment stopped." }
}
Invoke-Checked 'node' @('scripts/validate-k8s.cjs')
if (!$Apply) {
  Write-Host 'Validation passed. No cluster changes made. Add -Apply to deploy to the explicitly named context.'
  exit 0
}
if (!$SecretEnvFile -or !(Test-Path -LiteralPath $SecretEnvFile -PathType Leaf)) { throw 'Supply a private SecretEnvFile with real credentials; see full system.md.' }
$secretText=Get-Content -LiteralPath $SecretEnvFile -Raw
foreach ($key in @('DATABASE_URL','SUPABASE_URL','SUPABASE_ANON_KEY','RABBITMQ_USER','RABBITMQ_PASSWORD','RABBITMQ_URL','WEBHOOK_HMAC_SECRET')) {
  if ($secretText -notmatch "(?m)^$key=.+$") { throw "SecretEnvFile is missing $key." }
}
if ($secretText -match 'replace_with|your-project|your-supabase-pooler|example_production') { throw 'Replace example credentials before deployment.' }
if ($Overlay -eq 'local') {
  $nodes = & kubectl --context $Context get nodes -o name
  if ($LASTEXITCODE -ne 0) { throw 'Cannot reach the explicitly selected cluster.' }
  if (@($nodes).Count -ne 1) { throw 'The local RWO overlay requires exactly one node. Use production with RWX storage for multiple nodes.' }
}
if ($BuildImages) {
  if ($Overlay -ne 'local' -or $Context -ne 'docker-desktop') { throw 'Automatic local image builds support docker-desktop only; use registry images for other clusters.' }
  Invoke-Checked 'docker' @('build','-t','swiftdrop/server:latest','server')
  Invoke-Checked 'docker' @('build','-t','swiftdrop/web:latest','-f','web/Dockerfile','.')
}
# Namespace creation is idempotent; never change the user's default context.
$namespaceYaml = & kubectl --context $Context create namespace swiftdrop --dry-run=client -o yaml
if ($LASTEXITCODE -ne 0) { throw 'Namespace preparation failed.' }
$namespaceYaml | & kubectl --context $Context apply -f -
if ($LASTEXITCODE -ne 0) { throw 'Namespace creation failed.' }
$secretYaml = & kubectl --context $Context -n swiftdrop create secret generic swiftdrop-secrets "--from-env-file=$SecretEnvFile" --dry-run=client -o yaml
if ($LASTEXITCODE -ne 0) { throw 'Secret preparation failed.' }
$secretYaml | & kubectl --context $Context apply -f -
if ($LASTEXITCODE -ne 0) { throw 'Secret creation failed.' }
Invoke-Checked 'kubectl' @('--context',$Context,'apply','-k',"k8s/overlays/$Overlay")
foreach ($name in @('redis','rabbitmq','swiftdrop-api','swiftdrop-web','swiftdrop-worker')) {
  Invoke-Checked 'kubectl' @('--context',$Context,'-n','swiftdrop','rollout','status',"deployment/$name-deployment",'--timeout=300s')
}
Invoke-Checked 'kubectl' @('--context',$Context,'-n','swiftdrop','get','pods,svc,pvc,ingress')
Write-Host 'Rollouts completed. Run HTTP, booking, proof and event-delivery acceptance checks in full system.md.'
