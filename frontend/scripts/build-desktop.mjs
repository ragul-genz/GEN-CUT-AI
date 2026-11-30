import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "gencut-desktop-build-"));

const filesToStash = [
  path.join(root, "src", "proxy.ts"),
  path.join(root, "src", "app", "admin", "layout.tsx"),
  path.join(root, "src", "app", "admin", "error.tsx"),
  path.join(root, "src", "app", "admin", "loading.tsx"),
  path.join(root, "src", "app", "admin", "page.tsx"),
  path.join(root, "src", "app", "admin", "analytics", "page.tsx"),
  path.join(root, "src", "app", "admin", "jobs", "page.tsx"),
  path.join(root, "src", "app", "admin", "users", "page.tsx"),
];

const stashed = [];
for (const filePath of filesToStash) {
  if (fs.existsSync(filePath)) {
    const rel = path.relative(root, filePath);
    const bakPath = path.join(backupDir, rel);
    fs.mkdirSync(path.dirname(bakPath), { recursive: true });
    fs.writeFileSync(bakPath, fs.readFileSync(filePath));
    fs.unlinkSync(filePath);
    stashed.push({ filePath, bakPath });
  }
}

try {
  execSync("npx next build", {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      TAURI_DESKTOP_BUILD: "1",
      NEXT_PUBLIC_DESKTOP_MODE: "true",
    },
  });
} finally {
  for (const { filePath, bakPath } of stashed) {
    if (fs.existsSync(bakPath)) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, fs.readFileSync(bakPath));
    }
  }
  fs.rmSync(backupDir, { recursive: true, force: true });
}
