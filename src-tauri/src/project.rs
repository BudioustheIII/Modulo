use crate::fsutil::write_atomic;
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

/// Newest project format version this build understands.
pub const FORMAT_VERSION: u64 = 1;

fn validate_document(contents: &str) -> Result<Value, String> {
    let doc: Value = serde_json::from_str(contents).map_err(|e| format!("Not a valid Modulo project (JSON error: {e})"))?;
    let format = doc.get("format").and_then(Value::as_str).unwrap_or("");
    if format != "modulo" {
        return Err("Not a Modulo project: missing \"format\": \"modulo\" header".into());
    }
    let version = doc
        .get("version")
        .and_then(Value::as_u64)
        .ok_or("Project file has no version number")?;
    if version > FORMAT_VERSION {
        return Err(format!(
            "This project was saved by a newer Modulo (format v{version}); this build reads up to v{FORMAT_VERSION}."
        ));
    }
    if doc.get("project").map(Value::is_object) != Some(true) {
        return Err("Project file has no project body".into());
    }
    Ok(doc)
}

#[tauri::command]
pub fn project_read(path: String) -> Result<String, String> {
    let contents = fs::read_to_string(&path).map_err(|e| format!("Cannot open {path}: {e}"))?;
    validate_document(&contents)?;
    Ok(contents)
}

#[tauri::command]
pub fn project_write(path: String, contents: String) -> Result<u64, String> {
    validate_document(&contents)?;
    let p = Path::new(&path);
    write_atomic(p, contents.as_bytes())?;
    Ok(contents.len() as u64)
}

fn recovery_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("recovery.modulo"))
}

/// Crash-recovery snapshot of the open document, independent of where (or
/// whether) the user saved it.
#[tauri::command]
pub fn recovery_write(app: AppHandle, contents: String) -> Result<(), String> {
    validate_document(&contents)?;
    write_atomic(&recovery_path(&app)?, contents.as_bytes())
}

#[tauri::command]
pub fn recovery_read(app: AppHandle) -> Result<Option<String>, String> {
    let p = recovery_path(&app)?;
    if !p.exists() {
        return Ok(None);
    }
    let contents = fs::read_to_string(&p).map_err(|e| e.to_string())?;
    match validate_document(&contents) {
        Ok(_) => Ok(Some(contents)),
        Err(_) => {
            let _ = fs::remove_file(&p);
            Ok(None)
        }
    }
}

#[tauri::command]
pub fn recovery_clear(app: AppHandle) -> Result<(), String> {
    let p = recovery_path(&app)?;
    if p.exists() {
        fs::remove_file(&p).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// A `.modulo` file passed on the command line (e.g. via file association).
#[tauri::command]
pub fn startup_file() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|a| a.to_ascii_lowercase().ends_with(".modulo") && Path::new(a).exists())
}
