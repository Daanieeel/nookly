//! The process that reads files: this same program, started with [`FLAG`]. It takes one
//! request per line and answers each with one line. It never opens the database. If a file
//! breaks it or takes too long, it is ended and a new one is started for the next file.
//! A password reaches it over its input only, never as an argument others could see.

use super::{FailReason, Opened, Outcome};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::time::Duration;

pub const FLAG: &str = "--extract-worker";

/// Starts every answer, so anything else a library prints is passed over.
const MARK: &str = "\u{1e}nookly ";

/// The longest one file is given: hundreds of scanned pages fit.
const TIME_LIMIT: Duration = Duration::from_secs(15 * 60);

/// One file to read, or to give back without its password.
#[derive(Serialize, Deserialize)]
struct Request {
    path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    password: Option<String>,
    /// Give the file back opened instead of reading it.
    #[serde(default)]
    open: bool,
}

/// [`Opened`] on its way back to the app.
#[derive(Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
enum Opening {
    Contents { contents: String },
    WrongPassword,
    NotLocked,
    Unsupported,
}

impl From<Opened> for Opening {
    fn from(opened: Opened) -> Self {
        match opened {
            Opened::Contents(bytes) => Self::Contents {
                contents: BASE64.encode(bytes),
            },
            Opened::WrongPassword => Self::WrongPassword,
            Opened::NotLocked => Self::NotLocked,
            Opened::Unsupported => Self::Unsupported,
        }
    }
}

impl Opening {
    fn into_opened(self) -> Opened {
        match self {
            Self::Contents { contents } => BASE64
                .decode(contents)
                .map_or(Opened::Unsupported, Opened::Contents),
            Self::WrongPassword => Opened::WrongPassword,
            Self::NotLocked => Opened::NotLocked,
            Self::Unsupported => Opened::Unsupported,
        }
    }
}

fn handle(request: &Request) -> serde_json::Result<String> {
    let path = Path::new(&request.path);
    let password = request.password.as_deref();
    if request.open {
        let opened = std::fs::read(path).map_or(Opened::Unsupported, |bytes| {
            super::open_office(bytes, password.unwrap_or_default())
        });
        serde_json::to_string(&Opening::from(opened))
    } else {
        serde_json::to_string(&super::read_file_with(path, password))
    }
}

/// The worker's side: answers until the input closes.
pub fn serve(input: impl BufRead, mut output: impl Write) {
    for line in input.lines() {
        let Ok(line) = line else { return };
        let Ok(request) = serde_json::from_str::<Request>(&line) else {
            continue;
        };
        let Ok(answer) = handle(&request) else {
            continue;
        };
        if writeln!(output, "\n{MARK}{answer}").is_err() || output.flush().is_err() {
            return;
        }
    }
}

/// The entry point of the worker process.
pub fn run() {
    // Reading is background work: everything else the computer does comes first.
    #[cfg(unix)]
    unsafe {
        libc::nice(10);
    }
    serve(std::io::stdin().lock(), std::io::stdout().lock());
}

/// Reads a file. The app and the CLI use [`Worker`]; tests may read in process.
pub trait FileReader {
    fn read(&mut self, path: &Path) -> Outcome;

    /// Reads a file protected with `password`.
    fn read_locked(&mut self, _path: &Path, _password: &str) -> Outcome {
        Outcome::failed(FailReason::Unavailable)
    }

    /// Called when there is nothing left to read, to free what reading holds on to.
    fn rest(&mut self) {}
}

struct Running {
    child: Child,
    stdin: ChildStdin,
    /// The answer lines, without their mark.
    answers: Receiver<Vec<u8>>,
}

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// The app's side of the worker process. One file at a time.
pub struct Worker {
    command: Box<dyn Fn() -> std::io::Result<Command> + Send>,
    limit: Duration,
    running: Option<Running>,
}

impl Worker {
    /// Workers that run this program.
    pub fn new() -> Self {
        Self::with_command(
            || {
                let mut command = Command::new(std::env::current_exe()?);
                command.arg(FLAG);
                Ok(command)
            },
            TIME_LIMIT,
        )
    }

    pub fn with_command(
        command: impl Fn() -> std::io::Result<Command> + Send + 'static,
        limit: Duration,
    ) -> Self {
        Self {
            command: Box::new(command),
            limit,
            running: None,
        }
    }

    fn start(&self) -> std::io::Result<Running> {
        let mut command = (self.command)()?;
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            // No console window flashes up for the worker.
            command.creation_flags(0x0800_0000);
        }
        let mut child = command.spawn()?;
        let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
            let _ = child.kill();
            return Err(std::io::Error::other("the worker has no pipes"));
        };
        let (send, answers) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).split(b'\n') {
                let Ok(line) = line else { return };
                let Some(answer) = line.strip_prefix(MARK.as_bytes()) else {
                    continue;
                };
                if send.send(answer.to_vec()).is_err() {
                    return;
                }
            }
        });
        Ok(Running {
            child,
            stdin,
            answers,
        })
    }
}

impl Default for Worker {
    fn default() -> Self {
        Self::new()
    }
}

impl FileReader for Worker {
    /// Ends the process, which frees the memory its models take.
    fn rest(&mut self) {
        self.running = None;
    }

    fn read(&mut self, path: &Path) -> Outcome {
        self.read_with(path, None)
    }

    fn read_locked(&mut self, path: &Path, password: &str) -> Outcome {
        self.read_with(path, Some(password))
    }
}

impl Worker {
    fn read_with(&mut self, path: &Path, password: Option<&str>) -> Outcome {
        match self.ask(path, password, false) {
            Ok(outcome) => outcome,
            Err(reason) => Outcome::failed(reason),
        }
    }

    /// The Office file at `path` as it is without its password.
    pub fn open(&mut self, path: &Path, password: &str) -> Result<Opened, FailReason> {
        self.ask::<Opening>(path, Some(password), true)
            .map(Opening::into_opened)
    }

    /// Sends one request and waits for its answer. An answer that does not fit ends the
    /// process, as one that never comes does.
    fn ask<T: DeserializeOwned>(
        &mut self,
        path: &Path,
        password: Option<&str>,
        open: bool,
    ) -> Result<T, FailReason> {
        let mut running = match self.running.take() {
            Some(running) => running,
            None => self.start().map_err(|e| {
                tracing::warn!(error = %e, "could not start the extraction worker");
                FailReason::Unavailable
            })?,
        };
        let request = Request {
            path: path.to_string_lossy().into_owned(),
            password: password.map(str::to_string),
            open,
        };
        let request = serde_json::to_string(&request).map_err(|_| FailReason::Missing)?;
        writeln!(running.stdin, "{request}")
            .and_then(|()| running.stdin.flush())
            .map_err(|_| FailReason::Crashed)?;
        // Dropping `running` on the way out ends the process.
        let answer = running
            .answers
            .recv_timeout(self.limit)
            .map_err(|e| match e {
                RecvTimeoutError::Timeout => FailReason::Timeout,
                RecvTimeoutError::Disconnected => FailReason::Crashed,
            })?;
        let answer = serde_json::from_slice(&answer).map_err(|_| FailReason::Crashed)?;
        self.running = Some(running);
        Ok(answer)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_worker_answers_each_path_with_one_line() {
        let dir = std::env::temp_dir().join(format!("nookly-worker-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("notes.txt");
        std::fs::write(&path, "two\nlines").unwrap();
        let request = |path: &Path| {
            serde_json::to_string(&Request {
                path: path.to_string_lossy().into_owned(),
                password: None,
                open: false,
            })
            .unwrap()
        };
        let input = format!("{}\n{}\n", request(&path), request(&dir.join("gone.txt")));
        let mut output = Vec::new();

        serve(input.as_bytes(), &mut output);

        let answers: Vec<Outcome> = String::from_utf8(output)
            .unwrap()
            .lines()
            .filter_map(|line| line.strip_prefix(MARK))
            .map(|answer| serde_json::from_str(answer).unwrap())
            .collect();
        assert_eq!(
            answers,
            vec![
                Outcome::Text {
                    text: "two\nlines".into()
                },
                Outcome::failed(FailReason::Missing),
            ]
        );
    }

    /// What the worker's side answers to one request.
    fn answer<T: serde::de::DeserializeOwned>(request: &Request) -> T {
        let input = format!("{}\n", serde_json::to_string(request).unwrap());
        let mut output = Vec::new();
        serve(input.as_bytes(), &mut output);
        let output = String::from_utf8(output).unwrap();
        let line = output.lines().find_map(|line| line.strip_prefix(MARK));
        serde_json::from_str(line.unwrap()).unwrap()
    }

    fn locked(name: &str) -> String {
        format!("{}/fixtures/ocr/{name}", env!("CARGO_MANIFEST_DIR"))
    }

    #[test]
    fn the_worker_reads_a_locked_file_with_its_password() {
        let outcome: Outcome = answer(&Request {
            path: locked("locked.docx"),
            password: Some("secret".into()),
            open: false,
        });
        assert!(
            matches!(&outcome, Outcome::Text { text } if text.contains("tourmaline")),
            "{outcome:?}"
        );
    }

    #[test]
    fn the_worker_gives_a_locked_file_back_opened() {
        let open = |password: &str| {
            answer::<Opening>(&Request {
                path: locked("locked.xlsx"),
                password: Some(password.into()),
                open: true,
            })
            .into_opened()
        };
        assert!(matches!(open("secret"), Opened::Contents(c) if c.starts_with(b"PK")));
        assert_eq!(open("wrong"), Opened::WrongPassword);
    }

    /// A stand in for the worker: a shell script.
    #[cfg(unix)]
    fn scripted(script: &'static str, limit: Duration) -> Worker {
        Worker::with_command(
            move || {
                let mut command = Command::new("/bin/sh");
                command.args(["-c", script]);
                Ok(command)
            },
            limit,
        )
    }

    #[cfg(unix)]
    #[test]
    fn other_output_is_passed_over() {
        let mut worker = scripted(
            "while read line; do echo noise; printf '\\036nookly {\"status\":\"empty\"}\\n'; done",
            Duration::from_secs(10),
        );
        assert_eq!(worker.read(Path::new("/a")), Outcome::Empty);
        assert_eq!(worker.read(Path::new("/b")), Outcome::Empty);
    }

    #[cfg(unix)]
    #[test]
    fn a_worker_that_ends_is_a_crash_and_the_next_file_gets_a_new_one() {
        let mut worker = scripted("read line; exit 101", Duration::from_secs(10));
        for _ in 0..2 {
            assert_eq!(
                worker.read(Path::new("/a")),
                Outcome::failed(FailReason::Crashed)
            );
        }
    }

    #[cfg(unix)]
    #[test]
    fn a_worker_that_takes_too_long_is_ended() {
        let mut worker = scripted("read line; exec sleep 60", Duration::from_millis(200));
        let started = std::time::Instant::now();
        assert_eq!(
            worker.read(Path::new("/a")),
            Outcome::failed(FailReason::Timeout)
        );
        assert!(started.elapsed() < Duration::from_secs(30));
    }

    #[test]
    fn a_worker_that_cannot_start_is_unavailable() {
        let mut worker = Worker::with_command(
            || Ok(Command::new("/nowhere/nookly")),
            Duration::from_secs(1),
        );
        assert_eq!(
            worker.read(Path::new("/a")),
            Outcome::failed(FailReason::Unavailable)
        );
    }
}
