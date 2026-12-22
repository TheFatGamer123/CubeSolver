// User data locations.
//
// CubeSolver has always stored its user data in %APPDATA%\CubeSolver (Electron
// app.getPath('userData') with the app named CubeSolver). Tauri's
// app.path().data_dir() points at %APPDATA% itself, while app_data_dir() would
// append the bundle identifier (com.thefatgamer123.cubesolver) and orphan all
// existing data. Always build paths from data_dir().join("CubeSolver").

use std::path::{Path, PathBuf};

pub const APP_DIR_NAME: &str = "CubeSolver";
pub const BACKGROUNDS_DIR_NAME: &str = "backgrounds";
pub const UPDATER_LOG_NAME: &str = "updater.log";

/// Resolve the stable user data directory from Tauri's data_dir()
/// (%APPDATA% on Windows).
pub fn user_data_dir_from(data_dir: &Path) -> PathBuf {
    data_dir.join(APP_DIR_NAME)
}

pub fn backgrounds_dir(user_data_dir: &Path) -> PathBuf {
    user_data_dir.join(BACKGROUNDS_DIR_NAME)
}

pub fn updater_log_path(user_data_dir: &Path) -> PathBuf {
    user_data_dir.join(UPDATER_LOG_NAME)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_folder_is_appended_to_roaming_data_dir() {
        let data_dir = Path::new(r"C:\Users\Admin\AppData\Roaming");
        let root = user_data_dir_from(data_dir);
        assert_eq!(root, PathBuf::from(r"C:\Users\Admin\AppData\Roaming\CubeSolver"));
        assert_ne!(root, data_dir.join("com.thefatgamer123.cubesolver"));
    }

    #[test]
    fn derived_locations_match_electron_layout() {
        let root = PathBuf::from(r"C:\Users\Admin\AppData\Roaming\CubeSolver");
        assert_eq!(
            backgrounds_dir(&root),
            PathBuf::from(r"C:\Users\Admin\AppData\Roaming\CubeSolver\backgrounds")
        );
        assert_eq!(
            updater_log_path(&root),
            PathBuf::from(r"C:\Users\Admin\AppData\Roaming\CubeSolver\updater.log")
        );
    }
}
