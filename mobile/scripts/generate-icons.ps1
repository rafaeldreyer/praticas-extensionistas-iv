# Optional: regenerate the committed PNG icons on Windows. No npm dependency.
Add-Type -AssemblyName System.Drawing
$mobileRoot = Split-Path -Parent $PSScriptRoot
foreach ($size in @(180, 192, 512)) {
    $bitmap = New-Object System.Drawing.Bitmap($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.Clear([System.Drawing.ColorTranslator]::FromHtml('#142d3b'))
    $scale = $size / 512.0
    $graphics.ScaleTransform($scale, $scale)
    $white = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 22)
    $white.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $white.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $white.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $mint = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml('#50d6bb'), 22)
    $mint.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $mint.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $points = [System.Drawing.PointF[]]@(
        [System.Drawing.PointF]::new(144, 256), [System.Drawing.PointF]::new(178, 176),
        [System.Drawing.PointF]::new(334, 176), [System.Drawing.PointF]::new(368, 256),
        [System.Drawing.PointF]::new(368, 352), [System.Drawing.PointF]::new(144, 352)
    )
    $graphics.DrawPolygon($white, $points)
    $graphics.DrawLine($white, 148, 256, 364, 256)
    $graphics.DrawLine($white, 176, 344, 176, 368)
    $graphics.DrawLine($white, 336, 344, 336, 368)
    $graphics.DrawLine($mint, 184, 299, 208, 299)
    $graphics.DrawLine($mint, 304, 299, 328, 299)
    $name = if ($size -eq 180) { 'apple-touch-icon.png' } else { "icon-$size.png" }
    $bitmap.Save((Join-Path $mobileRoot "public/$name"), [System.Drawing.Imaging.ImageFormat]::Png)
    $mint.Dispose()
    $white.Dispose()
    $graphics.Dispose()
    $bitmap.Dispose()
}
