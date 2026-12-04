use serde::Serialize;
use std::collections::HashMap;
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::Manager;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

#[cfg(target_os = "windows")]
mod win_job {
    use std::ffi::c_void;
    use std::mem::size_of;
    use std::ptr::null_mut;

    type Handle = *mut c_void;
    const JOB_OBJECT_EXTENDED_LIMIT_INFORMATION: u32 = 9;
    const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE: u32 = 0x00002000;
    const PROCESS_ALL_ACCESS: u32 = 0x001F0FFF;

    #[repr(C)]
    struct IoCounters {
        read_operation_count: u64,
        write_operation_count: u64,
        other_operation_count: u64,
        read_transfer_count: u64,
        write_transfer_count: u64,
        other_transfer_count: u64,
    }

    #[repr(C)]
    struct JobObjectBasicLimitInformation {
        per_process_user_time_limit: i64,
        per_job_user_time_limit: i64,
        limit_flags: u32,
        minimum_working_set_size: usize,
        maximum_working_set_size: usize,
        active_process_limit: u32,
        affinity: usize,
        priority_class: u32,
        scheduling_class: u32,
    }

    #[repr(C)]
    struct JobObjectExtendedLimitInformation {
        basic_limit_information: JobObjectBasicLimitInformation,
        io_info: IoCounters,
        process_memory_limit: usize,
        job_memory_limit: usize,
        peak_process_memory_used: usize,
        peak_job_memory_used: usize,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateJobObjectW(lp_job_attributes: *mut c_void, lp_name: *const u16) -> Handle;
        fn SetInformationJobObject(
            h_job: Handle,
            job_object_information_class: u32,
            lp_job_object_information: *const c_void,
            cb_job_object_information_length: u32,
        ) -> i32;
        fn OpenProcess(dw_desired_access: u32, b_inherit_handle: i32, dw_process_id: u32) -> Handle;
        fn AssignProcessToJobObject(h_job: Handle, h_process: Handle) -> i32;
        fn CloseHandle(h_object: Handle) -> i32;
    }

    pub struct JobHandle(Handle);
    unsafe impl Send for JobHandle {}
    unsafe impl Sync for JobHandle {}

    impl Drop for JobHandle {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    CloseHandle(self.0);
                }
                self.0 = null_mut();
            }
        }
    }

    pub fn bind_pid_to_kill_on_close(pid: u32) -> Option<JobHandle> {
        unsafe {
            let job = CreateJobObjectW(null_mut(), null_mut());
            if job.is_null() {
                return None;
            }

            let mut info: JobObjectExtendedLimitInformation = std::mem::zeroed();
            info.basic_limit_information.limit_flags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

            let ok = SetInformationJobObject(
                job,
                JOB_OBJECT_EXTENDED_LIMIT_INFORMATION,
                &info as *const _ as *const c_void,
                size_of::<JobObjectExtendedLimitInformation>() as u32,
            );
            if ok == 0 {
                CloseHandle(job);
                return None;
            }

            let proc_handle = OpenProcess(PROCESS_ALL_ACCESS, 0, pid);
            if !proc_handle.is_null() {
                let _ = AssignProcessToJobObject(job, proc_handle);
                CloseHandle(proc_handle);
            }

            Some(JobHandle(job))
        }
    }
}

#[derive(Clone, Serialize)]
struct RuntimeConfig {
    api_base: String,
    ws_base: String,
    http_port: u16,
}

#[tauri::command]
fn get_runtime_config(state: tauri::State<'_, RuntimeConfig>) -> RuntimeConfig {
    state.inner().clone()
}

pub fn kill_all_backend_processes() {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        for exe_name in [
            "wvm-backend.exe",
            "wvm-backend-x86_64-pc-windows-msvc.exe",
        ] {
            let _ = std::process::Command::new("taskkill")
                .args(["/F", "/T", "/IM", exe_name])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        }
    }
}

fn is_port_free(port: u16) -> bool {
    TcpListener::bind(("127.0.0.1", port)).is_ok()
        && TcpListener::bind(("0.0.0.0", port)).is_ok()
}

fn pick_available_port(preferred: u16) -> u16 {
    if is_port_free(preferred) {
        return preferred;
    }
    for _ in 0..8 {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", 0)) {
            if let Ok(addr) = listener.local_addr() {
                let p = addr.port();
                drop(listener);
                if is_port_free(p) {
                    return p;
                }
            }
        }
    }
    preferred
}

fn read_env_file(dir: &PathBuf) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let env_path = dir.join(".env");
    if let Ok(content) = std::fs::read_to_string(env_path) {
        for line in content.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('#') {
                continue;
            }
            if let Some((k, v)) = trimmed.split_once('=') {
                map.insert(k.trim().to_string(), v.trim().to_string());
            }
        }
    }
    map
}

struct BackendProcess {
    shutting_down: Arc<AtomicBool>,
    child: Mutex<Option<CommandChild>>,
    #[cfg(target_os = "windows")]
    job: Mutex<Option<win_job::JobHandle>>,
}

impl BackendProcess {
    fn terminate(&self) {
        self.shutting_down.store(true, Ordering::SeqCst);
        if let Ok(mut child_opt) = self.child.lock() {
            if let Some(child) = child_opt.take() {
                let pid = child.pid();
                #[cfg(target_os = "windows")]
                {
                    use std::os::windows::process::CommandExt;
                    const CREATE_NO_WINDOW: u32 = 0x08000000;
                    let _ = std::process::Command::new("taskkill")
                        .args(["/F", "/T", "/PID", &pid.to_string()])
                        .creation_flags(CREATE_NO_WINDOW)
                        .output();
                }
                let _ = child.kill();
            }
        }
        #[cfg(target_os = "windows")]
        if let Ok(mut job_opt) = self.job.lock() {
            let _ = job_opt.take();
        }
        kill_all_backend_processes();
    }
}

impl Drop for BackendProcess {
    fn drop(&mut self) {
        self.terminate();
    }
}

fn spawn_and_supervise_sidecar(
    app_handle: tauri::AppHandle,
    http_port: u16,
    exe_dir: Option<PathBuf>,
    env_overrides: HashMap<String, String>,
    shutting_down: Arc<AtomicBool>,
) {
    tauri::async_runtime::spawn(async move {
        let mut backoff_ms: u64 = 500;

        loop {
            if shutting_down.load(Ordering::SeqCst) {
                break;
            }

            let mut cmd = match app_handle.shell().sidecar("wvm-backend") {
                Ok(c) => c,
                Err(_) => break,
            };

            if let Some(ref dir) = exe_dir {
                cmd = cmd.current_dir(dir);
            }

            for (k, v) in &env_overrides {
                cmd = cmd.env(k, v);
            }
            cmd = cmd
                .env("HOST", "127.0.0.1")
                .env("PORT", http_port.to_string())
                .env("DEBUG", "false");

            let mut log_file = exe_dir
                .as_ref()
                .map(|d| d.join("wvm-backend.log"))
                .and_then(|p| std::fs::OpenOptions::new().create(true).write(true).truncate(true).open(p).ok())
                .or_else(|| {
                    let p = std::env::temp_dir().join("wvm-backend.log");
                    std::fs::OpenOptions::new().create(true).write(true).truncate(true).open(p).ok()
                });

            match cmd.spawn() {
                Ok((mut rx, child)) => {
                    backoff_ms = 500;
                    let pid = child.pid();

                    #[cfg(target_os = "windows")]
                    let job_handle = win_job::bind_pid_to_kill_on_close(pid);

                    if let Some(state) = app_handle.try_state::<BackendProcess>() {
                        if let Ok(mut c) = state.child.lock() {
                            *c = Some(child);
                        }
                        #[cfg(target_os = "windows")]
                        if let Ok(mut j) = state.job.lock() {
                            *j = job_handle;
                        }
                    }

                    while let Some(event) = rx.recv().await {
                        match event {
                            CommandEvent::Stdout(line) | CommandEvent::Stderr(line) => {
                                if let Some(ref mut f) = log_file {
                                    use std::io::Write;
                                    let _ = f.write_all(&line);
                                    let _ = f.write_all(b"\n");
                                    let _ = f.flush();
                                }
                            }
                            CommandEvent::Terminated(_) | CommandEvent::Error(_) => break,
                            _ => {}
                        }
                    }
                }
                Err(e) => {
                    if let Some(ref mut f) = log_file {
                        use std::io::Write;
                        let _ = writeln!(f, "Failed to spawn wvm-backend: {:?}", e);
                    }
                }
            }

            if shutting_down.load(Ordering::SeqCst) {
                break;
            }

            let wait_ms = backoff_ms;
            let _ = tauri::async_runtime::spawn_blocking(move || {
                std::thread::sleep(std::time::Duration::from_millis(wait_ms));
            })
            .await;
            backoff_ms = (backoff_ms * 2).min(4000);
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    kill_all_backend_processes();

    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()));

    let env_map = exe_dir
        .as_ref()
        .map(read_env_file)
        .unwrap_or_default();

    let pref_http = env_map
        .get("PORT")
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(8000);

    let http_port = pick_available_port(pref_http);

    let runtime_cfg = RuntimeConfig {
        api_base: format!("http://127.0.0.1:{}", http_port),
        ws_base: format!("ws://127.0.0.1:{}", http_port),
        http_port,
    };

    let shutting_down = Arc::new(AtomicBool::new(false));
    let shutting_down_setup = Arc::clone(&shutting_down);

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(runtime_cfg)
        .manage(BackendProcess {
            shutting_down: Arc::clone(&shutting_down),
            child: Mutex::new(None),
            #[cfg(target_os = "windows")]
            job: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![get_runtime_config])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed = event {
                if let Some(backend) = window.app_handle().try_state::<BackendProcess>() {
                    backend.terminate();
                } else {
                    kill_all_backend_processes();
                }
            }
        })
        .setup(move |app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            spawn_and_supervise_sidecar(
                app.handle().clone(),
                http_port,
                exe_dir,
                env_map,
                shutting_down_setup,
            );

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| match event {
        tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit => {
            if let Some(backend) = app_handle.try_state::<BackendProcess>() {
                backend.terminate();
            } else {
                kill_all_backend_processes();
            }
        }
        _ => {}
    });
}
