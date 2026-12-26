$ErrorActionPreference = 'Stop'
$interfaces = @{}
foreach ($device in Get-NetIPInterface -PolicyStore ActiveStore) {
  if ($device.ConnectionState -eq 'Connected') {
    $interfaces["$($device.AddressFamily):$($device.InterfaceIndex)"] = $device
  }
}
$adapters = @{}
try {
  foreach ($adapter in Get-NetAdapter -ErrorAction SilentlyContinue) {
    $adapters[[int]$adapter.ifIndex] = $adapter
  }
}
catch {
  # Adapter descriptions are a convenience; the route decision still works without them.
}
function Get-RouteRow($Route) {
  $nic = $interfaces["$($Route.AddressFamily):$($Route.InterfaceIndex)"]
  if (!$nic -or $Route.State -eq 'Dead') { return }
  $adapter = $adapters[[int]$nic.InterfaceIndex]
  [pscustomobject]@{
    name = [string]$nic.InterfaceAlias
    index = [int]$nic.InterfaceIndex
    cost = [long]$nic.InterfaceMetric + [long]$Route.RouteMetric
    # Callers classify the egress (module, Wi-Fi, VPN/TUN) from these two fields.
    description = if ($adapter) { [string]$adapter.InterfaceDescription } else { '' }
    hardware = if ($adapter) { [bool]$adapter.HardwareInterface } else { $null }
  }
}

# Route-table lookups only: no ping, DNS, TCP socket or settings change.
function Get-SelectedRow([string]$Address) {
  try {
    $selected = Find-NetRoute -RemoteIPAddress $Address -ErrorAction Stop |
      Where-Object { $_.DestinationPrefix } | Select-Object -First 1
    if ($selected) { Get-RouteRow $selected }
  } catch { return $null }
}
$routes = @(Get-NetRoute -PolicyStore ActiveStore | Where-Object { $_.DestinationPrefix -in '0.0.0.0/0','::/0' })
$snapshot = [ordered]@{
  ipv4 = @($routes | Where-Object DestinationPrefix -eq '0.0.0.0/0' | ForEach-Object { Get-RouteRow $_ })
  ipv6 = @($routes | Where-Object DestinationPrefix -eq '::/0' | ForEach-Object { Get-RouteRow $_ })
  target4 = Get-SelectedRow '1.1.1.1'
  target6 = Get-SelectedRow '2606:4700:4700::1111'
}
ConvertTo-Json -InputObject $snapshot -Depth 4 -Compress
