use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::{Manager, RunEvent};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

struct BackendState(Mutex<Option<Child>>);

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
    cmd.current_dir(&backend_dir).args([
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let child = spawn_backend();
            app.manage(BackendState(Mutex::new(child)));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Rudy desktop application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<BackendState>() {
                if let Ok(mut guard) = state.0.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                    }
                }
            }
        }
    });
}
