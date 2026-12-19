use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, RwLock};
use std::thread::JoinHandle;

use serde::{Deserialize, Serialize};

use crate::errors::AppError;

pub const ROBLOX_MIN_WINDOW_W: i32 = 816;
pub const ROBLOX_MIN_WINDOW_H: i32 = 638;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ScreenRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl ScreenRect {
    pub fn width(&self) -> i32 {
        (self.right - self.left).max(0)
    }

    pub fn height(&self) -> i32 {
        (self.bottom - self.top).max(0)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub index: usize,
    pub device: String,
    pub work_area: ScreenRect,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GridLayoutOptions {
    pub cols: Option<usize>,
    pub rows: Option<usize>,
    pub gap: Option<i32>,
    pub margin: Option<i32>,
    pub monitor_index: Option<usize>,
    pub span_all_monitors: Option<bool>,
}

/// Computes target window rectangles for `n` Roblox windows inside `area`,
/// mirroring Roblox-MultiHub's `WindowLayout.cs` 3:2 auto-grid and overlap fallback.
pub fn compute_grid_rects(
    n: usize,
    area: ScreenRect,
    cols_opt: Option<usize>,
    rows_opt: Option<usize>,
    gap: i32,
    margin: i32,
) -> Vec<ScreenRect> {
    if n == 0 {
        return Vec::new();
    }

    let safe_margin = margin.max(0);
    let safe_gap = gap.max(0);
    let inner = {
        let candidate = ScreenRect {
            left: area.left + safe_margin,
            top: area.top + safe_margin,
            right: area.right - safe_margin,
            bottom: area.bottom - safe_margin,
        };
        if candidate.width() >= 100 && candidate.height() >= 100 {
            candidate
        } else {
            area
        }
    };

    let (cols, rows) = compute_grid_dimensions(n, inner, safe_gap, cols_opt, rows_opt);
    let cell_w = (inner.width() - safe_gap * (cols as i32 - 1)) as f64 / cols as f64;
    let cell_h = (inner.height() - safe_gap * (rows as i32 - 1)) as f64 / rows as f64;

    let mut rects = Vec::with_capacity(n);

    if cell_w >= 200.0 && cell_h >= 150.0 {
        for i in 0..n {
            let row = i / cols;
            let col = i % cols;
            let left = inner.left
                + ((col as f64) * (inner.width() + safe_gap) as f64 / cols as f64).round() as i32;
            let right = inner.left
                + (((col + 1) as f64) * (inner.width() + safe_gap) as f64 / cols as f64).round()
                    as i32
                - safe_gap;
            let top = inner.top
                + ((row as f64) * (inner.height() + safe_gap) as f64 / rows as f64).round() as i32;
            let bottom = inner.top
                + (((row + 1) as f64) * (inner.height() + safe_gap) as f64 / rows as f64).round()
                    as i32
                - safe_gap;

            rects.push(ScreenRect {
                left,
                top,
                right: right.max(left + 120),
                bottom: bottom.max(top + 90),
            });
        }
    } else {
        // Overlap fallback when too many windows for a single screen
        let ow = ROBLOX_MIN_WINDOW_W.min(inner.width()).max(320);
        let oh = ROBLOX_MIN_WINDOW_H.min(inner.height()).max(240);
        for i in 0..n {
            let row = i / cols;
            let col = i % cols;
            let x = if cols > 1 && inner.width() > ow {
                inner.left
                    + (col as f64 * (inner.width() - ow) as f64 / (cols - 1) as f64).round() as i32
            } else {
                inner.left
            };
            let y = if rows > 1 && inner.height() > oh {
                inner.top
                    + (row as f64 * (inner.height() - oh) as f64 / (rows - 1) as f64).round() as i32
            } else {
                inner.top
            };
            rects.push(ScreenRect {
                left: x,
                top: y,
                right: x + ow,
                bottom: y + oh,
            });
        }
    }

    rects
}

pub fn compute_grid_dimensions(
    n: usize,
    area: ScreenRect,
    gap: i32,
    cols_opt: Option<usize>,
    rows_opt: Option<usize>,
) -> (usize, usize) {
    match (cols_opt.filter(|c| *c > 0), rows_opt.filter(|r| *r > 0)) {
        (Some(c), Some(r)) => {
            let rows = if c * r < n { n.div_ceil(c) } else { r };
            (c, rows.max(1))
        }
        (Some(c), None) => (c, n.div_ceil(c).max(1)),
        (None, Some(r)) => (n.div_ceil(r).max(1), r),
        (None, None) => {
            let mut best_cols = 1usize;
            let mut best_rows = n.max(1);
            let mut best_score = f64::MAX;

            for c in 1..=n {
                let r = n.div_ceil(c);
                let cw = ((area.width() - gap * (c as i32 - 1)) as f64 / c as f64).max(1.0);
                let ch = ((area.height() - gap * (r as i32 - 1)) as f64 / r as f64).max(1.0);
                let aspect_diff = ((cw / ch) - 1.5).abs();
                let empty_penalty = ((c * r - n) as f64) * 0.12;
                let score = aspect_diff + empty_penalty;
                if score < best_score {
                    best_score = score;
                    best_cols = c;
                    best_rows = r;
                }
            }

            (best_cols, best_rows)
        }
    }
}

/// Holds Roblox's Windows single-instance synchronization objects (`ROBLOX_singletonEvent` +
/// `ROBLOX_singletonMutex`) on a dedicated OS thread without injecting into any process.
pub struct MultiInstanceGuard {
    stop_flag: Arc<AtomicBool>,
    state: Arc<RwLock<String>>,
    _worker: Option<JoinHandle<()>>,
}

impl MultiInstanceGuard {
    pub fn start() -> Self {
        let stop_flag = Arc::new(AtomicBool::new(false));
        let state = Arc::new(RwLock::new("starting".to_string()));

        #[cfg(windows)]
        let worker = {
            let stop = Arc::clone(&stop_flag);
            let st = Arc::clone(&state);
            Some(std::thread::spawn(move || {
                run_windows_mutex_guard(stop, st);
            }))
        };

        #[cfg(not(windows))]
        let worker = {
            if let Ok(mut guard) = state.write() {
                *guard = "unsupported".to_string();
            }
            None
        };

        Self {
            stop_flag,
            state,
            _worker: worker,
        }
    }

    pub fn state(&self) -> String {
        self.state
            .read()
            .map(|s| s.clone())
            .unwrap_or_else(|_| "unknown".to_string())
    }
}

impl Drop for MultiInstanceGuard {
    fn drop(&mut self) {
        self.stop_flag.store(true, Ordering::SeqCst);
    }
}

#[cfg(windows)]
fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
fn run_windows_mutex_guard(stop: Arc<AtomicBool>, state: Arc<RwLock<String>>) {
    use std::ptr;
    use std::time::Duration;
    use windows_sys::Win32::Foundation::{CloseHandle, FALSE, TRUE, WAIT_OBJECT_0};
    use windows_sys::Win32::System::Threading::{
        CreateEventW, CreateMutexW, ReleaseMutex, WaitForSingleObject,
    };

    const WAIT_ABANDONED_CODE: u32 = 0x0000_0080;

    let event_name = to_wide_null("ROBLOX_singletonEvent");
    let mutex_name = to_wide_null("ROBLOX_singletonMutex");

    let ev_handle = unsafe { CreateEventW(ptr::null(), TRUE, FALSE, event_name.as_ptr()) };
    let mutex_handle = unsafe { CreateMutexW(ptr::null(), FALSE, mutex_name.as_ptr()) };

    if mutex_handle.is_null() {
        if let Ok(mut s) = state.write() {
            *s = "error".to_string();
        }
        if !ev_handle.is_null() {
            unsafe { CloseHandle(ev_handle) };
        }
        return;
    }

    let mut owned = false;
    while !stop.load(Ordering::SeqCst) {
        if !owned {
            let wait_res = unsafe { WaitForSingleObject(mutex_handle, 400) };
            if wait_res == WAIT_OBJECT_0 || wait_res == WAIT_ABANDONED_CODE {
                owned = true;
                if let Ok(mut s) = state.write() {
                    *s = "active".to_string();
                }
            } else if let Ok(mut s) = state.write() {
                *s = "waiting".to_string();
            }
        } else {
            std::thread::sleep(Duration::from_millis(300));
        }
    }

    if owned {
        unsafe { ReleaseMutex(mutex_handle) };
    }
    unsafe {
        CloseHandle(mutex_handle);
        if !ev_handle.is_null() {
            CloseHandle(ev_handle);
        }
    }
    if let Ok(mut s) = state.write() {
        *s = "off".to_string();
    }
}

#[cfg(windows)]
pub fn find_main_hwnd_for_pid(target_pid: u32) -> Option<isize> {
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindow, GetWindowThreadProcessId, IsWindowVisible, GW_OWNER,
    };

    struct SearchCtx {
        target_pid: u32,
        found: Option<isize>,
    }

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let ctx = &mut *(lparam as *mut SearchCtx);
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == ctx.target_pid
            && IsWindowVisible(hwnd) != 0
            && GetWindow(hwnd, GW_OWNER).is_null()
        {
            ctx.found = Some(hwnd as isize);
            return 0; // stop enumeration
        }
        1
    }

    let mut ctx = SearchCtx {
        target_pid,
        found: None,
    };
    unsafe {
        EnumWindows(Some(enum_proc), (&mut ctx as *mut SearchCtx) as LPARAM);
    }
    ctx.found
}

#[cfg(not(windows))]
pub fn find_main_hwnd_for_pid(_target_pid: u32) -> Option<isize> {
    None
}

#[cfg(windows)]
pub fn focus_window_by_pid(pid: u32) -> Result<bool, AppError> {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, IsIconic, IsWindow,
        SetForegroundWindow, ShowWindow, SW_RESTORE,
    };

    let Some(hwnd_val) = find_main_hwnd_for_pid(pid) else {
        return Ok(false);
    };
    let hwnd = hwnd_val as HWND;

    unsafe {
        if IsWindow(hwnd) == 0 {
            return Ok(false);
        }
        if IsIconic(hwnd) != 0 {
            ShowWindow(hwnd, SW_RESTORE);
        }
        let fg = GetForegroundWindow();
        if fg == hwnd {
            return Ok(true);
        }
        let mut dummy: u32 = 0;
        let fg_thread = if fg.is_null() {
            0
        } else {
            GetWindowThreadProcessId(fg, &mut dummy)
        };
        let me = GetCurrentThreadId();
        let attached = fg_thread != 0 && fg_thread != me && AttachThreadInput(me, fg_thread, 1) != 0;
        BringWindowToTop(hwnd);
        let ok = SetForegroundWindow(hwnd) != 0;
        if attached {
            AttachThreadInput(me, fg_thread, 0);
        }
        Ok(ok)
    }
}

#[cfg(not(windows))]
pub fn focus_window_by_pid(_pid: u32) -> Result<bool, AppError> {
    Err(AppError::Win32(
        "El enfoque de ventanas Win32 solo está disponible en Windows".into(),
    ))
}

#[cfg(windows)]
pub fn close_process_by_pid(pid: u32) -> Result<bool, AppError> {
    use windows_sys::Win32::Foundation::{CloseHandle, HWND};
    use windows_sys::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};
    use windows_sys::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};

    if let Some(hwnd_val) = find_main_hwnd_for_pid(pid) {
        unsafe {
            PostMessageW(hwnd_val as HWND, WM_CLOSE, 0, 0);
        }
    }

    let handle = unsafe { OpenProcess(PROCESS_TERMINATE, 0, pid) };
    if handle.is_null() {
        return Ok(false);
    }
    let terminated = unsafe { TerminateProcess(handle, 0) != 0 };
    unsafe { CloseHandle(handle) };
    Ok(terminated)
}

#[cfg(not(windows))]
pub fn close_process_by_pid(_pid: u32) -> Result<bool, AppError> {
    Err(AppError::Win32(
        "El cierre de procesos Win32 solo está disponible en Windows".into(),
    ))
}

#[cfg(windows)]
pub fn enumerate_monitors() -> Vec<MonitorInfo> {
    use std::mem::size_of;
    use std::ptr;
    use windows_sys::Win32::Foundation::{BOOL, LPARAM, RECT};
    use windows_sys::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFOEXW,
    };

    const MONITORINFOF_PRIMARY_FLAG: u32 = 1;

    unsafe extern "system" fn mon_proc(
        hmon: HMONITOR,
        _hdc: HDC,
        _rect: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        let list = &mut *(lparam as *mut Vec<MonitorInfo>);
        let mut info: MONITORINFOEXW = std::mem::zeroed();
        info.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
        if GetMonitorInfoW(hmon, &mut info.monitorInfo as *mut _) != 0 {
            let nul_pos = info
                .szDevice
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(info.szDevice.len());
            let device = String::from_utf16_lossy(&info.szDevice[..nul_pos]);
            let work = info.monitorInfo.rcWork;
            list.push(MonitorInfo {
                index: 0,
                device,
                work_area: ScreenRect {
                    left: work.left,
                    top: work.top,
                    right: work.right,
                    bottom: work.bottom,
                },
                is_primary: (info.monitorInfo.dwFlags & MONITORINFOF_PRIMARY_FLAG) != 0,
            });
        }
        1
    }

    let mut monitors: Vec<MonitorInfo> = Vec::new();
    unsafe {
        EnumDisplayMonitors(
            ptr::null_mut(),
            ptr::null(),
            Some(mon_proc),
            (&mut monitors as *mut Vec<MonitorInfo>) as LPARAM,
        );
    }

    monitors.sort_by(|a, b| {
        b.is_primary
            .cmp(&a.is_primary)
            .then_with(|| a.work_area.left.cmp(&b.work_area.left))
    });
    for (idx, m) in monitors.iter_mut().enumerate() {
        m.index = idx;
    }
    monitors
}

#[cfg(not(windows))]
pub fn enumerate_monitors() -> Vec<MonitorInfo> {
    vec![MonitorInfo {
        index: 0,
        device: "PRIMARY".to_string(),
        work_area: ScreenRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1040,
        },
        is_primary: true,
    }]
}

#[cfg(windows)]
pub fn apply_grid_layout(pids: &[u32], opts: &GridLayoutOptions) -> Result<usize, AppError> {
    use std::ptr;
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        IsIconic, SetWindowPos, ShowWindow, SWP_NOACTIVATE, SWP_NOSENDCHANGING, SWP_NOZORDER,
        SW_RESTORE,
    };

    let monitors = enumerate_monitors();
    if monitors.is_empty() {
        return Err(AppError::Win32("No se detectaron monitores activos".into()));
    }

    let hwnds: Vec<HWND> = pids
        .iter()
        .filter_map(|pid| find_main_hwnd_for_pid(*pid))
        .map(|h| h as HWND)
        .collect();

    if hwnds.is_empty() {
        return Ok(0);
    }

    let gap = opts.gap.unwrap_or(6);
    let margin = opts.margin.unwrap_or(8);
    let span_all = opts.span_all_monitors.unwrap_or(false) && monitors.len() > 1;

    let mut positioned = 0usize;

    if span_all {
        let per_monitor = hwnds.len().div_ceil(monitors.len());
        for (m_idx, chunk) in hwnds.chunks(per_monitor).enumerate() {
            let mon = &monitors[m_idx.min(monitors.len() - 1)];
            let rects = compute_grid_rects(
                chunk.len(),
                mon.work_area,
                opts.cols,
                opts.rows,
                gap,
                margin,
            );
            for (&hwnd, rect) in chunk.iter().zip(rects.iter()) {
                unsafe {
                    if IsIconic(hwnd) != 0 {
                        ShowWindow(hwnd, SW_RESTORE);
                    }
                    let ok = SetWindowPos(
                        hwnd,
                        ptr::null_mut(),
                        rect.left,
                        rect.top,
                        rect.width(),
                        rect.height(),
                        SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOSENDCHANGING,
                    );
                    if ok != 0 {
                        positioned += 1;
                    }
                }
            }
        }
    } else {
        let mon_idx = opts.monitor_index.unwrap_or(0).min(monitors.len() - 1);
        let rects = compute_grid_rects(
            hwnds.len(),
            monitors[mon_idx].work_area,
            opts.cols,
            opts.rows,
            gap,
            margin,
        );
        for (&hwnd, rect) in hwnds.iter().zip(rects.iter()) {
            unsafe {
                if IsIconic(hwnd) != 0 {
                    ShowWindow(hwnd, SW_RESTORE);
                }
                let ok = SetWindowPos(
                    hwnd,
                    ptr::null_mut(),
                    rect.left,
                    rect.top,
                    rect.width(),
                    rect.height(),
                    SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOSENDCHANGING,
                );
                if ok != 0 {
                    positioned += 1;
                }
            }
        }
    }

    Ok(positioned)
}

#[cfg(not(windows))]
pub fn apply_grid_layout(_pids: &[u32], _opts: &GridLayoutOptions) -> Result<usize, AppError> {
    Err(AppError::Win32(
        "El acomodo de ventanas Win32 solo está disponible en Windows".into(),
    ))
}

#[cfg(test)]
mod tests {
    use super::{compute_grid_dimensions, compute_grid_rects, ScreenRect};

    #[test]
    fn computes_2x2_grid_for_four_windows_on_1080p() {
        let area = ScreenRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1040,
        };
        let (cols, rows) = compute_grid_dimensions(4, area, 8, None, None);
        assert_eq!((cols, rows), (2, 2));

        let rects = compute_grid_rects(4, area, None, None, 8, 10);
        assert_eq!(rects.len(), 4);
        assert!(rects[0].left >= 10);
        assert!(rects[1].left > rects[0].right);
        assert!(rects[2].top > rects[0].bottom);
        assert!(rects[3].right <= 1910);
    }

    #[test]
    fn honors_custom_columns_and_rows() {
        let area = ScreenRect {
            left: 0,
            top: 0,
            right: 2560,
            bottom: 1400,
        };
        let (cols, rows) = compute_grid_dimensions(5, area, 6, Some(3), None);
        assert_eq!((cols, rows), (3, 2));
    }
}
