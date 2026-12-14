//! Native microphone capture (WASAPI through cpal) — replaces the v1 FFmpeg subprocess.
//!
//! A dedicated thread owns the `cpal::Stream` (it is not `Send`). The data callback
//! downmixes to mono and appends to a short ring buffer (pre-roll) and, while a
//! dictation is active, to the recording buffer. After a dictation the stream can
//! stay open ("warm") for a configurable time so the next one starts instantly.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::{anyhow, Context, Result};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SizedSample};
use crossbeam_channel::{bounded, unbounded, Receiver, RecvTimeoutError, Sender};
use parking_lot::Mutex;
use serde::Serialize;

use crate::dsp;

/// Audio captured just before the hotkey fired, so the first syllable is never clipped.
const PREROLL_MS: usize = 300;
const RING_MS: usize = 1_500;
/// Hard stop so a forgotten hands-free session cannot grow forever (~13 min fits Groq's 25 MB limit).
pub const MAX_RECORDING_SECS: usize = 12 * 60;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InputDevice {
    pub name: String,
    pub is_default: bool,
}

pub struct Recording {
    pub samples: Vec<f32>,
    pub rate: u32,
}

struct Buffers {
    ring: VecDeque<f32>,
    recording: Option<Vec<f32>>,
}

struct Shared {
    buffers: Mutex<Buffers>,
    rate: AtomicU32,
    /// f32 bits of the smoothed 0..1 meter level.
    level: AtomicU32,
    alive: AtomicBool,
    overflowed: AtomicBool,
}

impl Shared {
    fn level(&self) -> f32 {
        f32::from_bits(self.level.load(Ordering::Relaxed))
    }
}

enum Cmd {
    Open {
        device: Option<String>,
        reply: Sender<Result<()>>,
    },
    /// Start the warm-keep countdown (seconds; 0 closes immediately).
    Idle {
        keep_secs: u32,
    },
    Hold,
    Close,
}

pub struct AudioCapture {
    shared: Arc<Shared>,
    tx: Sender<Cmd>,
}

impl AudioCapture {
    pub fn new() -> Self {
        let shared = Arc::new(Shared {
            buffers: Mutex::new(Buffers {
                ring: VecDeque::new(),
                recording: None,
            }),
            rate: AtomicU32::new(48_000),
            level: AtomicU32::new(0),
            alive: AtomicBool::new(false),
            overflowed: AtomicBool::new(false),
        });
        let (tx, rx) = unbounded();
        let thread_shared = shared.clone();
        std::thread::Builder::new()
            .name("flowz-audio".into())
            .spawn(move || audio_thread(rx, thread_shared))
            .expect("spawn audio thread");
        Self { shared, tx }
    }

    /// Make sure the input stream is running on `device` (None = Windows default).
    pub fn open(&self, device: Option<String>) -> Result<()> {
        let (reply_tx, reply_rx) = bounded(1);
        self.tx
            .send(Cmd::Open {
                device,
                reply: reply_tx,
            })
            .map_err(|_| anyhow!("audio thread stopped"))?;
        reply_rx
            .recv_timeout(Duration::from_secs(5))
            .map_err(|_| anyhow!("microphone did not respond"))?
    }

    pub fn begin_recording(&self, device: Option<String>) -> Result<()> {
        self.open(device)?;
        let rate = self.shared.rate.load(Ordering::Relaxed) as usize;
        let mut b = self.shared.buffers.lock();
        let preroll = (rate * PREROLL_MS / 1000).min(b.ring.len());
        let start = b.ring.len() - preroll;
        let mut rec = Vec::with_capacity(rate * 30);
        rec.extend(b.ring.range(start..));
        b.recording = Some(rec);
        self.shared.overflowed.store(false, Ordering::Relaxed);
        Ok(())
    }

    pub fn end_recording(&self, keep_warm_secs: u32) -> Recording {
        let samples = self
            .shared
            .buffers
            .lock()
            .recording
            .take()
            .unwrap_or_default();
        let _ = self.tx.send(Cmd::Idle {
            keep_secs: keep_warm_secs,
        });
        Recording {
            samples,
            rate: self.shared.rate.load(Ordering::Relaxed),
        }
    }

    pub fn is_recording(&self) -> bool {
        self.shared.buffers.lock().recording.is_some()
    }

    /// True once a recording hit MAX_RECORDING_SECS and stopped growing.
    pub fn overflowed(&self) -> bool {
        self.shared.overflowed.load(Ordering::Relaxed)
    }

    pub fn level(&self) -> f32 {
        self.shared.level()
    }

    /// Keep the stream open indefinitely (mic test in settings).
    pub fn hold(&self) {
        let _ = self.tx.send(Cmd::Hold);
    }

    pub fn release(&self, keep_warm_secs: u32) {
        if !self.is_recording() {
            let _ = self.tx.send(Cmd::Idle {
                keep_secs: keep_warm_secs,
            });
        }
    }

    pub fn close(&self) {
        let _ = self.tx.send(Cmd::Close);
    }
}

pub fn list_input_devices() -> Vec<InputDevice> {
    let host = cpal::default_host();
    let default_name = host.default_input_device().and_then(|d| d.name().ok());
    let mut out: Vec<InputDevice> = Vec::new();
    if let Ok(devices) = host.input_devices() {
        for d in devices {
            if let Ok(name) = d.name() {
                if !out.iter().any(|x| x.name == name) {
                    let is_default = default_name.as_deref() == Some(name.as_str());
                    out.push(InputDevice { name, is_default });
                }
            }
        }
    }
    out
}

/// Windows renumbers USB audio endpoints ("Microfone (3- Headset)" becomes
/// "Microfone (2- Headset)" after a replug), so compare names without that prefix.
fn normalize_device_name(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    let chars: Vec<char> = name.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let at_word_start = i == 0 || matches!(chars[i - 1], '(' | ' ');
        if at_word_start && chars[i].is_ascii_digit() {
            let mut j = i;
            while j < chars.len() && chars[j].is_ascii_digit() {
                j += 1;
            }
            if j + 1 < chars.len() && chars[j] == '-' && chars[j + 1] == ' ' {
                i = j + 2;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out.trim().to_lowercase()
}

fn find_device(host: &cpal::Host, wanted: Option<&str>) -> Result<cpal::Device> {
    if let Some(name) = wanted.filter(|n| !n.trim().is_empty()) {
        if let Ok(devices) = host.input_devices() {
            let devices: Vec<cpal::Device> = devices.collect();
            let named = |d: &cpal::Device| d.name().ok();
            if let Some(d) = devices.iter().find(|d| named(d).as_deref() == Some(name)) {
                return Ok(d.clone());
            }
            let wanted_norm = normalize_device_name(name);
            if let Some(d) = devices
                .iter()
                .find(|d| named(d).is_some_and(|n| normalize_device_name(&n) == wanted_norm))
            {
                log::info!("input device {name:?} matched as {:?}", named(d));
                return Ok(d.clone());
            }
        }
        log::warn!("input device {name:?} not found, falling back to the Windows default");
    }
    host.default_input_device().context("no microphone found")
}

struct OpenStream {
    _stream: cpal::Stream,
    device: Option<String>,
}

fn audio_thread(rx: Receiver<Cmd>, shared: Arc<Shared>) {
    let host = cpal::default_host();
    let mut current: Option<OpenStream> = None;
    let mut close_at: Option<Instant> = None;

    loop {
        let cmd = match close_at {
            Some(deadline) => {
                match rx.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
                    Ok(cmd) => Some(cmd),
                    Err(RecvTimeoutError::Timeout) => None,
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
            None => match rx.recv() {
                Ok(cmd) => Some(cmd),
                Err(_) => return,
            },
        };

        match cmd {
            None => {
                // Warm-keep period elapsed.
                if shared.buffers.lock().recording.is_none() {
                    stop(&mut current, &shared, "idle");
                }
                close_at = None;
            }
            Some(Cmd::Open { device, reply }) => {
                close_at = None;
                let healthy = shared.alive.load(Ordering::Relaxed);
                let same_device = current.as_ref().is_some_and(|s| s.device == device);
                if current.is_some() && healthy && same_device {
                    let _ = reply.send(Ok(()));
                    continue;
                }
                stop(&mut current, &shared, "reopen");
                let started = Instant::now();
                match start_stream(&host, device.as_deref(), shared.clone()) {
                    Ok(stream) => {
                        log::info!("microphone opened in {} ms", started.elapsed().as_millis());
                        current = Some(OpenStream {
                            _stream: stream,
                            device,
                        });
                        let _ = reply.send(Ok(()));
                    }
                    Err(err) => {
                        log::error!("could not open microphone: {err:#}");
                        let _ = reply.send(Err(err));
                    }
                }
            }
            Some(Cmd::Idle { keep_secs }) => {
                if keep_secs == 0 {
                    stop(&mut current, &shared, "released");
                    close_at = None;
                } else if current.is_some() {
                    close_at = Some(Instant::now() + Duration::from_secs(keep_secs as u64));
                }
            }
            Some(Cmd::Hold) => close_at = None,
            Some(Cmd::Close) => {
                stop(&mut current, &shared, "closed");
                close_at = None;
            }
        }
    }
}

fn stop(current: &mut Option<OpenStream>, shared: &Shared, reason: &str) {
    if current.take().is_some() {
        log::info!("microphone closed ({reason})");
    }
    shared.alive.store(false, Ordering::Relaxed);
    shared.level.store(0f32.to_bits(), Ordering::Relaxed);
    shared.buffers.lock().ring.clear();
}

fn start_stream(
    host: &cpal::Host,
    wanted: Option<&str>,
    shared: Arc<Shared>,
) -> Result<cpal::Stream> {
    let device = find_device(host, wanted)?;
    let supported = device
        .default_input_config()
        .context("microphone has no usable input format")?;
    let format = supported.sample_format();
    let config: cpal::StreamConfig = supported.into();
    shared.rate.store(config.sample_rate.0, Ordering::Relaxed);
    shared.buffers.lock().ring.clear();

    let stream = match format {
        cpal::SampleFormat::F32 => build::<f32>(&device, &config, shared.clone()),
        cpal::SampleFormat::I16 => build::<i16>(&device, &config, shared.clone()),
        cpal::SampleFormat::U16 => build::<u16>(&device, &config, shared.clone()),
        cpal::SampleFormat::I32 => build::<i32>(&device, &config, shared.clone()),
        cpal::SampleFormat::I8 => build::<i8>(&device, &config, shared.clone()),
        cpal::SampleFormat::U8 => build::<u8>(&device, &config, shared.clone()),
        other => Err(anyhow!("unsupported sample format {other:?}")),
    }?;
    stream
        .play()
        .context("could not start the microphone stream")?;
    shared.alive.store(true, Ordering::Relaxed);
    Ok(stream)
}

fn build<T>(
    device: &cpal::Device,
    config: &cpal::StreamConfig,
    shared: Arc<Shared>,
) -> Result<cpal::Stream>
where
    T: SizedSample + Send + 'static,
    f32: FromSample<T>,
{
    let channels = config.channels.max(1) as usize;
    let rate = config.sample_rate.0 as usize;
    let ring_cap = rate * RING_MS / 1000;
    let max_rec = rate * MAX_RECORDING_SECS;
    let err_shared = shared.clone();
    let mut mono: Vec<f32> = Vec::with_capacity(4096);

    let stream = device.build_input_stream(
        config,
        move |data: &[T], _: &cpal::InputCallbackInfo| {
            mono.clear();
            for frame in data.chunks(channels) {
                let sum: f32 = frame.iter().map(|s| s.to_sample::<f32>()).sum();
                mono.push(sum / channels as f32);
            }
            let target = dsp::meter_level(dsp::rms(&mono));
            let prev = shared.level();
            // Fast attack, slower release: reads naturally on a meter.
            let smoothed = if target > prev {
                prev + (target - prev) * 0.6
            } else {
                prev + (target - prev) * 0.15
            };
            shared.level.store(smoothed.to_bits(), Ordering::Relaxed);

            let mut b = shared.buffers.lock();
            b.ring.extend(mono.iter().copied());
            let excess = b.ring.len().saturating_sub(ring_cap);
            if excess > 0 {
                b.ring.drain(..excess);
            }
            if let Some(rec) = b.recording.as_mut() {
                let room = max_rec.saturating_sub(rec.len());
                if room < mono.len() {
                    shared.overflowed.store(true, Ordering::Relaxed);
                }
                rec.extend_from_slice(&mono[..room.min(mono.len())]);
            }
        },
        move |err| {
            log::error!("microphone stream error: {err}");
            err_shared.alive.store(false, Ordering::Relaxed);
        },
        None,
    )?;
    Ok(stream)
}

#[cfg(test)]
mod tests {
    use super::normalize_device_name as n;

    #[test]
    fn device_names_ignore_windows_renumbering() {
        assert_eq!(
            n("Microfone (3- PRO X Wireless Gaming Headset)"),
            n("Microfone (2- PRO X Wireless Gaming Headset)")
        );
        assert_eq!(
            n("Microphone (Realtek(R) Audio)"),
            "microphone (realtek(r) audio)"
        );
        assert_ne!(n("Mic (USB 2.0 Camera)"), n("Mic (USB 3.0 Camera)"));
    }
}
