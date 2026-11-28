from dataclasses import dataclass

from app.core.config import settings


@dataclass
class MediaMetadata:
    """Normalized media stream properties extracted via ffprobe."""

    duration_seconds: float
    width: int
    height: int
    fps: float
    codec: str


class FFmpegService:
    """Abstraction over FFmpeg / FFprobe binaries for video processing pipelines."""

    def __init__(self) -> None:
        self.ffmpeg_bin = settings.FFMPEG_BINARY
        self.ffprobe_bin = settings.FFPROBE_BINARY

    def build_probe_command(self, input_path: str) -> list[str]:
        return [
            self.ffprobe_bin,
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            input_path,
        ]

    def build_export_command(self, input_path: str, output_path: str) -> list[str]:
        return [
            self.ffmpeg_bin,
            "-y",
            "-i",
            input_path,
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-c:a",
            "aac",
            output_path,
        ]
