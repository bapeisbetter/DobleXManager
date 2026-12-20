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
pub struct WindowInfo {
    pub pid: u32,
    pub hwnd: isize,
    pub title: String,
    pub rect: ScreenRect,
    pub monitor_index: Option<usize>,
    pub is_minimized: bool,
    pub is_hung: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedWindowRect {
    pub pid: u32,
    pub rect: ScreenRect,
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloseProcessResult {
    pub pid: u32,
    pub closed: bool,
    pub method: String,
    pub message: String,
}

/// Computes target window rectangles for `n` windows inside `area` using an adaptive
/// 3:2 grid heuristic with graceful overlap fallback when windows exceed minimum size.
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
            return 0;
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
pub fn get_window_info_for_pid(pid: u32) -> Option<WindowInfo> {
    use windows_sys::Win32::Foundation::{HWND, RECT};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetWindowRect, GetWindowTextW, IsHungAppWindow, IsIconic,
    };

    let hwnd_val = find_main_hwnd_for_pid(pid)?;
    let hwnd = hwnd_val as HWND;

    let mut raw_rect = RECT {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
    };
    let has_rect = unsafe { GetWindowRect(hwnd, &mut raw_rect) != 0 };
    if !has_rect {
        return None;
    }

    let mut title_buf = [0u16; 256];
    let title_len = unsafe { GetWindowTextW(hwnd, title_buf.as_mut_ptr(), title_buf.len() as i32) };
    let title = if title_len > 0 {
        String::from_utf16_lossy(&title_buf[..title_len as usize])
    } else {
        String::new()
    };

    let is_minimized = unsafe { IsIconic(hwnd) != 0 };
    let is_hung = unsafe { IsHungAppWindow(hwnd) != 0 };

    let rect = ScreenRect {
        left: raw_rect.left,
        top: raw_rect.top,
        right: raw_rect.right,
        bottom: raw_rect.bottom,
    };

    let center_x = (rect.left + rect.right) / 2;
    let center_y = (rect.top + rect.bottom) / 2;
    let monitors = enumerate_monitors();
    let monitor_index = monitors
        .iter()
        .find(|m| {
            center_x >= m.work_area.left
                && center_x <= m.work_area.right
                && center_y >= m.work_area.top
                && center_y <= m.work_area.bottom
        })
        .map(|m| m.index);

    Some(WindowInfo {
        pid,
        hwnd: hwnd_val,
        title,
        rect,
        monitor_index,
        is_minimized,
        is_hung,
    })
}

#[cfg(not(windows))]
pub fn get_window_info_for_pid(_pid: u32) -> Option<WindowInfo> {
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

/// Closes a verified Roblox process gracefully via `WM_CLOSE`, waits up to 2.5s to confirm
/// termination, and only invokes `TerminateProcess` when `force == true`.
#[cfg(windows)]
pub fn close_process_safely(pid: u32, force: bool) -> Result<CloseProcessResult, AppError> {
    use windows_sys::Win32::Foundation::{CloseHandle, HWND, WAIT_OBJECT_0};
    use windows_sys::Win32::System::Threading::{
        OpenProcess, TerminateProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};

    if let Some(hwnd_val) = find_main_hwnd_for_pid(pid) {
        unsafe {
            PostMessageW(hwnd_val as HWND, WM_CLOSE, 0, 0);
        }
    }

    let access = if force {
        PROCESS_SYNCHRONIZE | PROCESS_TERMINATE
    } else {
        PROCESS_SYNCHRONIZE
    };

    let handle = unsafe { OpenProcess(access, 0, pid) };
    if handle.is_null() {
        return Ok(CloseProcessResult {
            pid,
            closed: true,
            method: "already_exited".to_string(),
            message: format!("El proceso PID {} ya había finalizado.", pid),
        });
    }

    let wait_res = unsafe { WaitForSingleObject(handle, 2_500) };
    if wait_res == WAIT_OBJECT_0 {
        unsafe { CloseHandle(handle) };
        return Ok(CloseProcessResult {
            pid,
            closed: true,
            method: "graceful_wm_close".to_string(),
            message: format!("Instancia PID {} cerrada de forma ordenada.", pid),
        });
    }

    if !force {
        unsafe { CloseHandle(handle) };
        return Ok(CloseProcessResult {
            pid,
            closed: false,
            method: "graceful_timeout".to_string(),
            message: format!(
                "La instancia PID {} no respondió al cierre gradual. Usa cierre forzado con confirmación si deseas terminarla.",
                pid
            ),
        });
    }

    let terminated = unsafe { TerminateProcess(handle, 0) != 0 };
    if terminated {
        unsafe { WaitForSingleObject(handle, 1_500) };
    }
    unsafe { CloseHandle(handle) };

    Ok(CloseProcessResult {
        pid,
        closed: terminated,
        method: if terminated {
            "force_terminate".to_string()
        } else {
            "force_failed".to_string()
        },
        message: if terminated {
            format!("Instancia PID {} finalizada mediante cierre forzado confirmado.", pid)
        } else {
            format!("No se pudo finalizar el proceso PID {}.", pid)
        },
    })
}

#[cfg(not(windows))]
pub fn close_process_safely(_pid: u32, _force: bool) -> Result<CloseProcessResult, AppError> {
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

pub fn capture_window_positions(pids: &[u32]) -> Vec<SavedWindowRect> {
    pids.iter()
        .filter_map(|&pid| {
            get_window_info_for_pid(pid).map(|info| SavedWindowRect {
                pid,
                rect: info.rect,
            })
        })
        .collect()
}

#[cfg(windows)]
pub fn restore_window_positions(saved: &[SavedWindowRect]) -> Result<usize, AppError> {
    use std::ptr;
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        IsIconic, SetWindowPos, ShowWindow, SWP_NOACTIVATE, SWP_NOSENDCHANGING, SWP_NOZORDER,
        SW_RESTORE,
    };

    let mut restored = 0usize;
    for item in saved {
        if let Some(hwnd_val) = find_main_hwnd_for_pid(item.pid) {
            let hwnd = hwnd_val as HWND;
            unsafe {
                if IsIconic(hwnd) != 0 {
                    ShowWindow(hwnd, SW_RESTORE);
                }
                let ok = SetWindowPos(
                    hwnd,
                    ptr::null_mut(),
                    item.rect.left,
                    item.rect.top,
                    item.rect.width().max(200),
                    item.rect.height().max(150),
                    SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOSENDCHANGING,
                );
                if ok != 0 {
                    restored += 1;
                }
            }
        }
    }
    Ok(restored)
}

#[cfg(not(windows))]
pub fn restore_window_positions(_saved: &[SavedWindowRect]) -> Result<usize, AppError> {
    Err(AppError::Win32(
        "La restauración de posiciones Win32 solo está disponible en Windows".into(),
    ))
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

    let gap = opts.gap.unwrap_or(8);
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
        let mon_idx = opts
            .monitor_index
            .unwrap_or(0)
            .min(monitors.len().saturating_sub(1));
        let mon = &monitors[mon_idx];
        let rects = compute_grid_rects(
            hwnds.len(),
            mon.work_area,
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
    fn computes_balanced_grid_for_four_windows_on_1080p() {
        let area = ScreenRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1040,
        };
        let (cols, rows) = compute_grid_dimensions(4, area, 8, None, None);
        assert_eq!((cols, rows), (2, 2));

        let rects = compute_grid_rects(4, area, None, None, 8, 8);
        assert_eq!(rects.len(), 4);
        assert!(rects.iter().all(|r| r.width() > 900 && r.height() > 480));
        assert!(rects[0].right < rects[1].left);
        assert!(rects[0].bottom < rects[2].top);
    }

    #[test]
    fn respects_explicit_columns_and_margins() {
        let area = ScreenRect {
            left: 0,
            top: 0,
            right: 2560,
            bottom: 1400,
        };
        let rects = compute_grid_rects(3, area, Some(3), Some(1), 10, 20);
        assert_eq!(rects.len(), 3);
        assert_eq!(rects[0].left, 20);
        assert_eq!(rects[0].top, 20);
    }
}

/// Minimizes the main window of a Roblox process safely via Win32 `ShowWindow`.
pub fn minimize_process_window(pid: u32) -> Result<bool, AppError> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::WindowsAndMessaging::{IsWindow, ShowWindow, SW_MINIMIZE};
        let Some(hwnd_val) = find_main_hwnd_for_pid(pid) else {
            return Ok(false);
        };
        let hwnd = hwnd_val as HWND;
        unsafe {
            if IsWindow(hwnd) == 0 {
                return Ok(false);
            }
            ShowWindow(hwnd, SW_MINIMIZE);
        }
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = pid;
        Ok(false)
    }
}

/// Restores a minimized window of a Roblox process safely via Win32 `ShowWindow`.
pub fn restore_process_window(pid: u32) -> Result<bool, AppError> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::WindowsAndMessaging::{IsWindow, ShowWindow, SW_RESTORE};
        let Some(hwnd_val) = find_main_hwnd_for_pid(pid) else {
            return Ok(false);
        };
        let hwnd = hwnd_val as HWND;
        unsafe {
            if IsWindow(hwnd) == 0 {
                return Ok(false);
            }
            ShowWindow(hwnd, SW_RESTORE);
        }
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = pid;
        Ok(false)
    }
}
