# Kangaroo HR - Local Development Server
# Run this script to serve files over HTTP instead of file://

$root = if ($PSScriptRoot) { $PSScriptRoot } else { "." }
$port = 8080

try {
    $listener = New-Object System.Net.HttpListener
    $listener.Prefixes.Add("http://localhost:$port/")
    $listener.Start()
} catch {
    Write-Host "  Server running at (already active):" -ForegroundColor Green
    Write-Host "  http://localhost:$port" -ForegroundColor White
    exit 0
}

Write-Host ""
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "  Kangaroo HR Local Server" -ForegroundColor Yellow
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Server running at:" -ForegroundColor Green
Write-Host "  http://localhost:$port" -ForegroundColor White
Write-Host ""
Write-Host "  Admin Panel:" -ForegroundColor Green
Write-Host "  http://localhost:$port/admin/login.html" -ForegroundColor White
Write-Host ""
Write-Host "  Public Jobs Page:" -ForegroundColor Green
Write-Host "  http://localhost:$port/jobs.html" -ForegroundColor White
Write-Host ""
Write-Host "  Press Ctrl+C to stop the server" -ForegroundColor Gray
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host ""

$mimeTypes = @{
    '.html' = 'text/html; charset=utf-8'
    '.css'  = 'text/css'
    '.js'   = 'application/javascript'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.webp' = 'image/webp'
    '.gif'  = 'image/gif'
    '.svg'  = 'image/svg+xml'
    '.ico'  = 'image/x-icon'
    '.sql'  = 'text/plain'
    '.json' = 'application/json'
}

while ($listener.IsListening) {
    try {
        $context = $listener.GetContext()
        $localPath = $context.Request.Url.LocalPath

        # Default to index.html for root
        if ($localPath -eq '/') { $localPath = '/index.html' }

        $filePath = Join-Path $root $localPath.TrimStart('/')

        if (Test-Path $filePath -PathType Leaf) {
            $ext = [System.IO.Path]::GetExtension($filePath).ToLower()
            $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }

            $bytes = [System.IO.File]::ReadAllBytes($filePath)
            $context.Response.ContentType = $contentType
            $context.Response.ContentLength64 = $bytes.Length
            $context.Response.StatusCode = 200
            $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)

            Write-Host "  200 GET $localPath" -ForegroundColor Green
        } else {
            $body = [System.Text.Encoding]::UTF8.GetBytes("<h2>404 - Not Found: $localPath</h2>")
            $context.Response.StatusCode = 404
            $context.Response.ContentType = 'text/html'
            $context.Response.ContentLength64 = $body.Length
            $context.Response.OutputStream.Write($body, 0, $body.Length)

            Write-Host "  404 GET $localPath" -ForegroundColor Red
        }

        $context.Response.Close()
    } catch {
        # Ignore connection errors
    }
}
