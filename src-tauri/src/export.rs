use crate::fsutil::{safe_join, write_atomic};
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportFile {
    /// Relative, forward-slash path inside the export folder.
    pub path: String,
    /// UTF-8 text content (HTML, CSS, JS).
    pub text: Option<String>,
    /// Base64 binary content (images, media). Data-URL prefixes are tolerated.
    pub base64: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub dir: String,
    pub files: usize,
    pub bytes: u64,
    pub entry: String,
}

fn decode(b64: &str) -> Result<Vec<u8>, String> {
    let raw = match b64.find(";base64,") {
        Some(i) => &b64[i + 8..],
        None => b64,
    };
    base64::engine::general_purpose::STANDARD
        .decode(raw.trim())
        .map_err(|e| format!("Invalid asset data: {e}"))
}

/// Writes a generated website into `dir`. Every path is validated to stay inside
/// the folder; binary assets are decoded here rather than in the webview.
#[tauri::command]
pub fn export_site(dir: String, files: Vec<ExportFile>) -> Result<ExportResult, String> {
    let root = PathBuf::from(&dir);
    fs::create_dir_all(&root).map_err(|e| format!("Cannot create {dir}: {e}"))?;
    let mut bytes = 0u64;
    let mut count = 0usize;
    for file in &files {
        let target = safe_join(&root, &file.path)?;
        let data = match (&file.text, &file.base64) {
            (Some(t), _) => t.as_bytes().to_vec(),
            (None, Some(b)) => decode(b)?,
            (None, None) => return Err(format!("Export file {} has no content", file.path)),
        };
        bytes += data.len() as u64;
        write_atomic(&target, &data)?;
        count += 1;
    }
    let entry = root.join("index.html");
    Ok(ExportResult { dir, files: count, bytes, entry: entry.to_string_lossy().to_string() })
}

/// Writes a self-contained preview page to the temp folder and returns its path
/// so the frontend can open it in the system browser.
#[tauri::command]
pub fn write_preview(app: AppHandle, html: String) -> Result<String, String> {
    let dir = app
        .path()
        .temp_dir()
        .map_err(|e| e.to_string())?
        .join("modulo-preview");
    let file = dir.join("index.html");
    write_atomic(&file, html.as_bytes())?;
    Ok(file.to_string_lossy().to_string())
}
