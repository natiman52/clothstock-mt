use crate::error::{PosError, PosResult};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::Duration;

fn home_dir() -> PosResult<PathBuf> {
    if let Ok(home) = std::env::var("HOME") {
        if !home.trim().is_empty() {
            return Ok(PathBuf::from(home));
        }
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        if !profile.trim().is_empty() {
            return Ok(PathBuf::from(profile));
        }
    }
    Err(PosError::msg("Could not find the user home directory."))
}

fn data_dir() -> PosResult<PathBuf> {
    if cfg!(windows) {
        let appdata = std::env::var("APPDATA").unwrap_or_default();
        if appdata.trim().is_empty() {
            return Err(PosError::msg("APPDATA is not set."));
        }
        return Ok(PathBuf::from(appdata).join("qz"));
    }
    if cfg!(target_os = "macos") {
        return Ok(home_dir()?.join("Library/Application Support/qz"));
    }
    Ok(home_dir()?.join(".qz"))
}

fn write_file(path: &Path, contents: &str) -> PosResult<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, contents)?;
    Ok(())
}

fn stop_qz() {
    let _ = Command::new("pkill").args(["-f", "qz-tray.jar"]).status();
    let _ = Command::new("taskkill")
        .args(["/IM", "qz-tray.exe", "/F"])
        .status();
    thread::sleep(Duration::from_millis(800));
}

fn qz_binaries() -> Vec<PathBuf> {
    let mut bins = vec![
        PathBuf::from("/opt/qz-tray/qz-tray"),
        PathBuf::from("/usr/bin/qz-tray"),
        PathBuf::from("/usr/local/bin/qz-tray"),
        PathBuf::from(r"C:\Program Files\QZ Tray\qz-tray.exe"),
    ];
    if let Ok(home) = home_dir() {
        bins.push(home.join(".local/bin/qz-tray-clothstock"));
    }
    bins
}

fn start_qz(cert: &Path) -> PosResult<()> {
    let flag = format!("-DtrustedRootCert={}", cert.display());
    if cfg!(target_os = "macos") {
        let mut cmd = Command::new("open");
        cmd.args(["-a", "QZ Tray"]);
        cmd.env("QZ_OPTS", &flag);
        cmd.stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        cmd.spawn()?;
        return Ok(());
    }
    for bin in qz_binaries() {
        if !bin.exists() {
            continue;
        }
        let mut cmd = Command::new(&bin);
        cmd.env("QZ_OPTS", &flag);
        cmd.stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        cmd.spawn()?;
        return Ok(());
    }
    Err(PosError::msg(
        "QZ Tray is not installed. Install it from https://qz.io/download/ then press Install certificate again.",
    ))
}

pub fn install_certificate(pem: &str) -> PosResult<String> {
    let cert_text = pem.trim();
    if !cert_text.contains("BEGIN CERTIFICATE") {
        return Err(PosError::msg("ClothStock did not return a QZ Tray certificate."));
    }
    let dir = data_dir()?;
    let cert_path = dir.join("override.crt");
    write_file(&cert_path, &format!("{cert_text}\n"))?;

    if cfg!(unix) && !cfg!(target_os = "macos") {
        let home = home_dir()?;
        let launcher = home.join(".local/bin/qz-tray-clothstock");
        let script = format!(
            "#!/usr/bin/env bash\nexport QZ_OPTS=\"-DtrustedRootCert={}\"\nfor bin in /opt/qz-tray/qz-tray /usr/bin/qz-tray /usr/local/bin/qz-tray; do\n  if [ -x \"$bin\" ]; then exec \"$bin\" \"$@\"; fi\ndone\nexit 1\n",
            cert_path.display()
        );
        write_file(&launcher, &script)?;
        let _ = Command::new("chmod").args(["755", &launcher.to_string_lossy()]).status();
        let desktop = format!(
            "[Desktop Entry]\nType=Application\nName=QZ Tray (ClothStock)\nExec={}\nTerminal=false\n",
            launcher.display()
        );
        write_file(
            &home.join(".local/share/applications/qz-tray.desktop"),
            &desktop,
        )?;
        write_file(&home.join(".config/autostart/qz-tray.desktop"), &desktop)?;
    }

    stop_qz();
    start_qz(&cert_path)?;
    Ok(format!(
        "Installed the ClothStock certificate at {}. QZ Tray was restarted. Click Connect QZ Tray.",
        cert_path.display()
    ))
}
