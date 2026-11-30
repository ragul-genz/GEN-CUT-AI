use crate::storage::validate_user_file_path;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::process::{Command, Stdio};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FfmpegStatus {
    pub available: bool,
    pub ffmpeg_path: Option<String>,
    pub ffprobe_path: Option<String>,
    pub ffmpeg_version: Option<String>,
    pub ffprobe_version: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MediaProbeResult {
    pub file_path: String,
    pub format_name: String,
    pub duration_seconds: f64,
    pub size_bytes: u64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub has_audio: bool,
}

fn discover_binary(name: &str) -> Option<PathBuf> {
    let exe_name = if cfg!(target_os = "windows") {
        format!("{name}.exe")
    } else {
        name.to_string()
    };

    // 1. Check executable's adjacent binaries/ directory
    if let Ok(curr_exe) = std::env::current_exe() {
        if let Some(dir) = curr_exe.parent() {
            let sidecar = dir.join("binaries").join(&exe_name);
            if sidecar.is_file() {
                return Some(sidecar);
            }
            let direct = dir.join(&exe_name);
            if direct.is_file() {
                return Some(direct);
            }
        }
    }

    // 2. Check Windows WinGet Links and Chocolatey bin directories
    if cfg!(target_os = "windows") {
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            let winget_bin = PathBuf::from(local_app_data)
                .join("Microsoft")
                .join("WinGet")
                .join("Links")
                .join(&exe_name);
            if winget_bin.is_file() {
                return Some(winget_bin);
            }
        }
        let choco_bin = PathBuf::from(r"C:\ProgramData\chocolatey\bin").join(&exe_name);
        if choco_bin.is_file() {
            return Some(choco_bin);
        }
    }

    // 3. Fallback to PATH lookup
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join(&exe_name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    None
}

fn run_safe_command(bin: &PathBuf, args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new(bin);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to spawn {}: {e}", bin.display()))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "{} exited with {}: {}",
            bin.display(),
            output.status,
            stderr.chars().take(300).collect::<String>()
        ));
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

#[tauri::command]
pub fn verify_ffmpeg() -> FfmpegStatus {
    let ffmpeg_bin = discover_binary("ffmpeg");
    let ffprobe_bin = discover_binary("ffprobe");

    let mut ffmpeg_version = None;
    let mut ffprobe_version = None;
    let mut errors = Vec::new();

    if let Some(ref bin) = ffmpeg_bin {
        match run_safe_command(bin, &["-version"]) {
            Ok(out) => {
                ffmpeg_version = out.lines().next().map(|l| l.trim().to_string());
            }
            Err(e) => errors.push(e),
        }
    } else {
        errors.push("ffmpeg binary not found in sidecars, WinGet Links, or PATH.".to_string());
    }

    if let Some(ref bin) = ffprobe_bin {
        match run_safe_command(bin, &["-version"]) {
            Ok(out) => {
                ffprobe_version = out.lines().next().map(|l| l.trim().to_string());
            }
            Err(e) => errors.push(e),
        }
    } else {
        errors.push("ffprobe binary not found in sidecars, WinGet Links, or PATH.".to_string());
    }

    FfmpegStatus {
        available: ffmpeg_version.is_some() && ffprobe_version.is_some(),
        ffmpeg_path: ffmpeg_bin.map(|p| p.to_string_lossy().to_string()),
        ffprobe_path: ffprobe_bin.map(|p| p.to_string_lossy().to_string()),
        ffmpeg_version,
        ffprobe_version,
        error: if errors.is_empty() {
            None
        } else {
            Some(errors.join(" | "))
        },
    }
}

#[tauri::command]
pub fn probe_local_media(file_path: String) -> Result<MediaProbeResult, String> {
    let validated_path = validate_user_file_path(&file_path)?;
    if !validated_path.is_file() {
        return Err(format!("Media file not found: {}", validated_path.display()));
    }

    let ffprobe_bin = discover_binary("ffprobe")
        .ok_or_else(|| "ffprobe binary is not installed or discoverable.".to_string())?;

    let path_str = validated_path.to_string_lossy().to_string();
    let stdout = run_safe_command(
        &ffprobe_bin,
        &[
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            &path_str,
        ],
    )?;

    let parsed: serde_json::Value = serde_json::from_str(&stdout)
        .map_err(|e| format!("Failed to parse ffprobe JSON output: {e}"))?;

    let format = parsed.get("format").cloned().unwrap_or(serde_json::Value::Null);
    let duration_seconds = format
        .get("duration")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);
    let size_bytes = format
        .get("size")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    let format_name = format
        .get("format_name")
        .and_then(|v| v.as_str())
        .unwrap_or("unknown")
        .to_string();

    let mut width = 0u32;
    let mut height = 0u32;
    let mut fps = 0.0f64;
    let mut video_codec: Option<String> = None;
    let mut audio_codec: Option<String> = None;
    let mut has_audio = false;

    if let Some(streams) = parsed.get("streams").and_then(|s| s.as_array()) {
        for stream in streams {
            let codec_type = stream
                .get("codec_type")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let codec_name = stream
                .get("codec_name")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());

            if codec_type == "video" && video_codec.is_none() {
                video_codec = codec_name;
                width = stream.get("width").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                height = stream.get("height").and_then(|v| v.as_u64()).unwrap_or(0) as u32;

                if let Some(rate_str) = stream.get("r_frame_rate").and_then(|v| v.as_str()) {
                    let parts: Vec<&str> = rate_str.split('/').collect();
                    if parts.len() == 2 {
                        let num = parts[0].parse::<f64>().unwrap_or(0.0);
                        let den = parts[1].parse::<f64>().unwrap_or(1.0);
                        if den > 0.0 {
                            fps = (num / den * 100.0).round() / 100.0;
                        }
                    }
                }
            } else if codec_type == "audio" && audio_codec.is_none() {
                has_audio = true;
                audio_codec = codec_name;
            }
        }
    }

    Ok(MediaProbeResult {
        file_path: path_str,
        format_name,
        duration_seconds,
        size_bytes,
        width,
        height,
        fps,
        video_codec,
        audio_codec,
        has_audio,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_verify_ffmpeg_discovers_binaries() {
        let status = verify_ffmpeg();
        assert!(status.available, "Expected ffmpeg & ffprobe: {:?}", status.error);
        assert!(status.ffmpeg_version.is_some());
        assert!(status.ffprobe_version.is_some());
    }
}
