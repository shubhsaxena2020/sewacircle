# Encode the raw Playwright capture to H.264 on the Intel GPU (QSV). Run from the repo root.
# Falls back to a capped-thread CPU x264 encode only if h264_qsv is not available (and says so).
$ErrorActionPreference = 'Stop'
$dir = Join-Path $PSScriptRoot ''
$in = Join-Path $dir 'raw\capture.webm'
$out = Join-Path $dir 'sevasetu-demo-v8-draft.mp4'
$hasQsv = (& ffmpeg -hide_banner -encoders 2>$null | Select-String 'h264_qsv') -ne $null
if ($hasQsv) {
  Write-Host 'Encoder: h264_qsv (Intel Quick Sync)'
  $v = @('-c:v', 'h264_qsv', '-preset', 'slow', '-global_quality', '21', '-look_ahead', '0', '-pix_fmt', 'nv12')
} else {
  Write-Host 'Encoder: libx264 on CPU (QSV not available), threads capped at 4'
  $v = @('-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p')
}
$ffArgs = @('-hide_banner', '-y', '-threads', '4', '-i', $in, '-vf', 'scale=1920:1080:flags=lanczos', '-r', '25') + $v + @('-movflags', '+faststart', '-an', $out)
$p = Start-Process -FilePath 'ffmpeg' -ArgumentList $ffArgs -NoNewWindow -PassThru -Wait:$false
$p.PriorityClass = 'BelowNormal'
$p.WaitForExit()
exit $p.ExitCode
