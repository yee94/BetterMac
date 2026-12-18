use std::collections::HashMap;
use std::ffi::{CString, c_char, c_void};
use std::path::{Path, PathBuf};
use std::ptr;
use std::sync::{Mutex, OnceLock};

use serde::Deserialize;

use crate::macos::ffi::{AutoreleasePool, objc_getClass, objc_msgSend, sel_registerName};

const ICON_SIZE_PX: isize = 64;
const MAX_ICON_CACHE_ENTRIES: usize = 128;

#[repr(C)]
#[derive(Clone, Copy)]
struct NSPoint {
    x: f64,
    y: f64,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct NSSize {
    width: f64,
    height: f64,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct NSRect {
    origin: NSPoint,
    size: NSSize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IconRequest {
    pub cache_key: String,
    pub action_type: String,
    pub target: String,
}

static ICON_CACHE: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();

fn icon_cache() -> &'static Mutex<HashMap<String, String>> {
    ICON_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Batch resolve real macOS icons (apps, folders, commands, web browser) as 64×64 PNG data URIs.
pub fn resolve_target_icons_json(requests_json: &str) -> String {
    let Ok(requests) = serde_json::from_str::<Vec<IconRequest>>(requests_json) else {
        return "{}".to_owned();
    };

    let mut out = HashMap::<String, String>::new();
    for req in requests {
        if req.cache_key.is_empty() || req.action_type == "group" {
            continue;
        }
        if let Some(uri) = resolve_icon_cached(&req.cache_key, &req.action_type, &req.target) {
            out.insert(req.cache_key, uri);
        }
    }

    serde_json::to_string(&out).unwrap_or_else(|_| "{}".to_owned())
}

fn resolve_icon_cached(cache_key: &str, action_type: &str, target: &str) -> Option<String> {
    if let Ok(guard) = icon_cache().lock() {
        if let Some(cached) = guard.get(cache_key) {
            return Some(cached.clone());
        }
    }

    let resolved = resolve_icon_uncached(action_type, target)?;
    if let Ok(mut guard) = icon_cache().lock() {
        if guard.len() >= MAX_ICON_CACHE_ENTRIES && !guard.contains_key(cache_key) {
            guard.clear();
        }
        guard.insert(cache_key.to_owned(), resolved.clone());
    }
    Some(resolved)
}

fn resolve_icon_uncached(action_type: &str, target: &str) -> Option<String> {
    let _pool = AutoreleasePool::new();
    let trimmed = target.trim();

    unsafe {
        let ws = shared_workspace();
        if ws.is_null() {
            return None;
        }

        let ns_image = match action_type {
            "app" => resolve_app_icon(ws, trimmed),
            "folder" => resolve_folder_icon(ws, trimmed),
            "command" => resolve_command_icon(ws),
            "url" => resolve_url_icon(ws, trimmed),
            _ => ptr::null_mut(),
        };

        if ns_image.is_null() {
            return None;
        }

        let png_bytes = render_nsimage_to_png(ns_image, ICON_SIZE_PX)?;
        if png_bytes.is_empty() {
            return None;
        }
        Some(format!("data:image/png;base64,{}", base64_encode(&png_bytes)))
    }
}

unsafe fn shared_workspace() -> *mut c_void {
    unsafe {
        let ws_cls = objc_getClass(c"NSWorkspace".as_ptr());
        if ws_cls.is_null() {
            return ptr::null_mut();
        }
        let sel_shared = sel_registerName(c"sharedWorkspace".as_ptr());
        let msg_id: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        msg_id(ws_cls, sel_shared)
    }
}

unsafe fn nsstring_from_str(s: &str) -> *mut c_void {
    let Ok(cstr) = CString::new(s) else {
        return ptr::null_mut();
    };
    unsafe {
        let cls = objc_getClass(c"NSString".as_ptr());
        if cls.is_null() {
            return ptr::null_mut();
        }
        let sel = sel_registerName(c"stringWithUTF8String:".as_ptr());
        let msg: extern "C" fn(*mut c_void, *mut c_void, *const c_char) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        msg(cls, sel, cstr.as_ptr())
    }
}

unsafe fn icon_for_file_path(ws: *mut c_void, path: &str) -> *mut c_void {
    unsafe {
        let ns_path = nsstring_from_str(path);
        if ns_path.is_null() {
            return ptr::null_mut();
        }
        let sel = sel_registerName(c"iconForFile:".as_ptr());
        let msg: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        msg(ws, sel, ns_path)
    }
}

unsafe fn icon_for_file_type(ws: *mut c_void, file_type: &str) -> *mut c_void {
    unsafe {
        let ns_type = nsstring_from_str(file_type);
        if ns_type.is_null() {
            return ptr::null_mut();
        }
        let sel = sel_registerName(c"iconForFileType:".as_ptr());
        let msg: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        msg(ws, sel, ns_type)
    }
}

unsafe fn icon_for_bundle_id(ws: *mut c_void, bundle_id: &str) -> *mut c_void {
    unsafe {
        let ns_bid = nsstring_from_str(bundle_id);
        if ns_bid.is_null() {
            return ptr::null_mut();
        }
        let sel_url = sel_registerName(c"URLForApplicationWithBundleIdentifier:".as_ptr());
        let msg_url: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let url = msg_url(ws, sel_url, ns_bid);
        if url.is_null() {
            return ptr::null_mut();
        }
        let sel_path = sel_registerName(c"path".as_ptr());
        let msg_id: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let ns_path = msg_id(url, sel_path);
        if ns_path.is_null() {
            return ptr::null_mut();
        }
        let sel_icon = sel_registerName(c"iconForFile:".as_ptr());
        msg_url(ws, sel_icon, ns_path)
    }
}

unsafe fn resolve_app_icon(ws: *mut c_void, target: &str) -> *mut c_void {
    if target.is_empty() {
        return ptr::null_mut();
    }
    unsafe {
        let expanded = expand_tilde(target);
        if expanded.starts_with('/') && Path::new(&expanded).exists() {
            let img = icon_for_file_path(ws, &expanded);
            if !img.is_null() {
                return img;
            }
        }

        // Standard bundle identifier lookup via LaunchServices / NSWorkspace.
        if target.contains('.') && !target.ends_with(".app") {
            let img = icon_for_bundle_id(ws, target);
            if !img.is_null() {
                return img;
            }
        }

        // App name or `.app` basename lookup across standard macOS app directories.
        let app_filename = if target.ends_with(".app") {
            target.to_owned()
        } else {
            format!("{target}.app")
        };
        let search_dirs = [
            PathBuf::from("/Applications"),
            PathBuf::from("/System/Applications"),
            PathBuf::from("/System/Applications/Utilities"),
            std::env::var_os("HOME")
                .map(|h| PathBuf::from(h).join("Applications"))
                .unwrap_or_default(),
        ];
        for dir in search_dirs {
            let candidate = dir.join(&app_filename);
            if candidate.exists() {
                let img = icon_for_file_path(ws, &candidate.to_string_lossy());
                if !img.is_null() {
                    return img;
                }
            }
        }

        // Fallback: NSWorkspace fullPathForApplication:
        let ns_name = nsstring_from_str(target);
        if !ns_name.is_null() {
            let sel_full = sel_registerName(c"fullPathForApplication:".as_ptr());
            let msg: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> *mut c_void =
                std::mem::transmute(objc_msgSend as *const ());
            let ns_path = msg(ws, sel_full, ns_name);
            if !ns_path.is_null() {
                let sel_icon = sel_registerName(c"iconForFile:".as_ptr());
                let img = msg(ws, sel_icon, ns_path);
                if !img.is_null() {
                    return img;
                }
            }
        }

        icon_for_file_type(ws, "app")
    }
}

unsafe fn resolve_folder_icon(ws: *mut c_void, target: &str) -> *mut c_void {
    unsafe {
        if !target.is_empty() {
            let expanded = expand_tilde(target);
            if Path::new(&expanded).exists() {
                let img = icon_for_file_path(ws, &expanded);
                if !img.is_null() {
                    return img;
                }
            }
        }
        let img = icon_for_file_type(ws, "public.folder");
        if !img.is_null() {
            return img;
        }
        icon_for_file_path(ws, "/Applications")
    }
}

unsafe fn resolve_command_icon(ws: *mut c_void) -> *mut c_void {
    unsafe {
        let img = icon_for_bundle_id(ws, "com.apple.Terminal");
        if !img.is_null() {
            return img;
        }
        let fallback = "/System/Applications/Utilities/Terminal.app";
        if Path::new(fallback).exists() {
            return icon_for_file_path(ws, fallback);
        }
        icon_for_file_type(ws, "command")
    }
}

unsafe fn resolve_url_icon(ws: *mut c_void, target: &str) -> *mut c_void {
    unsafe {
        let url_str = if target.contains("://") {
            target.to_owned()
        } else {
            "https://apple.com".to_owned()
        };
        let ns_str = nsstring_from_str(&url_str);
        if !ns_str.is_null() {
            let url_cls = objc_getClass(c"NSURL".as_ptr());
            if !url_cls.is_null() {
                let sel_with_str = sel_registerName(c"URLWithString:".as_ptr());
                let msg_arg: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> *mut c_void =
                    std::mem::transmute(objc_msgSend as *const ());
                let ns_url = msg_arg(url_cls, sel_with_str, ns_str);
                if !ns_url.is_null() {
                    let sel_open = sel_registerName(c"URLForApplicationToOpenURL:".as_ptr());
                    let app_url = msg_arg(ws, sel_open, ns_url);
                    if !app_url.is_null() {
                        let sel_path = sel_registerName(c"path".as_ptr());
                        let msg_id: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
                            std::mem::transmute(objc_msgSend as *const ());
                        let ns_path = msg_id(app_url, sel_path);
                        if !ns_path.is_null() {
                            let sel_icon = sel_registerName(c"iconForFile:".as_ptr());
                            let img = msg_arg(ws, sel_icon, ns_path);
                            if !img.is_null() {
                                return img;
                            }
                        }
                    }
                }
            }
        }
        icon_for_bundle_id(ws, "com.apple.Safari")
    }
}

/// Render an `NSImage*` into a crisp square RGBA `NSBitmapImageRep` and encode it as PNG bytes.
unsafe fn render_nsimage_to_png(ns_image: *mut c_void, size_px: isize) -> Option<Vec<u8>> {
    unsafe {
        let rep_cls = objc_getClass(c"NSBitmapImageRep".as_ptr());
        let ctx_cls = objc_getClass(c"NSGraphicsContext".as_ptr());
        let dict_cls = objc_getClass(c"NSDictionary".as_ptr());
        if rep_cls.is_null() || ctx_cls.is_null() || dict_cls.is_null() {
            return None;
        }

        let sel_alloc = sel_registerName(c"alloc".as_ptr());
        let msg_id: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let rep_alloc = msg_id(rep_cls, sel_alloc);
        if rep_alloc.is_null() {
            return None;
        }

        let color_space = nsstring_from_str("NSCalibratedRGBColorSpace");
        let sel_init = sel_registerName(
            c"initWithBitmapDataPlanes:pixelsWide:pixelsHigh:bitsPerSample:samplesPerPixel:hasAlpha:isPlanar:colorSpaceName:bytesPerRow:bitsPerPixel:"
                .as_ptr(),
        );
        let msg_init: extern "C" fn(
            *mut c_void,
            *mut c_void,
            *mut *mut u8,
            isize,
            isize,
            isize,
            isize,
            bool,
            bool,
            *mut c_void,
            isize,
            isize,
        ) -> *mut c_void = std::mem::transmute(objc_msgSend as *const ());

        let rep = msg_init(
            rep_alloc,
            sel_init,
            ptr::null_mut(),
            size_px,
            size_px,
            8,
            4,
            true,
            false,
            color_space,
            0,
            0,
        );
        if rep.is_null() {
            return None;
        }

        let sel_set_size = sel_registerName(c"setSize:".as_ptr());
        let msg_set_size: extern "C" fn(*mut c_void, *mut c_void, NSSize) =
            std::mem::transmute(objc_msgSend as *const ());
        let target_size = NSSize {
            width: size_px as f64,
            height: size_px as f64,
        };
        msg_set_size(rep, sel_set_size, target_size);

        let sel_ctx_with_rep = sel_registerName(c"graphicsContextWithBitmapImageRep:".as_ptr());
        let msg_arg: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let ctx = msg_arg(ctx_cls, sel_ctx_with_rep, rep);
        if ctx.is_null() {
            release_obj(rep);
            return None;
        }

        let sel_save = sel_registerName(c"saveGraphicsState".as_ptr());
        let sel_restore = sel_registerName(c"restoreGraphicsState".as_ptr());
        let msg_void: extern "C" fn(*mut c_void, *mut c_void) =
            std::mem::transmute(objc_msgSend as *const ());
        msg_void(ctx_cls, sel_save);

        let sel_set_ctx = sel_registerName(c"setCurrentContext:".as_ptr());
        let msg_set_ctx: extern "C" fn(*mut c_void, *mut c_void, *mut c_void) =
            std::mem::transmute(objc_msgSend as *const ());
        msg_set_ctx(ctx_cls, sel_set_ctx, ctx);

        // NSImageInterpolationHigh = 3
        let sel_interp = sel_registerName(c"setImageInterpolation:".as_ptr());
        let msg_set_usize: extern "C" fn(*mut c_void, *mut c_void, usize) =
            std::mem::transmute(objc_msgSend as *const ());
        msg_set_usize(ctx, sel_interp, 3);

        let dst_rect = NSRect {
            origin: NSPoint { x: 0.0, y: 0.0 },
            size: target_size,
        };
        let zero_rect = NSRect {
            origin: NSPoint { x: 0.0, y: 0.0 },
            size: NSSize {
                width: 0.0,
                height: 0.0,
            },
        };

        // NSCompositingOperationSourceOver = 2
        let sel_draw = sel_registerName(c"drawInRect:fromRect:operation:fraction:".as_ptr());
        let msg_draw: extern "C" fn(*mut c_void, *mut c_void, NSRect, NSRect, usize, f64) =
            std::mem::transmute(objc_msgSend as *const ());
        msg_draw(ns_image, sel_draw, dst_rect, zero_rect, 2, 1.0);

        msg_void(ctx_cls, sel_restore);

        let sel_dict = sel_registerName(c"dictionary".as_ptr());
        let empty_dict = msg_id(dict_cls, sel_dict);

        // NSBitmapImageFileTypePNG = 4
        let sel_rep_type = sel_registerName(c"representationUsingType:properties:".as_ptr());
        let msg_png: extern "C" fn(*mut c_void, *mut c_void, usize, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let png_data = msg_png(rep, sel_rep_type, 4, empty_dict);

        let result = if !png_data.is_null() {
            let sel_len = sel_registerName(c"length".as_ptr());
            let sel_bytes = sel_registerName(c"bytes".as_ptr());
            let msg_len: extern "C" fn(*mut c_void, *mut c_void) -> usize =
                std::mem::transmute(objc_msgSend as *const ());
            let msg_bytes: extern "C" fn(*mut c_void, *mut c_void) -> *const u8 =
                std::mem::transmute(objc_msgSend as *const ());
            let len = msg_len(png_data, sel_len);
            let bytes = msg_bytes(png_data, sel_bytes);
            if len > 0 && !bytes.is_null() {
                Some(std::slice::from_raw_parts(bytes, len).to_vec())
            } else {
                None
            }
        } else {
            None
        };

        release_obj(rep);
        result
    }
}

unsafe fn release_obj(obj: *mut c_void) {
    if obj.is_null() {
        return;
    }
    unsafe {
        let sel = sel_registerName(c"release".as_ptr());
        let msg: extern "C" fn(*mut c_void, *mut c_void) =
            std::mem::transmute(objc_msgSend as *const ());
        msg(obj, sel);
    }
}

fn expand_tilde(raw: &str) -> String {
    if let Some(rest) = raw.strip_prefix("~/") {
        if let Some(home) = std::env::var_os("HOME") {
            return PathBuf::from(home)
                .join(rest)
                .to_string_lossy()
                .into_owned();
        }
    } else if raw == "~" {
        if let Some(home) = std::env::var_os("HOME") {
            return home.to_string_lossy().into_owned();
        }
    }
    raw.to_owned()
}

/// Pure-Rust RFC 4648 standard Base64 encoder (zero extra crate dependencies).
pub fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    let mut chunks = input.chunks_exact(3);
    for chunk in &mut chunks {
        let n = ((chunk[0] as u32) << 16) | ((chunk[1] as u32) << 8) | (chunk[2] as u32);
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
        out.push(TABLE[(n & 0x3F) as usize] as char);
    }
    let rem = chunks.remainder();
    match rem.len() {
        1 => {
            let n = (rem[0] as u32) << 16;
            out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
            out.push('=');
            out.push('=');
        }
        2 => {
            let n = ((rem[0] as u32) << 16) | ((rem[1] as u32) << 8);
            out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
            out.push('=');
        }
        _ => {}
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base64_decode_for_test(input: &str) -> Vec<u8> {
        let val = |b: u8| -> Option<u8> {
            match b {
                b'A'..=b'Z' => Some(b - b'A'),
                b'a'..=b'z' => Some(b - b'a' + 26),
                b'0'..=b'9' => Some(b - b'0' + 52),
                b'+' => Some(62),
                b'/' => Some(63),
                _ => None,
            }
        };
        let bytes = input.as_bytes();
        let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
        for chunk in bytes.chunks(4) {
            if chunk.len() < 4 {
                break;
            }
            let a = val(chunk[0]).unwrap_or(0);
            let b = val(chunk[1]).unwrap_or(0);
            out.push((a << 2) | (b >> 4));
            if chunk[2] != b'=' {
                let c = val(chunk[2]).unwrap_or(0);
                out.push((b << 4) | (c >> 2));
                if chunk[3] != b'=' {
                    let d = val(chunk[3]).unwrap_or(0);
                    out.push((c << 6) | d);
                }
            }
        }
        out
    }

    fn assert_valid_64px_png_data_uri(uri: &str) {
        let b64 = uri
            .strip_prefix("data:image/png;base64,")
            .expect("must have PNG data URI prefix");
        let bytes = base64_decode_for_test(b64);
        assert!(bytes.len() > 64, "PNG payload too small: {}", bytes.len());
        // PNG signature + IHDR chunk dimensions at offsets 16..24
        assert_eq!(&bytes[0..8], b"\x89PNG\r\n\x1a\n");
        let width = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let height = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        assert_eq!((width, height), (64, 64));
    }

    #[test]
    fn base64_encode_matches_rfc4648_vectors() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn extracts_real_macos_app_folder_command_and_url_icons_as_64px_png() {
        let reqs = serde_json::json!([
            { "cacheKey": "app:com.apple.finder", "actionType": "app", "target": "com.apple.finder" },
            { "cacheKey": "app:com.apple.Safari", "actionType": "app", "target": "com.apple.Safari" },
            { "cacheKey": "folder:/Applications", "actionType": "folder", "target": "/Applications" },
            { "cacheKey": "folder:~/Downloads", "actionType": "folder", "target": "~/Downloads" },
            { "cacheKey": "command:echo hi", "actionType": "command", "target": "echo hi" },
            { "cacheKey": "url:https://apple.com", "actionType": "url", "target": "https://apple.com" },
            { "cacheKey": "group:", "actionType": "group", "target": "" }
        ]);
        let json = resolve_target_icons_json(&reqs.to_string());
        let map: HashMap<String, String> = serde_json::from_str(&json).expect("valid JSON map");

        for key in [
            "app:com.apple.finder",
            "app:com.apple.Safari",
            "folder:/Applications",
            "folder:~/Downloads",
            "command:echo hi",
            "url:https://apple.com",
        ] {
            let uri = map
                .get(key)
                .unwrap_or_else(|| panic!("expected icon for {key}"));
            assert_valid_64px_png_data_uri(uri);
        }
        assert!(
            !map.contains_key("group:"),
            "group entries should not produce a target icon"
        );

        // Second call hits in-memory cache and returns identical URI.
        let json2 = resolve_target_icons_json(&reqs.to_string());
        let map2: HashMap<String, String> = serde_json::from_str(&json2).expect("valid JSON map");
        assert_eq!(
            map.get("app:com.apple.finder"),
            map2.get("app:com.apple.finder")
        );
    }
}
