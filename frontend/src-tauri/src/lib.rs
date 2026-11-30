use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Manager, RunEvent};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

struct BackendState {
    child: Mutex<Option<Child>>,
    cleaned_up: AtomicBool,
}

fn is_backend_running() -> bool {
    TcpStream::connect("127.0.0.1:8742").is_ok()
}

fn locate_backend_dir() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("backend"));
        if let Some(p) = cwd.parent() {
            candidates.push(p.join("backend"));
            if let Some(pp) = p.parent() {
                candidates.push(pp.join("backend"));
            }
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors().take(6) {
            candidates.push(ancestor.join("backend"));
        }
    }
    candidates
        .into_iter()
        .find(|p| p.join("rudy_backend").exists())
}

fn spawn_backend() -> Option<Child> {
    if is_backend_running() {
        return None;
    }
    let backend_dir = locate_backend_dir()?;
    let venv_python = backend_dir.join(".venv").join("Scripts").join("python.exe");
    let program = if venv_python.exists() {
        venv_python
    } else {
        PathBuf::from("python")
    };

    let mut cmd = Command::new(program);
    cmd.current_dir(&backend_dir)
        .env("RUDY_PARENT_WATCHDOG", "1")
        .stdin(Stdio::piped())
        .args([
            "-m",
            "uvicorn",
            "rudy_backend.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8742",
        ]);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    cmd.spawn().ok()
}

/// Ask the local FastAPI sidecar to evict all loaded Ollama models from GPU VRAM & RAM immediately.
fn unload_local_models_sync() {
    let addr: SocketAddr = "127.0.0.1:8742".parse().unwrap();
    if let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(600)) {
        let _ = stream.set_write_timeout(Some(Duration::from_millis(800)));
        let _ = stream.set_read_timeout(Some(Duration::from_millis(4000)));
        let req = "POST /api/settings/unload-local HTTP/1.1\r\nHost: 127.0.0.1:8742\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
        if stream.write_all(req.as_bytes()).is_ok() {
            let mut buf = [0u8; 512];
            let _ = stream.read(&mut buf);
        }
    }
}

/// Terminate the sidecar and any descendant processes cleanly so nothing lingers in RAM.
fn terminate_child_tree(mut child: Child) {
    // Drop piped stdin first to signal clean exit to watchdog
    drop(child.stdin.take());
    #[cfg(target_os = "windows")]
    {
        let pid = child.id().to_string();
        let mut tk = Command::new("taskkill");
        tk.args(["/F", "/T", "/PID", &pid]);
        tk.creation_flags(CREATE_NO_WINDOW);
        let _ = tk.status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn cleanup_once(app_handle: &tauri::AppHandle) {
    if let Some(state) = app_handle.try_state::<BackendState>() {
        if state
            .cleaned_up
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
        {
            // 1. Immediately evict local Ollama models from GPU VRAM & RAM
            unload_local_models_sync();
            // 2. Kill the entire Python sidecar process tree cleanly
            if let Ok(mut guard) = state.child.lock() {
                if let Some(child) = guard.take() {
                    terminate_child_tree(child);
                }
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let child = spawn_backend();
            app.manage(BackendState {
                child: Mutex::new(child),
                cleaned_up: AtomicBool::new(false),
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Rudy desktop application");

    app.run(|app_handle, event| match event {
        RunEvent::ExitRequested { .. } | RunEvent::Exit => {
            cleanup_once(app_handle);
        }
        _ => {}
    });
}
