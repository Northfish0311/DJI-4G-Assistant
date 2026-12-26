# Check the selected SIM on the same open handle as the outgoing AT command.
# Never return a raw identifier or an AT transcript to the caller.
function Get-SendingCardError($Port, [string]$ExpectedCard) {
  if ($ExpectedCard -cnotmatch '^[0-9a-f]{64}$') { return 'CARD_UNVERIFIED' }
  try {
    $Port.DiscardInBuffer()
    $Port.WriteLine('AT+QCCID')
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $text = ''
    while ($timer.ElapsedMilliseconds -lt 3500) {
      $text += $Port.ReadExisting()
      if ($text.Length -gt 4096 -or $text -match '(?m)^(?:ERROR|\+CM[ES] ERROR:|NO CARRIER)') { break }
      if ($text -match '(?m)^OK\r?\n') {
        $ids = [regex]::Matches($text, '(?im)^\+(?:QCCID|CCID):[ \t]*"?([0-9]{18,22})F?"?[ \t]*\r?$')
        if ($ids.Count -ne 1) { break }
        $sha = [Security.Cryptography.SHA256]::Create()
        try {
          $hash = $sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($ids[0].Groups[1].Value))
          if ([BitConverter]::ToString($hash).Replace('-', '') -ne $ExpectedCard) { return 'CARD_CHANGED' }
          return
        } finally { $sha.Dispose() }
      }
      Start-Sleep -Milliseconds 15
    }
  } catch { return 'CARD_UNVERIFIED' }
  return 'CARD_UNVERIFIED'
}
