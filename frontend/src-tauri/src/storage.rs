use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DesktopSettings {
    pub media_storage_dir: String,
    pub cache_dir: String,
    pub temp_dir: String,
    pub api_base_url: String,
    pub auto_save_interval_sec: u32,
    pub theme: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalProjectMetadata {
    pub id: String,
    pub title: String,
    pub aspect_ratio: String,
    pub resolution: String,
    pub fps: u32,
    pub created_at: u64,
    pub updated_at: u64,
    pub cloud_project_id: Option<String>,
    pub media_paths: Vec<String>,
    pub missing_media_paths: Vec<String>,
    pub recovery_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalProjectDocument {
    pub metadata: LocalProjectMetadata,
    pub timeline_state: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DesktopSystemInfo {
    pub app_name: String,
    pub app_version: String,
    pub os: String,
    pub arch: String,
    pub cpu_cores: usize,
    pub projects_dir: String,
    pub cache_dir: String,
    pub temp_dir: String,
}

fn now_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn validate_safe_id(id: &str) -> Result<String, String> {
    let trimmed = id.trim();
    if trimmed.is_empty()
        || trimmed.len() > 80
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains('\0')
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(format!("Invalid project identifier: {id}"));
    }
    Ok(trimmed.to_string())
}

pub fn validate_user_file_path(raw_path: &str) -> Result<PathBuf, String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return Err("Empty or invalid file path.".to_string());
    }
    let path = PathBuf::from(trimmed);
    if !path.is_absolute() {
        return Err("Media path must be an absolute path.".to_string());
    }
    Ok(path)
}

pub fn resolve_app_dirs(app: &AppHandle) -> Result<(PathBuf, PathBuf, PathBuf), String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app_data_dir: {e}"))?;
    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("Failed to resolve app_cache_dir: {e}"))?;
    let projects_dir = data_dir.join("projects");
    let temp_dir = cache_dir.join("temp");
    let media_cache_dir = cache_dir.join("media_cache");

    fs::create_dir_all(&projects_dir)
        .map_err(|e| format!("Failed to create projects_dir: {e}"))?;
    fs::create_dir_all(&temp_dir).map_err(|e| format!("Failed to create temp_dir: {e}"))?;
    fs::create_dir_all(&media_cache_dir)
        .map_err(|e| format!("Failed to create media_cache_dir: {e}"))?;

    Ok((projects_dir, media_cache_dir, temp_dir))
}

pub fn create_project_in_dir(
    projects_dir: &Path,
    title: String,
    aspect_ratio: String,
    resolution: String,
    fps: u32,
    media_paths: Vec<String>,
    cloud_project_id: Option<String>,
) -> Result<LocalProjectDocument, String> {
    fs::create_dir_all(projects_dir)
        .map_err(|e| format!("Failed to ensure projects directory: {e}"))?;

    let clean_title = title.trim();
    if clean_title.is_empty() {
        return Err("Project title cannot be empty.".to_string());
    }

    let id = Uuid::new_v4().to_string();
    let ts = now_epoch_secs();
    let missing_media_paths: Vec<String> = media_paths
        .iter()
        .filter(|p| !Path::new(p).exists())
        .cloned()
        .collect();

    let doc = LocalProjectDocument {
        metadata: LocalProjectMetadata {
            id: id.clone(),
            title: clean_title.to_string(),
            aspect_ratio,
            resolution,
            fps,
            created_at: ts,
            updated_at: ts,
            cloud_project_id,
            media_paths,
            missing_media_paths,
            recovery_note: None,
        },
        timeline_state: serde_json::json!({
            "version": 1,
            "clips": [],
            "tracks": []
        }),
    };

    save_project_in_dir(projects_dir, &doc)?;
    Ok(doc)
}

pub fn save_project_in_dir(
    projects_dir: &Path,
    doc: &LocalProjectDocument,
) -> Result<LocalProjectDocument, String> {
    let safe_id = validate_safe_id(&doc.metadata.id)?;
    fs::create_dir_all(projects_dir)
        .map_err(|e| format!("Failed to ensure projects directory: {e}"))?;

    let target_path = projects_dir.join(format!("{safe_id}.gencut.json"));
    let tmp_path = projects_dir.join(format!("{safe_id}.gencut.json.tmp"));
    let bak_path = projects_dir.join(format!("{safe_id}.gencut.json.bak"));

    let mut updated = doc.clone();
    updated.metadata.updated_at = now_epoch_secs();
    updated.metadata.missing_media_paths = updated
        .metadata
        .media_paths
        .iter()
        .filter(|p| !Path::new(p).exists())
        .cloned()
        .collect();

    let serialized = serde_json::to_string_pretty(&updated)
        .map_err(|e| format!("Failed to serialize project: {e}"))?;

    fs::write(&tmp_path, serialized).map_err(|e| format!("Failed to write temp project: {e}"))?;

    if target_path.exists() {
        let _ = fs::copy(&target_path, &bak_path);
    }

    fs::rename(&tmp_path, &target_path)
        .map_err(|e| format!("Failed to commit atomic project save: {e}"))?;

    Ok(updated)
}

pub fn open_project_in_dir(
    projects_dir: &Path,
    project_id: &str,
) -> Result<LocalProjectDocument, String> {
    let safe_id = validate_safe_id(project_id)?;
    let target_path = projects_dir.join(format!("{safe_id}.gencut.json"));
    let bak_path = projects_dir.join(format!("{safe_id}.gencut.json.bak"));

    if !target_path.exists() && !bak_path.exists() {
        return Err(format!("Local project '{safe_id}' not found."));
    }

    let parse_file = |p: &Path| -> Result<LocalProjectDocument, String> {
        let raw = fs::read_to_string(p).map_err(|e| format!("Read error: {e}"))?;
        serde_json::from_str::<LocalProjectDocument>(&raw)
            .map_err(|e| format!("Corrupted project JSON: {e}"))
    };

    let mut doc = match parse_file(&target_path) {
        Ok(d) => d,
        Err(primary_err) => {
            if bak_path.exists() {
                let mut recovered = parse_file(&bak_path).map_err(|bak_err| {
                    format!("Project corrupted ({primary_err}) and backup failed ({bak_err})")
                })?;
                recovered.metadata.recovery_note =
                    Some("Recovered from backup (.bak) after primary file corruption.".to_string());
                recovered
            } else {
                return Err(primary_err);
            }
        }
    };

    doc.metadata.missing_media_paths = doc
        .metadata
        .media_paths
        .iter()
        .filter(|p| !Path::new(p).exists())
        .cloned()
        .collect();

    Ok(doc)
}

pub fn list_projects_in_dir(projects_dir: &Path) -> Result<Vec<LocalProjectMetadata>, String> {
    if !projects_dir.exists() {
        return Ok(Vec::new());
    }
    let entries = fs::read_dir(projects_dir)
        .map_err(|e| format!("Failed to read projects directory: {e}"))?;

    let mut items = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if !name.ends_with(".gencut.json") {
            continue;
        }
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(mut doc) = serde_json::from_str::<LocalProjectDocument>(&raw) {
                doc.metadata.missing_media_paths = doc
                    .metadata
                    .media_paths
                    .iter()
                    .filter(|p| !Path::new(p).exists())
                    .cloned()
                    .collect();
                items.push(doc.metadata);
            }
        }
    }
    items.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(items)
}

#[tauri::command]
pub fn create_local_project(
    app: AppHandle,
    title: String,
    aspect_ratio: String,
    resolution: String,
    fps: u32,
    media_paths: Vec<String>,
    cloud_project_id: Option<String>,
) -> Result<LocalProjectDocument, String> {
    let (projects_dir, _, _) = resolve_app_dirs(&app)?;
    create_project_in_dir(
        &projects_dir,
        title,
        aspect_ratio,
        resolution,
        fps,
        media_paths,
        cloud_project_id,
    )
}

#[tauri::command]
pub fn open_local_project(
    app: AppHandle,
    project_id: String,
) -> Result<LocalProjectDocument, String> {
    let (projects_dir, _, _) = resolve_app_dirs(&app)?;
    open_project_in_dir(&projects_dir, &project_id)
}

#[tauri::command]
pub fn save_local_project(
    app: AppHandle,
    project: LocalProjectDocument,
) -> Result<LocalProjectDocument, String> {
    let (projects_dir, _, _) = resolve_app_dirs(&app)?;
    save_project_in_dir(&projects_dir, &project)
}

#[tauri::command]
pub fn list_local_projects(app: AppHandle) -> Result<Vec<LocalProjectMetadata>, String> {
    let (projects_dir, _, _) = resolve_app_dirs(&app)?;
    list_projects_in_dir(&projects_dir)
}

#[tauri::command]
pub fn get_desktop_settings(app: AppHandle) -> Result<DesktopSettings, String> {
    let (projects_dir, cache_dir, temp_dir) = resolve_app_dirs(&app)?;
    let data_dir = projects_dir
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| projects_dir.clone());
    let settings_path = data_dir.join("settings.json");

    if settings_path.exists() {
        if let Ok(raw) = fs::read_to_string(&settings_path) {
            if let Ok(parsed) = serde_json::from_str::<DesktopSettings>(&raw) {
                return Ok(parsed);
            }
        }
    }

    Ok(DesktopSettings {
        media_storage_dir: projects_dir.to_string_lossy().to_string(),
        cache_dir: cache_dir.to_string_lossy().to_string(),
        temp_dir: temp_dir.to_string_lossy().to_string(),
        api_base_url: "http://localhost:8000/api/v1".to_string(),
        auto_save_interval_sec: 15,
        theme: "dark".to_string(),
    })
}

#[tauri::command]
pub fn save_desktop_settings(
    app: AppHandle,
    settings: DesktopSettings,
) -> Result<DesktopSettings, String> {
    let (projects_dir, _, _) = resolve_app_dirs(&app)?;
    let data_dir = projects_dir
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| projects_dir.clone());
    let settings_path = data_dir.join("settings.json");
    let raw = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("Failed to serialize settings: {e}"))?;
    fs::write(&settings_path, raw).map_err(|e| format!("Failed to write settings.json: {e}"))?;
    Ok(settings)
}

#[tauri::command]
pub fn get_desktop_system_info(app: AppHandle) -> Result<DesktopSystemInfo, String> {
    let (projects_dir, cache_dir, temp_dir) = resolve_app_dirs(&app)?;
    let cores = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(1);

    Ok(DesktopSystemInfo {
        app_name: "GEN CUT AI".to_string(),
        app_version: app.package_info().version.to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        cpu_cores: cores,
        projects_dir: projects_dir.to_string_lossy().to_string(),
        cache_dir: cache_dir.to_string_lossy().to_string(),
        temp_dir: temp_dir.to_string_lossy().to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_safe_id_blocks_traversal() {
        assert!(validate_safe_id("../etc/passwd").is_err());
        assert!(validate_safe_id("abc\\def").is_err());
        assert!(validate_safe_id("").is_err());
        assert!(validate_safe_id("proj_123-abc").is_ok());
    }

    #[test]
    fn test_local_project_create_save_reopen_and_bak_recovery() {
        let tmp = std::env::temp_dir().join(format!("gencut_rust_test_{}", Uuid::new_v4()));
        let created = create_project_in_dir(
            &tmp,
            "Desktop Test Project".to_string(),
            "16:9".to_string(),
            "1080p".to_string(),
            30,
            vec![r"C:\nonexistent\missing_clip.mp4".to_string()],
            None,
        )
        .expect("create project");

        assert_eq!(created.metadata.missing_media_paths.len(), 1);

        let mut edited = created.clone();
        edited.metadata.title = "Updated Desktop Project".to_string();
        let saved = save_project_in_dir(&tmp, &edited).expect("save project");
        assert_eq!(saved.metadata.title, "Updated Desktop Project");

        // Corrupt primary file and verify .bak recovery works
        let primary = tmp.join(format!("{}.gencut.json", saved.metadata.id));
        fs::write(&primary, "{corrupted json").expect("corrupt primary");
        let recovered = open_project_in_dir(&tmp, &saved.metadata.id).expect("recover from bak");
        assert!(recovered.metadata.recovery_note.is_some());

        let list = list_projects_in_dir(&tmp).expect("list projects");
        assert_eq!(list.len(), 1);

        let _ = fs::remove_dir_all(&tmp);
    }
}
