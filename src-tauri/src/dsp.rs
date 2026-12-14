//! Pure audio helpers: resampling, level metering, silence trimming and WAV encoding.
//! Everything here is allocation-light and unit tested; no I/O.

use std::f32::consts::PI;

pub const TARGET_RATE: u32 = 16_000;

/// Root-mean-square level of a block of samples in [-1, 1].
pub fn rms(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let sum: f32 = samples.iter().map(|s| s * s).sum();
    (sum / samples.len() as f32).sqrt()
}

/// Map an RMS value to a perceptual 0..1 meter value (roughly -60 dBFS..-6 dBFS).
pub fn meter_level(rms: f32) -> f32 {
    if rms <= 1e-6 {
        return 0.0;
    }
    let db = 20.0 * rms.log10();
    ((db + 60.0) / 54.0).clamp(0.0, 1.0)
}

/// Band-limited resampling with a Hann-windowed sinc kernel. Speech only needs
/// 16 kHz, and sending a third of the bytes of 48 kHz audio makes uploads faster.
///
/// The kernel is precomputed for `PHASES` fractional offsets (polyphase table), so
/// the inner loop is a plain dot product: ~10 ms for a minute of 48 kHz audio.
pub fn resample(input: &[f32], from_rate: u32, to_rate: u32) -> Vec<f32> {
    if from_rate == to_rate || input.is_empty() {
        return input.to_vec();
    }
    const HALF_TAPS: usize = 24;
    const TAPS: usize = HALF_TAPS * 2;
    const PHASES: usize = 256;
    let ratio = to_rate as f64 / from_rate as f64;
    let out_len = ((input.len() as f64) * ratio).floor() as usize;
    // Low-pass a little below the new Nyquist frequency when downsampling.
    let cutoff = if ratio < 1.0 {
        ratio as f32 * 0.92
    } else {
        0.92
    };

    // table[phase][tap], each row normalized to unity DC gain.
    let mut table = vec![0.0f32; PHASES * TAPS];
    for phase in 0..PHASES {
        let frac = phase as f32 / PHASES as f32;
        let row = &mut table[phase * TAPS..(phase + 1) * TAPS];
        for (t, w) in row.iter_mut().enumerate() {
            let x = (t as isize - HALF_TAPS as isize + 1) as f32 - frac;
            let sinc = if x.abs() < 1e-6 {
                1.0
            } else {
                (PI * x * cutoff).sin() / (PI * x * cutoff)
            };
            let window = 0.5 + 0.5 * (PI * x / HALF_TAPS as f32).cos();
            *w = sinc * window;
        }
        let sum: f32 = row.iter().sum();
        row.iter_mut().for_each(|w| *w /= sum);
    }

    let step = 1.0 / ratio;
    let last = input.len() as isize - 1;
    let mut out = Vec::with_capacity(out_len);
    for i in 0..out_len {
        let center = i as f64 * step;
        let base = center.floor() as isize;
        let phase = (((center - base as f64) * PHASES as f64) as usize).min(PHASES - 1);
        let row = &table[phase * TAPS..(phase + 1) * TAPS];
        let first = base - HALF_TAPS as isize + 1;
        let acc: f32 = if first >= 0 && first + TAPS as isize - 1 <= last {
            let window = &input[first as usize..first as usize + TAPS];
            window.iter().zip(row).map(|(x, w)| x * w).sum()
        } else {
            // Edges: clamp indices (repeat the boundary sample).
            row.iter()
                .enumerate()
                .map(|(t, w)| input[(first + t as isize).clamp(0, last) as usize] * w)
                .sum()
        };
        out.push(acc);
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TrimResult {
    pub start: usize,
    pub end: usize,
    /// True when at least one frame stood clearly above the noise floor.
    pub has_speech: bool,
    /// Milliseconds of frames classified as voice.
    pub voiced_ms: u32,
}

/// Find the voiced region of a 16 kHz mono clip using an adaptive threshold
/// (noise floor estimated from the quietest frames), then keep some padding.
pub fn detect_speech(samples: &[f32], rate: u32, padding_ms: u32) -> TrimResult {
    let frame = (rate as usize / 50).max(1); // 20 ms
    let frames: Vec<f32> = samples.chunks(frame).map(rms).collect();
    if frames.is_empty() {
        return TrimResult {
            start: 0,
            end: 0,
            has_speech: false,
            voiced_ms: 0,
        };
    }
    let mut sorted = frames.clone();
    sorted.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let floor = sorted[sorted.len() / 5];
    // Voice must be clearly above the room noise and above an absolute minimum
    // (~-50 dBFS) so that silence in a quiet room is not mistaken for speech.
    let threshold = (floor * 3.0).max(0.0032);

    let voiced: Vec<usize> = frames
        .iter()
        .enumerate()
        .filter(|(_, level)| **level >= threshold)
        .map(|(i, _)| i)
        .collect();
    let voiced_ms = (voiced.len() * 20) as u32;
    // A single click or key press is not speech: require ~100 ms of voiced frames.
    if voiced.len() < 5 {
        return TrimResult {
            start: 0,
            end: samples.len(),
            has_speech: false,
            voiced_ms,
        };
    }
    let pad = (rate as usize * padding_ms as usize) / 1000;
    let first = voiced[0] * frame;
    let last = ((voiced[voiced.len() - 1] + 1) * frame).min(samples.len());
    TrimResult {
        start: first.saturating_sub(pad),
        end: (last + pad).min(samples.len()),
        has_speech: true,
        voiced_ms,
    }
}

/// Encode mono f32 samples as a 16-bit PCM WAV file in memory.
pub fn encode_wav(samples: &[f32], rate: u32) -> Vec<u8> {
    let data_len = (samples.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + data_len as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_len).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // mono
    out.extend_from_slice(&rate.to_le_bytes());
    out.extend_from_slice(&(rate * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_len.to_le_bytes());
    for s in samples {
        let v = (s.clamp(-1.0, 1.0) * i16::MAX as f32).round() as i16;
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

/// Bring quiet recordings up to a healthy level (peak-normalize, capped at +18 dB).
/// Whisper-family models are noticeably less accurate on very quiet input.
pub fn normalize(samples: &mut [f32]) {
    let peak = samples.iter().fold(0.0f32, |m, s| m.max(s.abs()));
    if peak < 1e-4 {
        return;
    }
    let gain = (0.89 / peak).min(8.0);
    if gain > 1.05 {
        for s in samples.iter_mut() {
            *s *= gain;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sine(freq: f32, rate: u32, secs: f32, amp: f32) -> Vec<f32> {
        let n = (rate as f32 * secs) as usize;
        (0..n)
            .map(|i| amp * (2.0 * PI * freq * i as f32 / rate as f32).sin())
            .collect()
    }

    #[test]
    fn resample_keeps_length_and_tone() {
        let input = sine(440.0, 48_000, 1.0, 0.5);
        let out = resample(&input, 48_000, 16_000);
        assert_eq!(out.len(), 16_000);
        let level = rms(&out[1000..15000]);
        assert!((level - 0.5 / 2f32.sqrt()).abs() < 0.02, "rms was {level}");
    }

    #[test]
    fn resample_removes_content_above_nyquist() {
        // 12 kHz cannot be represented at 16 kHz and must be filtered, not aliased.
        let input = sine(12_000.0, 48_000, 0.5, 0.5);
        let out = resample(&input, 48_000, 16_000);
        assert!(rms(&out[500..7500]) < 0.02);
    }

    #[test]
    fn resample_is_fast() {
        let input = sine(440.0, 48_000, 60.0, 0.5);
        let t = std::time::Instant::now();
        let out = resample(&input, 48_000, 16_000);
        assert_eq!(out.len(), 960_000);
        // Generous bound so debug builds pass too; release is ~10x faster.
        assert!(t.elapsed().as_millis() < 3_000, "took {:?}", t.elapsed());
    }

    #[test]
    fn resample_handles_44k1() {
        let input = sine(300.0, 44_100, 0.5, 0.3);
        let out = resample(&input, 44_100, 16_000);
        assert_eq!(out.len(), 8_000);
    }

    #[test]
    fn detects_speech_island_in_silence() {
        let mut clip = vec![0.0005f32; 16_000];
        clip.extend(sine(200.0, 16_000, 0.5, 0.2));
        clip.extend(vec![0.0005f32; 16_000]);
        let r = detect_speech(&clip, 16_000, 100);
        assert!(r.has_speech);
        assert!(r.start >= 16_000 - 1_700 && r.start <= 16_000);
        assert!(r.end >= 24_000 && r.end <= 24_000 + 1_700);
    }

    #[test]
    fn silence_and_clicks_are_not_speech() {
        assert!(!detect_speech(&vec![0.0004f32; 32_000], 16_000, 250).has_speech);
        let mut clip = vec![0.0f32; 32_000];
        for s in clip.iter_mut().skip(10_000).take(320) {
            *s = 0.6;
        }
        assert!(!detect_speech(&clip, 16_000, 250).has_speech);
    }

    #[test]
    fn wav_header_is_valid() {
        let wav = encode_wav(&[0.0, 1.0, -1.0], 16_000);
        assert_eq!(&wav[0..4], b"RIFF");
        assert_eq!(wav.len(), 44 + 6);
        assert_eq!(i16::from_le_bytes([wav[46], wav[47]]), i16::MAX);
    }

    #[test]
    fn normalize_boosts_quiet_audio_with_cap() {
        let mut quiet = vec![0.05f32, -0.05];
        normalize(&mut quiet);
        assert!((quiet[0] - 0.4).abs() < 1e-3); // capped at 8x
        let mut loud = vec![0.95f32];
        normalize(&mut loud);
        assert_eq!(loud[0], 0.95);
    }

    #[test]
    fn meter_is_monotonic() {
        assert_eq!(meter_level(0.0), 0.0);
        assert!(meter_level(0.01) < meter_level(0.1));
        assert_eq!(meter_level(1.0), 1.0);
    }
}
