// Local background image/GIF storage + the cubesolver-bg protocol.
//
// Files are copied into <userData>/backgrounds under a generated basename and
// referenced from settings only by that basename. Nothing the renderer sends
// is ever treated as a path: names are validated as plain basenames and the
// resolved file must still sit directly inside the backgrounds directory.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use image::ImageReader;

pub const BACKGROUND_SCHEME: &str = "cubesolver-bg";
pub const BACKGROUND_HOST: &str = "local";
pub const IMAGE_EXTENSIONS: [&str; 5] = ["png", "jpg", "jpeg", "webp", "gif"];
pub const MAX_BACKGROUND_BYTES: u64 = 128 * 1024 * 1024;

static NAME_COUNTER: AtomicU64 = AtomicU64::new(0);

fn lowercase_without_dot(ext: &str) -> String {
    ext.strip_prefix('.').unwrap_or(ext).to_ascii_lowercase()
}

pub fn is_allowed_extension(ext: &str) -> bool {
    let clean = lowercase_without_dot(ext);
    IMAGE_EXTENSIONS.contains(&clean.as_str())
}

/// True only for a plain image basename (no folders, drive letters or ..).
pub fn is_safe_background_name(name: &str) -> bool {
    if name.is_empty() || name.len() > 128 {
        return false;
    }
    if name.trim() != name {
        return false;
    }
    if name.contains("..") || name.bytes().any(|b| matches!(b, b'\\' | b'/' | 0 | b':')) {
        return false;
    }
    let dot = match name.rfind('.') {
        Some(dot) => dot,
        None => return false,
    };
    let stem = &name[..dot];
    let ext = &name[dot + 1..];
    if stem.is_empty() || stem.len() > 121 {
        return false;
    }
    if !stem.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-')) {
        return false;
    }
    if !stem.as_bytes()[0].is_ascii_alphanumeric() {
        return false;
    }
    is_allowed_extension(ext)
}

/// Resolve a stored basename to an absolute path, or None if unsafe.
pub fn resolve_background_path(dir: &Path, name: &str) -> Option<PathBuf> {
    if dir.as_os_str().is_empty() || !is_safe_background_name(name) {
        return None;
    }
    let root = if dir.is_absolute() {
        dir.to_path_buf()
    } else {
        std::env::current_dir().ok()?.join(dir)
    };
    let candidate = root.join(name);
    if candidate.parent() != Some(root.as_path()) {
        return None;
    }
    if candidate.file_name().and_then(|n| n.to_str()) != Some(name) {
        return None;
    }
    Some(candidate)
}

/// Resolve a safe background name to its canonical on-disk file, rejecting
/// names that escape the backgrounds directory through a symlink or junction.
fn canonical_background_file(dir: &Path, name: &str) -> Option<PathBuf> {
    let candidate = resolve_background_path(dir, name)?;
    let root = fs::canonicalize(dir).ok()?;
    let file = fs::canonicalize(&candidate).ok()?;
    if file.parent() != Some(root.as_path()) {
        return None;
    }
    Some(file)
}

fn base36(mut value: u64) -> String {
    const DIGITS: &[u8; 36] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    if value == 0 {
        return "0".to_string();
    }
    let mut out = Vec::new();
    while value > 0 {
        out.push(DIGITS[(value % 36) as usize]);
        value /= 36;
    }
    out.reverse();
    String::from_utf8(out).expect("base36 digits are ASCII")
}

fn random_hex12() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};

    let counter = NAME_COUNTER.fetch_add(1, Ordering::Relaxed);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default();
    let mut hasher = RandomState::new().build_hasher();
    hasher.write_u64(counter);
    hasher.write_u128(nanos);
    let value = hasher.finish() & 0xFFFF_FFFF_FFFF;
    format!("{value:012x}")
}

pub fn unique_background_name(ext: &str) -> String {
    let clean = lowercase_without_dot(ext);
    let safe_ext = if is_allowed_extension(&clean) {
        if clean == "jpeg" {
            "jpg"
        } else {
            clean.as_str()
        }
    } else {
        "png"
    };
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or_default();
    format!("bg-{}-{}.{}", base36(now_ms), random_hex12(), safe_ext)
}

#[derive(Debug, Clone, PartialEq)]
pub struct CopyBackgroundResult {
    pub ok: bool,
    pub name: Option<String>,
    pub file_path: Option<PathBuf>,
    pub error: Option<String>,
}

impl CopyBackgroundResult {
    fn fail(message: impl Into<String>) -> Self {
        Self { ok: false, name: None, file_path: None, error: Some(message.into()) }
    }
}

/// Copy a user-chosen image/GIF into the backgrounds directory.
pub fn copy_background_file(dir: &Path, source_path: Option<&str>) -> CopyBackgroundResult {
    let source_path = match source_path {
        Some(path) if !path.trim().is_empty() => path,
        _ => return CopyBackgroundResult::fail("No image file was selected."),
    };
    let ext = match Path::new(source_path).extension().and_then(|e| e.to_str()) {
        Some(ext) => ext.to_string(),
        None => String::new(),
    };
    if !is_allowed_extension(&ext) {
        return CopyBackgroundResult::fail("Choose a PNG, JPG, WebP or GIF image.");
    }
    let meta = match fs::metadata(source_path) {
        Ok(meta) => meta,
        Err(_) => return CopyBackgroundResult::fail("That image file could not be read."),
    };
    if !meta.is_file() {
        return CopyBackgroundResult::fail("That image file could not be read.");
    }
    if meta.len() == 0 {
        return CopyBackgroundResult::fail("That image file is empty.");
    }
    if meta.len() > MAX_BACKGROUND_BYTES {
        return CopyBackgroundResult::fail("That image is larger than 128 MB.");
    }

    let name = unique_background_name(&ext);
    let dest = match resolve_background_path(dir, &name) {
        Some(path) => path,
        None => return CopyBackgroundResult::fail("Could not prepare the background folder."),
    };
    let result = fs::create_dir_all(dir).and_then(|_| fs::copy(source_path, &dest));
    match result {
        Ok(_) => CopyBackgroundResult {
            ok: true,
            name: Some(name),
            file_path: Some(dest),
            error: None,
        },
        Err(err) => CopyBackgroundResult::fail(err.to_string()),
    }
}

/// Delete one stored background file by basename (never follows paths).
pub fn remove_background_file(dir: &Path, name: &str) -> bool {
    match resolve_background_path(dir, name) {
        Some(path) => fs::remove_file(path).is_ok(),
        None => false,
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct BackgroundLuminance {
    pub width: u32,
    pub height: u32,
    pub r: f64,
    pub g: f64,
    pub b: f64,
    pub luminance: f64,
    pub min_luminance: f64,
    pub max_luminance: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct LuminanceCacheKey {
    path: PathBuf,
    len: u64,
    modified: Option<SystemTime>,
}

static LUMINANCE_CACHE: OnceLock<Mutex<HashMap<LuminanceCacheKey, BackgroundLuminance>>> =
    OnceLock::new();

fn luminance_cache() -> &'static Mutex<HashMap<LuminanceCacheKey, BackgroundLuminance>> {
    LUMINANCE_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn cached_luminance(key: &LuminanceCacheKey) -> Option<BackgroundLuminance> {
    let guard = luminance_cache()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    guard.get(key).cloned()
}

fn store_luminance(key: LuminanceCacheKey, info: &BackgroundLuminance) {
    let mut guard = luminance_cache()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    // Only keep the newest measurement per canonical file path.
    guard.retain(|existing, _| existing.path != key.path);
    guard.insert(key, info.clone());
}

fn srgb_to_linear(channel: f64) -> f64 {
    let c = (channel / 255.0).clamp(0.0, 1.0);
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

fn relative_luminance(r: f64, g: f64, b: f64) -> f64 {
    0.2126 * srgb_to_linear(r) + 0.7152 * srgb_to_linear(g) + 0.0722 * srgb_to_linear(b)
}

/// Average colour and luminance range of a stored background image (first
/// frame for GIFs), decoded on the Rust side so the renderer never needs to
/// read pixels from the custom protocol. Transparent pixels composite over
/// black, matching how a missing area falls back to the dark theme base.
pub fn background_luminance(dir: &Path, name: &str) -> Result<BackgroundLuminance, String> {
    let path = resolve_background_path(dir, name)
        .ok_or_else(|| "Invalid background name.".to_string())?;
    let root = fs::canonicalize(dir)
        .map_err(|_| "That background image could not be read.".to_string())?;
    let canonical = fs::canonicalize(&path)
        .map_err(|_| "That background image could not be read.".to_string())?;
    if canonical.parent() != Some(root.as_path()) {
        return Err("That background image could not be read.".to_string());
    }
    let meta = fs::metadata(&canonical)
        .map_err(|_| "That background image could not be read.".to_string())?;
    if !meta.is_file() {
        return Err("That background image could not be read.".to_string());
    }
    if meta.len() == 0 {
        return Err("That background image is empty.".to_string());
    }
    if meta.len() > MAX_BACKGROUND_BYTES {
        return Err("That background image is larger than 128 MB.".to_string());
    }
    let key = LuminanceCacheKey {
        path: canonical,
        len: meta.len(),
        modified: meta.modified().ok(),
    };
    if let Some(hit) = cached_luminance(&key) {
        return Ok(hit);
    }
    let reader = ImageReader::open(&key.path)
        .map_err(|_| "That background image could not be read.".to_string())?
        .with_guessed_format()
        .map_err(|_| "That background image could not be read.".to_string())?;
    let img = reader
        .decode()
        .map_err(|_| "That background image could not be decoded.".to_string())?;
    let (width, height) = (img.width(), img.height());
    if width == 0 || height == 0 {
        return Err("That background image has no pixels.".to_string());
    }
    // Downsample first so very large wallpapers only need a tiny pixel loop.
    let small = img.thumbnail(128, 128).to_rgba8();
    let mut sum = [0.0f64; 3];
    let mut count = 0u64;
    let mut min_lum = f64::INFINITY;
    let mut max_lum = f64::NEG_INFINITY;
    for pixel in small.pixels() {
        let alpha = pixel[3] as f64 / 255.0;
        let r = pixel[0] as f64 * alpha;
        let g = pixel[1] as f64 * alpha;
        let b = pixel[2] as f64 * alpha;
        sum[0] += r;
        sum[1] += g;
        sum[2] += b;
        let lum = relative_luminance(r, g, b);
        if lum < min_lum {
            min_lum = lum;
        }
        if lum > max_lum {
            max_lum = lum;
        }
        count += 1;
    }
    if count == 0 {
        return Err("That background image has no pixels.".to_string());
    }
    let n = count as f64;
    let (r, g, b) = (sum[0] / n, sum[1] / n, sum[2] / n);
    let info = BackgroundLuminance {
        width,
        height,
        r,
        g,
        b,
        luminance: relative_luminance(r, g, b),
        min_luminance: min_lum,
        max_luminance: max_lum,
    };
    store_luminance(key, &info);
    Ok(info)
}

#[derive(Debug, Clone, PartialEq)]
pub struct BackgroundResponse {
    pub status: u16,
    pub content_type: &'static str,
    pub cache_control: Option<&'static str>,
    pub etag: Option<String>,
    pub last_modified: Option<String>,
    pub body: Vec<u8>,
}

fn not_found() -> BackgroundResponse {
    BackgroundResponse {
        status: 404,
        content_type: "text/plain; charset=utf-8",
        cache_control: None,
        etag: None,
        last_modified: None,
        body: b"Not found".to_vec(),
    }
}

fn background_etag(meta: &fs::Metadata) -> String {
    let modified = meta
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    format!("\"{:x}-{:x}\"", meta.len(), modified)
}

fn http_date(time: SystemTime) -> String {
    let secs = time
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or(0);
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let (hour, minute, second) = (rem / 3_600, (rem % 3_600) / 60, rem % 60);
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { year + 1 } else { year };
    const WEEKDAYS: [&str; 7] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const MONTHS: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    let weekday = (days + 4).rem_euclid(7) as usize;
    format!(
        "{}, {:02} {} {:04} {:02}:{:02}:{:02} GMT",
        WEEKDAYS[weekday],
        day,
        MONTHS[(month - 1) as usize],
        year,
        hour,
        minute,
        second
    )
}

fn mime_for(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        _ => "application/octet-stream",
    }
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return None;
            }
            let hi = hex_val(bytes[i + 1])?;
            let lo = hex_val(bytes[i + 2])?;
            out.push((hi << 4) | lo);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// Extract the single encoded basename from a supported request URL.
///
/// The renderer requests `http://cubesolver-bg.localhost/local/<name>` on
/// Windows. WebView2 cannot serve arbitrary schemes, so wry intercepts that
/// URL and hands the handler its reverted form
/// `cubesolver-bg://localhost/local/<name>`. Direct `cubesolver-bg://local/<name>`
/// URLs are accepted for parity with the former Electron handler.
pub fn background_name_from_url(raw_url: &str) -> Option<String> {
    let url = tauri::Url::parse(raw_url).ok()?;
    let encoded_segment = match (url.scheme(), url.host_str()) {
        ("http", Some("cubesolver-bg.localhost")) => url.path().strip_prefix("/local/")?,
        (BACKGROUND_SCHEME, Some("localhost")) => url.path().strip_prefix("/local/")?,
        (BACKGROUND_SCHEME, Some(BACKGROUND_HOST)) => url.path().strip_prefix('/')?,
        _ => return None,
    };
    if encoded_segment.is_empty() {
        return None;
    }
    let name = percent_decode(encoded_segment)?;
    if name.is_empty() || name.contains('/') || name.contains('\\') {
        return None;
    }
    if !is_safe_background_name(&name) {
        return None;
    }
    Some(name)
}

/// Serve one background request from the backgrounds directory. Traversal, extra
/// path segments, unknown extensions and missing files all return 404.
pub fn serve_background_request(backgrounds_dir: &Path, raw_url: &str) -> BackgroundResponse {
    let name = match background_name_from_url(raw_url) {
        Some(name) => name,
        None => return not_found(),
    };
    let file_canonical = match canonical_background_file(backgrounds_dir, &name) {
        Some(path) => path,
        None => return not_found(),
    };
    let meta = match fs::metadata(&file_canonical) {
        Ok(meta) if meta.is_file() => meta,
        _ => return not_found(),
    };
    if meta.len() > MAX_BACKGROUND_BYTES {
        return not_found();
    }
    match fs::read(&file_canonical) {
        Ok(body) => {
            let ext = name.rsplit('.').next().unwrap_or("");
            // Generated names are random but not collision-checked against the
            // folder, so revalidate rather than pinning a long-lived cache entry.
            let last_modified = meta.modified().ok().map(http_date);
            BackgroundResponse {
                status: 200,
                content_type: mime_for(ext),
                cache_control: Some("no-cache"),
                etag: Some(background_etag(&meta)),
                last_modified,
                body,
            }
        }
        Err(_) => not_found(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU64;

    static NEXT: AtomicU64 = AtomicU64::new(1);

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(label: &str) -> Self {
            let id = NEXT.fetch_add(1, Ordering::SeqCst);
            let path = std::env::temp_dir().join(format!(
                "cubesolver-bg-{label}-{}-{id}",
                std::process::id()
            ));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            Self { path }
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn constants_and_name_safety() {
        assert_eq!(BACKGROUND_SCHEME, "cubesolver-bg");
        assert_eq!(BACKGROUND_HOST, "local");
        assert_eq!(IMAGE_EXTENSIONS, ["png", "jpg", "jpeg", "webp", "gif"]);

        for good in ["bg-abc.png", "bg-123-abc.jpg", "a.jpeg", "wall.webp", "anim.gif", "A.B.C.PNG", "x_1-2.webp"] {
            assert!(is_safe_background_name(good), "safe name: {good}");
        }
        let long = format!("{}.png", "a".repeat(125));
        let huge = format!("{}.png", "x".repeat(300));
        for bad in [
            "", " ", "../x.png", "..\\x.png", "a/b.png", "a\\b.png", "C:x.png", "C:\\x.png",
            "x.png.exe", "x.svg", "x.bmp", "x.mp4", "x.txt", ".png", "-x.png", "_x.png",
            "x..png", " x.png", "x.png ", "my image.png", "x.png\0", long.as_str(), huge.as_str(),
        ] {
            assert!(!is_safe_background_name(bad), "unsafe name rejected: {bad:?}");
        }
        assert!(is_allowed_extension(".PNG"));
        assert!(is_allowed_extension("jpeg"));
        assert!(is_allowed_extension("gif"));
        assert!(!is_allowed_extension("exe"));
        assert!(!is_allowed_extension(""));
    }

    #[test]
    fn path_resolution_and_unique_names() {
        let dir = std::env::temp_dir().join("cubesolver-bg-fake");
        let resolved = resolve_background_path(&dir, "bg-abc.png").unwrap();
        assert_eq!(resolved.parent(), Some(dir.as_path()));
        assert_eq!(resolve_background_path(&dir, "../outside.png"), None);
        assert_eq!(resolve_background_path(&dir, "sub/bg-abc.png"), None);
        assert_eq!(resolve_background_path(&dir, "bg-abc.exe"), None);
        assert_eq!(resolve_background_path(Path::new(""), "bg-abc.png"), None);
        assert_eq!(resolve_background_path(&dir, ".."), None);
        assert_eq!(resolve_background_path(&dir, "."), None);

        let mut seen = std::collections::HashSet::new();
        for _ in 0..40 {
            let name = unique_background_name("png");
            assert!(is_safe_background_name(&name), "generated name safe: {name}");
            let (stem, ext) = name.rsplit_once('.').unwrap();
            assert_eq!(ext, "png");
            let mut parts = stem.split('-');
            assert_eq!(parts.next(), Some("bg"));
            let ts = parts.next().unwrap();
            let hex = parts.next().unwrap();
            assert!(!ts.is_empty() && ts.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()));
            assert_eq!(hex.len(), 12);
            assert!(hex.bytes().all(|b| b.is_ascii_hexdigit()));
            assert!(seen.insert(name), "generated names are unique");
        }
        assert!(unique_background_name(".JPEG").ends_with(".jpg"));
        assert!(unique_background_name("GIF").ends_with(".gif"));
        assert!(unique_background_name("WEBP").ends_with(".webp"));
        assert!(unique_background_name("exe").ends_with(".png"));
        assert!(unique_background_name("").ends_with(".png"));
    }

    #[test]
    fn copy_and_remove_background_files() {
        let base = TempDir::new("copy");
        let backgrounds = base.path.join("backgrounds");
        let src = base.path.join("src");
        fs::create_dir_all(&src).unwrap();
        let png_bytes = vec![0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4];
        let gif_bytes = b"GIF89a fake gif bytes".to_vec();
        let png_path = src.join("my wallpaper.PNG");
        let gif_path = src.join("anim.gif");
        fs::write(&png_path, &png_bytes).unwrap();
        fs::write(&gif_path, &gif_bytes).unwrap();

        let copied = copy_background_file(&backgrounds, png_path.to_str());
        assert!(copied.ok, "{copied:?}");
        let name = copied.name.unwrap();
        assert!(is_safe_background_name(&name));
        assert!(name.ends_with(".png"));
        let copied_path = copied.file_path.unwrap();
        assert_eq!(copied_path.parent(), Some(backgrounds.as_path()));
        assert_eq!(fs::read(&copied_path).unwrap(), png_bytes);
        assert!(png_path.exists(), "source file is left untouched");

        let again = copy_background_file(&backgrounds, png_path.to_str());
        assert!(again.ok);
        assert_ne!(again.name.as_deref(), Some(name.as_str()), "second copy uses a unique name");

        let gif = copy_background_file(&backgrounds, gif_path.to_str());
        assert!(gif.ok);
        assert!(gif.name.as_deref().unwrap().ends_with(".gif"));

        assert_eq!(copy_background_file(&backgrounds, Some("")).error.as_deref(), Some("No image file was selected."));
        assert_eq!(copy_background_file(&backgrounds, None).ok, false);
        assert_eq!(copy_background_file(&backgrounds, Some(src.join("missing.png").to_str().unwrap())).ok, false);
        let txt = src.join("notes.txt");
        fs::write(&txt, "hello").unwrap();
        let bad_ext = copy_background_file(&backgrounds, txt.to_str());
        assert!(!bad_ext.ok);
        assert!(bad_ext.error.as_deref().unwrap().contains("Choose a PNG"));
        let empty = src.join("empty.png");
        fs::write(&empty, []).unwrap();
        assert_eq!(copy_background_file(&backgrounds, empty.to_str()).error.as_deref(), Some("That image file is empty."));
        let folder = src.join("folder.png");
        fs::create_dir_all(&folder).unwrap();
        assert_eq!(copy_background_file(&backgrounds, folder.to_str()).error.as_deref(), Some("That image file could not be read."));

        assert!(remove_background_file(&backgrounds, &name));
        assert!(!copied_path.exists());
        assert!(!remove_background_file(&backgrounds, &name));
        assert!(again.file_path.unwrap().exists());
        assert!(!remove_background_file(&backgrounds, "../my wallpaper.PNG"));
        assert!(!remove_background_file(&backgrounds, gif_path.to_str().unwrap()));
        assert!(gif_path.exists());
    }

    #[test]
    fn protocol_serves_only_safe_existing_files() {
        let base = TempDir::new("protocol");
        let backgrounds = base.path.join("backgrounds");
        let src = base.path.join("src");
        fs::create_dir_all(&src).unwrap();
        let png_path = src.join("pic.PNG");
        let png_bytes = vec![0x89, 0x50, 0x4e, 0x47, 1, 2, 3];
        fs::write(&png_path, &png_bytes).unwrap();
        let copied = copy_background_file(&backgrounds, png_path.to_str());
        assert!(copied.ok);
        let name = copied.name.unwrap();
        let encoded = name.replace('.', "%2E");
        // Windows WebView2 URL shape.
        let ok_res = serve_background_request(&backgrounds, &format!("http://cubesolver-bg.localhost/local/{encoded}"));
        assert_eq!(ok_res.status, 200);
        assert_eq!(ok_res.content_type, "image/png");
        assert_eq!(ok_res.body, png_bytes);
        // Query strings do not change the resolved basename.
        let query_res = serve_background_request(&backgrounds, &format!("http://cubesolver-bg.localhost/local/{name}?v=1"));
        assert_eq!(query_res.status, 200);
        // Direct scheme form and the reverted URI wry passes to the Rust handler
        // on Windows (http://cubesolver-bg.localhost/... -> cubesolver-bg://localhost/...).
        let direct = serve_background_request(&backgrounds, &format!("cubesolver-bg://local/{name}"));
        assert_eq!(direct.status, 200);
        let reverted = serve_background_request(&backgrounds, &format!("cubesolver-bg://localhost/local/{name}"));
        assert_eq!(reverted.status, 200);
        assert_eq!(reverted.content_type, "image/png");
        assert_eq!(reverted.body, png_bytes);
        assert_eq!(reverted.cache_control, Some("no-cache"));
        let etag = reverted.etag.clone().expect("served background has an ETag");
        assert!(etag.starts_with('"') && etag.ends_with('"') && etag.len() > 2, "{etag}");
        let last_modified = reverted.last_modified.clone().expect("served background has Last-Modified");
        assert!(last_modified.ends_with(" GMT"), "{last_modified}");
        assert!(last_modified.is_ascii(), "{last_modified}");
        assert_ne!(ok_res.etag.as_deref(), None, "ETag present on http origin response");

        let rejected = [
            "",
            "not a url",
            "https://local/bg-abc.png",
            "cubesolver-bg://other/bg-abc.png",
            "cubesolver-bg://local/",
            "cubesolver-bg://local/sub/bg-abc.png",
            "cubesolver-bg://local/..%2Fsecret.png",
            "cubesolver-bg://local/..%5Csecret.png",
            "cubesolver-bg://local/%2e%2e%2fsecret.png",
            "cubesolver-bg://local/C%3A%5Csecret.png",
            "cubesolver-bg://local/secret.png.exe",
            "cubesolver-bg://local/secret.svg",
            "cubesolver-bg://local/%E0%A4%A",
            "cubesolver-bg://local/bg-not-there.png",
            "cubesolver-bg://localhost/bg-abc.png",
            "cubesolver-bg://localhost/local/",
            "cubesolver-bg://localhost/local/sub/bg-abc.png",
            "cubesolver-bg://localhost/local/..%2Fsecret.png",
            "cubesolver-bg://localhost:8080/local/bg-abc.png",
            "http://other.localhost/local/bg-abc.png",
            "http://cubesolver-bg.localhost/bg-abc.png",
            "http://cubesolver-bg.localhost/local/sub/bg-abc.png",
            "http://cubesolver-bg.localhost/local/..%2Fsecret.png",
            "http://cubesolver-bg.localhost/local/%E0%A4%A",
        ];
        for url in rejected {
            let res = serve_background_request(&backgrounds, url);
            assert_eq!(res.status, 404, "404 for {url}");
            assert_eq!(res.body, b"Not found");
            assert_eq!(res.content_type, "text/plain; charset=utf-8");
            assert_eq!(res.cache_control, None);
            assert_eq!(res.etag, None);
            assert_eq!(res.last_modified, None);
        }

        // A file outside the folder is never served through traversal.
        fs::write(base.path.join("secret.png"), "secret").unwrap();
        assert_eq!(serve_background_request(&backgrounds, "cubesolver-bg://local/..%2Fsecret.png").status, 404);

        // Missing directory still 404s.
        let missing = serve_background_request(&base.path.join("no-such-dir"), &format!("cubesolver-bg://local/{name}"));
        assert_eq!(missing.status, 404);
    }

    #[test]
    fn background_luminance_reads_images_and_rejects_bad_names() {
        let base = TempDir::new("luminance");
        let white = image::RgbaImage::from_pixel(4, 4, image::Rgba([255, 255, 255, 255]));
        white.save(base.path.join("white.png")).unwrap();
        let black = image::RgbaImage::from_pixel(3, 3, image::Rgba([0, 0, 0, 255]));
        black.save(base.path.join("black.png")).unwrap();
        let transparent = image::RgbaImage::from_pixel(2, 2, image::Rgba([255, 255, 255, 0]));
        transparent.save(base.path.join("clear.png")).unwrap();

        let light = background_luminance(&base.path, "white.png").unwrap();
        assert_eq!((light.width, light.height), (4, 4));
        assert!((light.r - 255.0).abs() < 0.01 && (light.g - 255.0).abs() < 0.01 && (light.b - 255.0).abs() < 0.01);
        assert!(light.luminance > 0.99, "{light:?}");
        assert!(light.min_luminance > 0.99 && light.max_luminance > 0.99, "{light:?}");

        let dark = background_luminance(&base.path, "black.png").unwrap();
        assert!(dark.luminance < 0.001, "{dark:?}");
        assert!(dark.min_luminance < 0.001 && dark.max_luminance < 0.001, "{dark:?}");

        let clear = background_luminance(&base.path, "clear.png").unwrap();
        assert!(clear.r < 0.01 && clear.luminance < 0.001, "transparent composites over black: {clear:?}");

        assert!(background_luminance(&base.path, "../white.png").is_err());
        assert!(background_luminance(&base.path, "white.exe").is_err());
        assert!(background_luminance(&base.path, "missing.png").is_err());
        let junk = b"not an image".to_vec();
        fs::write(base.path.join("junk.png"), junk).unwrap();
        assert!(background_luminance(&base.path, "junk.png").is_err());
    }

    #[test]
    fn luminance_cache_reuses_and_invalidates_by_path_mtime_and_length() {
        let base = TempDir::new("luminance-cache");
        let white_path = base.path.join("cached.png");
        image::RgbaImage::from_pixel(4, 4, image::Rgba([255, 255, 255, 255]))
            .save(&white_path)
            .unwrap();

        let first = background_luminance(&base.path, "cached.png").unwrap();
        assert!(first.luminance > 0.99, "{first:?}");
        let canonical = fs::canonicalize(&white_path).unwrap();
        let first_meta = fs::metadata(&canonical).unwrap();
        let first_key = LuminanceCacheKey {
            path: canonical.clone(),
            len: first_meta.len(),
            modified: first_meta.modified().ok(),
        };
        assert_eq!(cached_luminance(&first_key), Some(first.clone()));

        // A second probe of the unchanged file returns the cached measurement.
        let repeat = background_luminance(&base.path, "cached.png").unwrap();
        assert_eq!(repeat, first);

        // Replacing the image changes its length/mtime and misses the old key.
        image::RgbaImage::from_pixel(3, 3, image::Rgba([0, 0, 0, 255]))
            .save(&white_path)
            .unwrap();
        let replaced = background_luminance(&base.path, "cached.png").unwrap();
        assert!(replaced.luminance < 0.001, "{replaced:?}");
        assert_eq!((replaced.width, replaced.height), (3, 3));
        assert_ne!(replaced, first);
        assert_eq!(cached_luminance(&first_key), None, "stale cache key is discarded");
        let second_meta = fs::metadata(&canonical).unwrap();
        let second_key = LuminanceCacheKey {
            path: canonical,
            len: second_meta.len(),
            modified: second_meta.modified().ok(),
        };
        assert_eq!(cached_luminance(&second_key), Some(replaced));
    }

    #[test]
    fn http_date_formats_imf_fixdate() {
        assert_eq!(http_date(UNIX_EPOCH), "Thu, 01 Jan 1970 00:00:00 GMT");
        let sample = UNIX_EPOCH + std::time::Duration::from_secs(784_111_777);
        assert_eq!(http_date(sample), "Sun, 06 Nov 1994 08:49:37 GMT");
        let leap = UNIX_EPOCH + std::time::Duration::from_secs(951_782_400);
        assert_eq!(http_date(leap), "Tue, 29 Feb 2000 00:00:00 GMT");
    }
}
