<?php

declare(strict_types=1);

/**
 * 缩略图端点：/thumb/{folder}/{file}?w=420
 *
 * 参照 download-widget 的 /thumb 实现：按宽度生成 JPEG，缓存到 downloads/.thumbs/{folder}/。
 * 没有 GD、或者源文件不是可处理的图片时，直接返回原图。
 */

require_once dirname(__DIR__) . '/src/bootstrap.php';

$folder = (string) ($_GET['id'] ?? '');
$file = (string) ($_GET['file'] ?? '');
$width = (int) ($_GET['w'] ?? 420);

$valid = static fn(string $value): bool => $value !== ''
    && !str_contains($value, '..')
    && preg_match('/^[A-Za-z0-9._-]+$/', $value) === 1;

if (!$valid($folder) || !$valid($file)) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo '缩略图不存在';
    return;
}

$width = max(64, min(960, $width));

$config = app_config();
$roots = array_values(array_unique([$config->downloadDir, $config->ugoiraDir]));

$srcPath = null;
$folderPath = null;
foreach ($roots as $root) {
    $candidateFolder = realpath($root . DIRECTORY_SEPARATOR . $folder);
    if ($candidateFolder === false || !is_dir($candidateFolder)) {
        continue;
    }
    $candidate = realpath($candidateFolder . DIRECTORY_SEPARATOR . $file);
    if ($candidate === false || !is_file($candidate)) {
        continue;
    }
    if (!str_starts_with($candidate, $candidateFolder . DIRECTORY_SEPARATOR)) {
        continue;
    }
    $srcPath = $candidate;
    $folderPath = $candidateFolder;
    break;
}

if ($srcPath === null || $folderPath === null) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo '缩略图不存在';
    return;
}

$isHead = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'HEAD';

function serve_file(string $path, string $contentType, bool $isHead): never
{
    $size = (int) (filesize($path) ?: 0);
    header('Content-Type: ' . $contentType);
    header('Content-Length: ' . $size);
    header('Cache-Control: public, max-age=604800');
    header('Last-Modified: ' . gmdate('D, d M Y H:i:s', (int) filemtime($path)) . ' GMT');
    if (!$isHead) {
        readfile($path);
    }
    exit;
}

function parse_memory_limit(string $value): int
{
    $value = trim($value);
    if ($value === '-1') {
        return -1;
    }
    if ($value === '' || !preg_match('/^(-?\d+)([KMG]?)$/i', $value, $m)) {
        return 128 * 1024 * 1024;
    }
    $n = (int) $m[1];
    return match (strtoupper($m[2])) {
        'G' => $n * 1024 * 1024 * 1024,
        'M' => $n * 1024 * 1024,
        'K' => $n * 1024,
        default => $n,
    };
}

/**
 * 预估缩放所需峰值内存，并在需要时临时提高 memory_limit（上限 512M）。
 * PNG/GD 解码 truecolor 常按 4 字节/像素，峰值约 2× 源图像素缓冲。
 */
function ensure_thumb_memory(int $srcWidth, int $srcHeight, int $targetWidth, int $targetHeight): void
{
    $needed = (int) (
        ($srcWidth * $srcHeight * 4 * 2.25)
        + ($targetWidth * $targetHeight * 4)
        + (24 * 1024 * 1024)
    );
    $limit = parse_memory_limit((string) ini_get('memory_limit'));
    if ($limit < 0) {
        return;
    }
    $required = memory_get_usage(true) + $needed;
    if ($required <= $limit) {
        return;
    }
    $cap = 512 * 1024 * 1024;
    $next = (int) (ceil(min($cap, $required) / (16 * 1024 * 1024)) * 16 * 1024 * 1024);
    if ($next > $limit) {
        @ini_set('memory_limit', (string) (int) round($next / (1024 * 1024)) . 'M');
    }
}

$allowCache = static function (string $cachePath, string $sourcePath) use ($isHead): void {
    $cacheTime = filemtime($cachePath);
    $sourceTime = filemtime($sourcePath);
    if ($cacheTime !== false && $sourceTime !== false && $cacheTime >= $sourceTime) {
        serve_file($cachePath, 'image/jpeg', $isHead);
    }
};

$extension = strtolower(pathinfo($srcPath, PATHINFO_EXTENSION));
$sourceType = match ($extension) {
    'jpg', 'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    'gif' => 'image/gif',
    'webp' => 'image/webp',
    default => 'application/octet-stream',
};

$gifOrWebp = in_array($extension, ['gif', 'webp'], true);
$canResizeGd = function_exists('imagecreatetruecolor')
    && in_array($extension, ['jpg', 'jpeg', 'png', 'gif', 'webp'], true)
    && (!$gifOrWebp || function_exists('imagecreatefrom' . $extension));
$canResizeImagick = class_exists('Imagick', false)
    && in_array($extension, ['jpg', 'jpeg', 'png', 'gif', 'webp'], true);

$cacheDir = $config->downloadDir . DIRECTORY_SEPARATOR . '.thumbs' . DIRECTORY_SEPARATOR . $folder;
$cachePath = $cacheDir . DIRECTORY_SEPARATOR . 'w' . $width . '_' . pathinfo($srcPath, PATHINFO_FILENAME) . '.jpg';

if (!$canResizeGd && !$canResizeImagick) {
    serve_file($srcPath, $sourceType, $isHead);
}

if (is_file($cachePath)) {
    $allowCache($cachePath, $srcPath);
}

$info = @getimagesize($srcPath);
if ($info === false || $info[0] < 1 || $info[1] < 1) {
    serve_file($srcPath, $sourceType, $isHead);
}

[$srcWidth, $srcHeight] = $info;
if ($srcWidth <= $width) {
    serve_file($srcPath, $sourceType, $isHead);
}

$targetWidth = $width;
$targetHeight = max(1, (int) round($srcHeight * $targetWidth / $srcWidth));

if (!is_dir($cacheDir) && !mkdir($cacheDir, 0755, true) && !is_dir($cacheDir)) {
    serve_file($srcPath, $sourceType, $isHead);
}

$tmpPath = $cachePath . '.' . getmypid() . '.tmp';
$saved = false;

ensure_thumb_memory($srcWidth, $srcHeight, $targetWidth, $targetHeight);

// Imagick 对大图缩放更省内存；不可用时回退 GD。
if ($canResizeImagick) {
    try {
        $image = new Imagick($srcPath);
        $image->setIteratorIndex(0);
        // 按目标宽度等比缩放，比 GD 全量解码更稳
        $image->thumbnailImage($targetWidth, 0);
        if (method_exists($image, 'setImageBackgroundColor')) {
            $image->setImageBackgroundColor('white');
        }
        if (defined('Imagick::ALPHACHANNEL_REMOVE')) {
            $image->setImageAlphaChannel(Imagick::ALPHACHANNEL_REMOVE);
        }
        $image->setImageFormat('jpeg');
        $image->setImageCompressionQuality(82);
        $saved = $image->writeImage($tmpPath);
        $image->clear();
        $image->destroy();
    } catch (Throwable) {
        $saved = false;
        @unlink($tmpPath);
    }
}

if (!$saved && $canResizeGd) {
    $create = match ($extension) {
        'jpg', 'jpeg' => 'imagecreatefromjpeg',
        'png' => 'imagecreatefrompng',
        'gif' => 'imagecreatefromgif',
        'webp' => 'imagecreatefromwebp',
        default => null,
    };

    $sourceImage = $create !== null && function_exists($create) ? @$create($srcPath) : false;
    if ($sourceImage !== false) {
        $thumb = imagecreatetruecolor($targetWidth, $targetHeight);
        if ($thumb !== false) {
            // PNG / GIF 的透明区域铺白底，输出统一为 JPEG
            $white = imagecolorallocate($thumb, 255, 255, 255);
            if ($white !== false) {
                imagefill($thumb, 0, 0, $white);
            }
            imagecopyresampled($thumb, $sourceImage, 0, 0, 0, 0, $targetWidth, $targetHeight, $srcWidth, $srcHeight);
            unset($sourceImage);
            $saved = imagejpeg($thumb, $tmpPath, 82);
            unset($thumb);
        } else {
            unset($sourceImage);
        }
    }
}

if (!$saved || !is_file($tmpPath) || !rename($tmpPath, $cachePath)) {
    @unlink($tmpPath);
    serve_file($srcPath, $sourceType, $isHead);
}

serve_file($cachePath, 'image/jpeg', $isHead);
