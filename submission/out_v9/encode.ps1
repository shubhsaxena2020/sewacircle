# v9: encode <work>\raw\capture.webm to <work>\sevasetu-demo-v9.mp4 (h264_qsv if present, else libx264 with 4 threads), BelowNormal.
# Work dir: $env:V9_DIR, default C:\Users\shubh\Projects\_sewa_video_v9. Not uploaded anywhere.
$ErrorActionPreference = 'Stop'
$work = if ($env:V9_DIR) { $env:V9_DIR } else { 'C:\Users\shubh\Projects\_sewa_video_v9' }
$in = Join-Path $work 'raw\capture.webm'
$out = Join-Path $work 'sevasetu-demo-v9.mp4'
$hasQsv = (& ffmpeg -hide_banner -encoders 2>$null | Select-String 'h264_qsv') -ne $null
if ($hasQsv) {
  Write-Host 'Encoder: h264_qsv (Intel Quick Sync)'
  $v = @('-c:v', 'h264_qsv', '-preset', 'slow', '-global_quality', '21', '-look_ahead', '0', '-pix_fmt', 'nv12')
} else {
  Write-Host 'Encoder: libx264 on CPU (QSV not available), threads capped at 4'
  $v = @('-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p')
}
$ffArgs = @('-hide_banner', '-y', '-threads', '4', '-i', $in, '-vf', 'scale=1920:1080:flags=lanczos', '-r', '25') + $v + @('-movflags', '+faststart', '-an', $out)
$p = Start-Process -FilePath 'ffmpeg' -ArgumentList $ffArgs -NoNewWindow -PassThru
$p.PriorityClass = 'BelowNormal'
$p.WaitForExit()
exit $p.ExitCode
