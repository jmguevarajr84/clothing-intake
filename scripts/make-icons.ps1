# Generates the app icons (teal tile with a white clothes hanger).
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\icons'
New-Item -ItemType Directory -Force $out | Out-Null

foreach ($size in 180, 192, 512) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::FromArgb(15, 118, 110))
  $s = $size / 100.0
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), (5 * $s)
  $pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
  # hook
  $g.DrawArc($pen, 43 * $s, 22 * $s, 14 * $s, 14 * $s, 180, 270)
  # shoulders + bar
  $pts = [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF (50 * $s), (36 * $s)),
    (New-Object System.Drawing.PointF (50 * $s), (42 * $s)),
    (New-Object System.Drawing.PointF (20 * $s), (64 * $s)),
    (New-Object System.Drawing.PointF (24 * $s), (70 * $s)),
    (New-Object System.Drawing.PointF (76 * $s), (70 * $s)),
    (New-Object System.Drawing.PointF (80 * $s), (64 * $s)),
    (New-Object System.Drawing.PointF (50 * $s), (42 * $s))
  )
  $g.DrawLines($pen, $pts)
  $bmp.Save((Join-Path $out "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
Write-Output "Icons written to $out"
