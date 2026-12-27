// Offline TNoodle scramble generator (official WCA 3x3 random-state scrambler).
//
// Runs the bundled TNoodle jar inside a small persistent Java worker process
// (runtime/bin/java.exe from a jlink image + ScrambleWorker.class), exactly like
// the former Electron worker: the first request pays JVM start-up, later ones
// stay warm (~0.2 s). Nothing here touches the network.

use std::collections::HashMap;
#[cfg(test)]
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;

pub const JAR_NAME: &str = "TNoodle-WCA-1.3.0.jar";
pub const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

type PendingMap = HashMap<u64, mpsc::Sender<Result<String, String>>>;

struct WorkerProcess {
    generation: u64,
    child: Mutex<Child>,
    stdin: Mutex<Option<ChildStdin>>,
    stderr_tail: Mutex<String>,
}

struct SpawnState {
    current: Option<Arc<WorkerProcess>>,
    next_id: u64,
    next_generation: u64,
}

struct Inner {
    dir: PathBuf,
    state: Mutex<SpawnState>,
    pending: Arc<Mutex<PendingMap>>,
}

pub struct TnoodleScrambler {
    inner: Arc<Inner>,
}

impl Drop for TnoodleScrambler {
    fn drop(&mut self) {
        self.inner.terminate_current();
    }
}

/// Parse one protocol line from ScrambleWorker stdout (`<id>\t<body>`).
/// READY lines and malformed lines yield None and are ignored.
pub fn parse_worker_line(line: &str) -> Option<(u64, Result<String, String>)> {
    let (id_part, body) = line.split_once('\t')?;
    let id = id_part.trim().parse::<u64>().ok()?;
    if let Some(rest) = body.strip_prefix("ERROR ") {
        Some((id, Err(format!("TNoodle failed: {rest}"))))
    } else {
        Some((id, Ok(body.to_string())))
    }
}

fn append_tail(tail: &mut String, chunk: &str) {
    tail.push_str(chunk);
    if tail.len() > 2000 {
        let mut drain = tail.len() - 2000;
        while !tail.is_char_boundary(drain) {
            drain += 1;
        }
        tail.drain(..drain);
    }
}

fn last_stderr_line(tail: &str) -> String {
    tail.trim()
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .last()
        .unwrap_or("")
        .to_string()
}

impl Inner {
    fn fail_all(&self, message: &str) {
        let senders: Vec<mpsc::Sender<Result<String, String>>> = {
            let mut pending = self.pending.lock().unwrap();
            pending.drain().map(|(_, tx)| tx).collect()
        };
        for tx in senders {
            let _ = tx.send(Err(message.to_string()));
        }
    }

    fn handle_process_exit(&self, generation: u64, status: Option<ExitStatus>, tail: String) {
        {
            let mut state = self.state.lock().unwrap();
            let is_current = state
                .current
                .as_ref()
                .map(|p| p.generation == generation)
                .unwrap_or(false);
            if !is_current {
                return;
            }
            state.current = None;
        }
        let detail = last_stderr_line(&tail);
        let suffix = match status.and_then(|s| s.code()) {
            Some(code) => format!(" (exit {code})"),
            None => String::new(),
        };
        let message = if detail.is_empty() {
            format!("TNoodle stopped unexpectedly{suffix}.")
        } else {
            format!("TNoodle stopped unexpectedly{suffix}: {detail}.")
        };
        self.fail_all(&message);
    }

    fn terminate_current(&self) {
        let current = { self.state.lock().unwrap().current.take() };
        if let Some(proc) = current {
            if let Some(mut stdin) = proc.stdin.lock().unwrap().take() {
                let _ = stdin.write_all(b"quit\n");
                let _ = stdin.flush();
            }
            if let Ok(mut child) = proc.child.lock() {
                let _ = child.kill();
            }
        }
        self.fail_all("TNoodle stopped.");
    }

    fn kill_gracefully(&self) {
        let current = { self.state.lock().unwrap().current.take() };
        let Some(proc) = current else {
            return;
        };
        if let Some(mut stdin) = proc.stdin.lock().unwrap().take() {
            let _ = stdin.write_all(b"quit\n");
            let _ = stdin.flush();
        }
        // Give the JVM a moment to exit on `quit`, then force it.
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(800));
            if let Ok(mut child) = proc.child.lock() {
                if let Ok(None) = child.try_wait() {
                    let _ = child.kill();
                }
            }
        });
    }

    /// Start the worker if needed. Must be called with `state` locked so two
    /// concurrent first requests cannot spawn two JVMs.
    fn ensure_spawned(self: &Arc<Self>, state: &mut SpawnState) -> Result<Arc<WorkerProcess>, String> {
        if let Some(current) = state.current.as_ref() {
            return Ok(current.clone());
        }

        let java = self.dir.join("runtime").join("bin").join("java.exe");
        let jar = self.dir.join(JAR_NAME);
        if !java.exists() {
            return Err(format!("TNoodle runtime is missing ({}).", java.display()));
        }
        if !jar.exists() {
            return Err(format!("TNoodle jar is missing ({}).", jar.display()));
        }

        // Windows classpath separator is ';' (std::env::join_paths uses ';').
        let classpath = format!("{};{}", jar.display(), self.dir.display());
        let mut cmd = Command::new(&java);
        cmd.arg("-XX:TieredStopAtLevel=1")
            .arg("-XX:+UseSerialGC")
            .arg("-Xms8m")
            .arg("-Xmx64m")
            .arg("-cp")
            .arg(&classpath)
            .arg("ScrambleWorker")
            .current_dir(&self.dir)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = match cmd.spawn() {
            Ok(child) => child,
            Err(err) => {
                let message = format!("TNoodle could not start: {err}");
                self.fail_all(&message);
                return Err(message);
            }
        };

        let stdin = child.stdin.take();
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        state.next_generation += 1;
        let generation = state.next_generation;
        let proc = Arc::new(WorkerProcess {
            generation,
            child: Mutex::new(child),
            stdin: Mutex::new(stdin),
            stderr_tail: Mutex::new(String::new()),
        });
        state.current = Some(proc.clone());

        let pending = self.pending.clone();
        let ready = Arc::new(AtomicBool::new(false));
        if let Some(stdout) = stdout {
            let ready = ready.clone();
            thread::spawn(move || {
                let reader = BufReader::new(stdout);
                for line in reader.lines() {
                    let Ok(line) = line else { break };
                    let line = line.strip_suffix('\r').unwrap_or(&line);
                    if line.is_empty() {
                        continue;
                    }
                    if !ready.load(Ordering::SeqCst) && line.starts_with("READY") {
                        ready.store(true, Ordering::SeqCst);
                        continue;
                    }
                    let Some((id, result)) = parse_worker_line(line) else {
                        continue;
                    };
                    let waiter = { pending.lock().unwrap().remove(&id) };
                    if let Some(tx) = waiter {
                        let _ = tx.send(result);
                    }
                }
            });
        }

        if let Some(mut stderr) = stderr {
            let tail_target = proc.clone();
            thread::spawn(move || {
                let mut buf = [0u8; 1024];
                loop {
                    match stderr.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            let chunk = String::from_utf8_lossy(&buf[..n]);
                            let mut tail = tail_target.stderr_tail.lock().unwrap();
                            append_tail(&mut tail, &chunk);
                        }
                    }
                }
            });
        }

        let inner = Arc::clone(self);
        let proc_for_wait = proc.clone();
        let ready_for_wait = ready;
        thread::spawn(move || loop {
            thread::sleep(Duration::from_millis(25));
            let status = {
                let mut child = proc_for_wait.child.lock().unwrap();
                child.try_wait()
            };
            match status {
                Ok(Some(status)) => {
                    ready_for_wait.store(false, Ordering::SeqCst);
                    let tail = proc_for_wait.stderr_tail.lock().unwrap().clone();
                    inner.handle_process_exit(proc_for_wait.generation, Some(status), tail);
                    break;
                }
                Ok(None) => continue,
                Err(_) => {
                    ready_for_wait.store(false, Ordering::SeqCst);
                    let tail = proc_for_wait.stderr_tail.lock().unwrap().clone();
                    inner.handle_process_exit(proc_for_wait.generation, None, tail);
                    break;
                }
            }
        });

        Ok(proc)
    }

    fn next(self: &Arc<Self>) -> Result<String, String> {
        let (proc, id) = {
            let mut state = self.state.lock().unwrap();
            let proc = self.ensure_spawned(&mut state)?;
            let id = state.next_id;
            state.next_id += 1;
            (proc, id)
        };

        let (tx, rx) = mpsc::channel::<Result<String, String>>();
        self.pending.lock().unwrap().insert(id, tx);

        let write_result = {
            let mut guard = proc.stdin.lock().unwrap();
            match guard.as_mut() {
                Some(stdin) => stdin
                    .write_all(format!("{id}\n").as_bytes())
                    .and_then(|_| stdin.flush()),
                None => Err(std::io::Error::new(
                    std::io::ErrorKind::NotConnected,
                    "worker is not running",
                )),
            }
        };
        if let Err(err) = write_result {
            self.pending.lock().unwrap().remove(&id);
            return Err(format!("TNoodle worker could not be reached: {err}"));
        }

        match rx.recv_timeout(REQUEST_TIMEOUT) {
            Ok(result) => result,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                self.pending.lock().unwrap().remove(&id);
                // A stuck worker is discarded; the next request starts a fresh one.
                self.kill_gracefully();
                self.fail_all("TNoodle stopped.");
                Err("TNoodle took too long to generate a scramble.".to_string())
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                Err("TNoodle stopped unexpectedly.".to_string())
            }
        }
    }
}

impl TnoodleScrambler {
    pub fn new(dir: impl AsRef<Path>) -> Self {
        Self {
            inner: Arc::new(Inner {
                dir: dir.as_ref().to_path_buf(),
                state: Mutex::new(SpawnState { current: None, next_id: 1, next_generation: 0 }),
                pending: Arc::new(Mutex::new(HashMap::new())),
            }),
        }
    }

    #[allow(dead_code)]
    pub fn dir(&self) -> &Path {
        &self.inner.dir
    }

    /// Resolve with the next official WCA 3x3 scramble (e.g. "R U2 F' ...").
    pub fn next(&self) -> Result<String, String> {
        self.inner.next()
    }

    /// Stop the worker right away (used before restarting for an update so a
    /// lingering java.exe cannot keep files open while Velopack swaps folders).
    pub fn terminate(&self) {
        self.inner.terminate_current();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(label: &str) -> Self {
            let path = std::env::temp_dir().join(format!(
                "cubesolver-tnoodle-{label}-{}-{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_nanos())
                    .unwrap_or_default()
            ));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            Self { path }
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn parses_worker_protocol_lines() {
        assert_eq!(
            parse_worker_line("7\tR U R' U'"),
            Some((7, Ok("R U R' U'".to_string())))
        );
        assert_eq!(
            parse_worker_line("12\tERROR bad state"),
            Some((12, Err("TNoodle failed: bad state".to_string())))
        );
        assert_eq!(parse_worker_line("READY 3x3"), None);
        assert_eq!(parse_worker_line("no tab here"), None);
        assert_eq!(parse_worker_line("abc\tbody"), None);
        assert_eq!(parse_worker_line(""), None);
        // "ERROR" without the trailing space is a normal body, like the JS worker.
        assert_eq!(parse_worker_line("3\tERROR"), Some((3, Ok("ERROR".to_string()))));
    }

    #[test]
    fn keeps_last_stderr_line_and_truncates_tail() {
        let tail = "first line\r\n  second line  \r\n\r\n";
        assert_eq!(last_stderr_line(tail), "second line");
        assert_eq!(last_stderr_line("   "), "");

        let mut buf = String::new();
        for _ in 0..300 {
            append_tail(&mut buf, "abcdefghij");
        }
        assert_eq!(buf.len(), 2000);
        assert!(buf.ends_with("abcdefghij"));
    }

    #[test]
    fn missing_runtime_reports_the_expected_errors() {
        let temp = TempDir::new("missing");
        let worker = TnoodleScrambler::new(&temp.path);
        let err = worker.next().unwrap_err();
        assert!(err.starts_with("TNoodle runtime is missing ("), "{err}");
        assert!(err.contains("java.exe"), "{err}");

        let runtime_bin = temp.path.join("runtime").join("bin");
        fs::create_dir_all(&runtime_bin).unwrap();
        fs::write(runtime_bin.join("java.exe"), []).unwrap();
        let worker = TnoodleScrambler::new(&temp.path);
        let err = worker.next().unwrap_err();
        assert!(err.starts_with("TNoodle jar is missing ("), "{err}");
        assert!(err.contains(JAR_NAME), "{err}");
    }
}
