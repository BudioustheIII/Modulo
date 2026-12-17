use crate::fsutil::write_atomic;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const MAX_RECENT: usize = 12;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RecentProject {
    pub path: String,
    pub name: String,
    pub opened_at: u64,
}

fn store_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("recent.json"))
}

fn load(app: &AppHandle) -> Vec<RecentProject> {
    store_path(app)
        .ok()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str::<Vec<RecentProject>>(&s).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, list: &[RecentProject]) -> Result<(), String> {
    let json = serde_json::to_string_pretty(list).map_err(|e| e.to_string())?;
    write_atomic(&store_path(app)?, json.as_bytes())
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[tauri::command]
pub fn recent_list(app: AppHandle) -> Vec<RecentProject> {
    let list: Vec<RecentProject> = load(&app).into_iter().filter(|r| Path::new(&r.path).exists()).collect();
    let _ = save(&app, &list);
    list
}

#[tauri::command]
pub fn recent_push(app: AppHandle, path: String, name: String) -> Result<Vec<RecentProject>, String> {
    let mut list = load(&app);
    list.retain(|r| !r.path.eq_ignore_ascii_case(&path));
    list.insert(0, RecentProject { path, name, opened_at: now_ms() });
    list.truncate(MAX_RECENT);
    save(&app, &list)?;
    Ok(list)
}

#[tauri::command]
pub fn recent_remove(app: AppHandle, path: String) -> Result<Vec<RecentProject>, String> {
    let mut list = load(&app);
    list.retain(|r| !r.path.eq_ignore_ascii_case(&path));
    save(&app, &list)?;
    Ok(list)
}
