//! Short synthesized cues played on the default output device.

use std::f32::consts::TAU;
use std::sync::Arc;
use std::time::Duration;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use parking_lot::Mutex;

#[derive(Debug, Clone, Copy)]
pub enum Cue {
    Start,
    Stop,
    Cancel,
    Error,
}

/// (frequency Hz, start ms, length ms)
fn notes(cue: Cue) -> &'static [(f32, f32, f32)] {
    match cue {
        Cue::Start => &[(659.25, 0.0, 90.0), (987.77, 55.0, 120.0)],
        Cue::Stop => &[(880.0, 0.0, 80.0), (659.25, 50.0, 110.0)],
        Cue::Cancel => &[(523.25, 0.0, 120.0)],
        Cue::Error => &[(311.13, 0.0, 110.0), (277.18, 130.0, 160.0)],
    }
}

fn render(cue: Cue, rate: u32, volume: f32) -> Vec<f32> {
    let list = notes(cue);
    let total_ms = list.iter().map(|(_, s, l)| s + l).fold(0.0, f32::max) + 20.0;
    let len = (rate as f32 * total_ms / 1000.0) as usize;
    let mut out = vec![0.0f32; len];
    for &(freq, start_ms, len_ms) in list {
        let start = (rate as f32 * start_ms / 1000.0) as usize;
        let n = (rate as f32 * len_ms / 1000.0) as usize;
        for i in 0..n {
            let t = i as f32 / rate as f32;
            let attack = (i as f32 / (rate as f32 * 0.006)).min(1.0);
            let decay = (-(t * 1000.0 / len_ms) * 4.5).exp();
            // Fundamental plus a soft octave partial gives a rounder, bell-like tone.
            let s = (TAU * freq * t).sin() + 0.18 * (TAU * freq * 2.0 * t).sin();
            if let Some(slot) = out.get_mut(start + i) {
                *slot += s * attack * decay * 0.22 * volume;
            }
        }
    }
    out
}

pub fn play(cue: Cue, volume: f32) {
    if volume <= 0.0 {
        return;
    }
    std::thread::spawn(move || {
        if let Err(err) = play_blocking(cue, volume) {
            log::warn!("could not play sound cue: {err:#}");
        }
    });
}

fn play_blocking(cue: Cue, volume: f32) -> anyhow::Result<()> {
    let host = cpal::default_host();
    let device = host
        .default_output_device()
        .ok_or_else(|| anyhow::anyhow!("no output device"))?;
    let supported = device.default_output_config()?;
    let config: cpal::StreamConfig = supported.config();
    let channels = config.channels as usize;
    let samples = render(cue, config.sample_rate.0, volume);
    let duration = Duration::from_secs_f32(samples.len() as f32 / config.sample_rate.0 as f32);
    let cursor = Arc::new(Mutex::new(0usize));
    let data = Arc::new(samples);

    macro_rules! stream_for {
        ($t:ty) => {{
            let cursor = cursor.clone();
            let data = data.clone();
            device.build_output_stream(
                &config,
                move |out: &mut [$t], _| {
                    let mut pos = cursor.lock();
                    for frame in out.chunks_mut(channels) {
                        let v = data.get(*pos).copied().unwrap_or(0.0);
                        *pos += 1;
                        for s in frame.iter_mut() {
                            *s = <$t as cpal::FromSample<f32>>::from_sample_(v);
                        }
                    }
                },
                |err| log::warn!("output stream error: {err}"),
                None,
            )?
        }};
    }

    let stream = match supported.sample_format() {
        cpal::SampleFormat::F32 => stream_for!(f32),
        cpal::SampleFormat::I16 => stream_for!(i16),
        cpal::SampleFormat::U16 => stream_for!(u16),
        cpal::SampleFormat::I32 => stream_for!(i32),
        other => anyhow::bail!("unsupported output format {other:?}"),
    };
    stream.play()?;
    std::thread::sleep(duration + Duration::from_millis(60));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cues_are_short_and_bounded() {
        for cue in [Cue::Start, Cue::Stop, Cue::Cancel, Cue::Error] {
            let s = render(cue, 48_000, 1.0);
            assert!(s.len() < 48_000 / 2, "cue too long");
            assert!(s.iter().all(|v| v.abs() <= 1.0));
        }
    }
}
