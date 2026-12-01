# Serves the app on your local network so you can open it on an iPhone/iPad on the same Wi-Fi.
param([int]$Port = 8080)
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$ips = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
  Select-Object -ExpandProperty IPAddress
Write-Output "Open one of these in Safari on your phone:"
$ips | ForEach-Object { Write-Output "  http://${_}:$Port" }
Write-Output "Press Ctrl+C to stop."
python -m http.server $Port --bind 0.0.0.0 --directory $root
