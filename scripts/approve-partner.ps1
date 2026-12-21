param(
  [Parameter(Mandatory = $true)]
  [string]$Phone,
  [ValidateSet('approved', 'rejected', 'pending')]
  [string]$Status = 'approved',
  [string]$Region = 'ap-southeast-2',
  [string]$InstanceId = 'i-0f4e070dca775c13e',
  [string]$AppDir = '/var/www/nearby360'
)

$digits = ($Phone -replace '\D', '')
if ($digits.Length -gt 10) {
  $digits = $digits.Substring($digits.Length - 10)
}
if ($digits.Length -ne 10) {
  Write-Error "Provide a valid 10-digit phone number."
  exit 1
}

$verified = if ($Status -eq 'approved') { 'TRUE' } else { 'FALSE' }
$badgePrefix = switch ($Status) {
  'approved' { 'Verified' }
  'rejected' { 'KYC Rejected' }
  default { 'KYC Pending' }
}

$shellCmd = @"
cd $AppDir
DB_URL=`$(grep '^DATABASE_URL=' .env | cut -d= -f2-)
psql "`$DB_URL" -c "UPDATE technicians SET kyc_status = '$Status', verified = $verified, badge = '$badgePrefix · ' || split_part(area, ',', 1) WHERE RIGHT(REGEXP_REPLACE(phone, '\D', '', 'g'), 10) = '$digits' RETURNING id, name, phone, kyc_status, verified, badge;"
"@ -replace "`r`n", "`n"

$payload = @{ commands = @($shellCmd) } | ConvertTo-Json -Compress
$tmpFile = [System.IO.Path]::GetTempFileName()
[System.IO.File]::WriteAllText($tmpFile, $payload, (New-Object System.Text.UTF8Encoding($false)))

try {
  $cmdId = aws ssm send-command `
    --region $Region `
    --instance-ids $InstanceId `
    --document-name "AWS-RunShellScript" `
    --comment "Set partner $digits KYC to $Status" `
    --parameters "file://$tmpFile" `
    --query "Command.CommandId" `
    --output text

  if (-not $cmdId) {
    Write-Error "Failed to send SSM command."
    exit 1
  }

  Write-Host "SSM Command ID: $cmdId"
  aws ssm wait command-executed --region $Region --command-id $cmdId --instance-id $InstanceId | Out-Null
  $result = aws ssm get-command-invocation `
    --region $Region `
    --command-id $cmdId `
    --instance-id $InstanceId `
    --query "{Status:Status,StdOut:StandardOutputContent,StdErr:StandardErrorContent}" `
    --output json
  Write-Output $result
} finally {
  Remove-Item $tmpFile -Force -ErrorAction SilentlyContinue
}
