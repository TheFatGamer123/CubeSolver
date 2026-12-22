// Cubesolver Rust core compiled to WebAssembly (wasm32-unknown-unknown),
// zero dependencies. Exposes a tiny C ABI used from JS:
//
//   alloc(len) -> ptr            reserve `len` bytes for the request JSON
//   solve(ptr, len) -> u64       packed (resultPtr | resultLen << 32)
//   free(ptr, len)               release a buffer
//   ping(x) -> x + 1             sanity check
//
// The module imports env.now_ms() (milliseconds) for time-limited search.

mod algs_gen;
mod config;
mod cost;
mod cube;
mod json;
mod moves_gen;
mod planner;
mod search;
mod tables;

#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "env")]
extern "C" {
    fn now_ms() -> f64;
}

#[cfg(target_arch = "wasm32")]
pub fn time_now() -> f64 {
    unsafe { now_ms() }
}

#[cfg(not(target_arch = "wasm32"))]
pub fn time_now() -> f64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64() * 1000.0)
        .unwrap_or(0.0)
}

/// Allocate `len` bytes in the wasm heap. Returns a pointer aligned to 1.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return std::ptr::NonNull::<u8>::dangling().as_ptr();
    }
    let layout = match std::alloc::Layout::from_size_align(len, 1) {
        Ok(l) => l,
        Err(_) => return std::ptr::null_mut(),
    };
    unsafe { std::alloc::alloc(layout) }
}

/// Free a buffer previously returned by `alloc`.
#[no_mangle]
pub extern "C" fn free(ptr: *mut u8, len: usize) {
    if len == 0 || ptr.is_null() {
        return;
    }
    if let Ok(layout) = std::alloc::Layout::from_size_align(len, 1) {
        unsafe { std::alloc::dealloc(ptr, layout) };
    }
}

/// Release the result buffer returned (packed) by `solve`.
#[no_mangle]
pub extern "C" fn free_result(ptr: *mut u8, len: usize) {
    if len == 0 || ptr.is_null() {
        return;
    }
    unsafe {
        let slice = std::ptr::slice_from_raw_parts_mut(ptr, len);
        drop(Box::from_raw(slice));
    }
}

static mut PANIC_BUF: [u8; 1024] = [0; 1024];
static mut PANIC_LEN: usize = 0;

/// Debug helper: packed ptr|len of the last panic message (if any).
#[no_mangle]
pub extern "C" fn last_panic() -> u64 {
    unsafe {
        let p = std::ptr::addr_of!(PANIC_BUF) as u32 as u64;
        let l = PANIC_LEN as u64;
        p | (l << 32)
    }
}

/// Run the solver on a JSON request. Returns ptr | (len << 32); the buffer is
/// owned by the caller until `free_result`.
#[no_mangle]
pub extern "C" fn solve(ptr: *const u8, len: usize) -> u64 {
    std::panic::set_hook(Box::new(|info| {
        let msg = format!("{}", info);
        let bytes = msg.as_bytes();
        let n = bytes.len().min(1023);
        unsafe {
            let buf = std::ptr::addr_of_mut!(PANIC_BUF) as *mut u8;
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), buf, n);
            PANIC_LEN = n;
        }
    }));
    let bytes: &[u8] = if len == 0 || ptr.is_null() {
        &[]
    } else {
        unsafe { std::slice::from_raw_parts(ptr, len) }
    };
    let input = String::from_utf8_lossy(bytes);
    let output = planner::run_solve(&input);
    let boxed = output.into_bytes().into_boxed_slice();
    let out_len = boxed.len();
    let out_ptr = Box::leak(boxed).as_mut_ptr();
    (out_ptr as u32 as u64) | ((out_len as u64) << 32)
}

#[no_mangle]
pub extern "C" fn ping(x: u32) -> u32 {
    x.wrapping_add(1)
}

/// Build the lazily-initialized solver tables ahead of the first solve.
#[no_mangle]
pub extern "C" fn warmup() {
    tables::with_tables(|_| {});
}
