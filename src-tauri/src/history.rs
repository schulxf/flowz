//! Local dictation history (`history.json`) and the stats shown on the home screen.

use std::collections::HashMap;
use std::path::PathBuf;

use chrono::{Datelike, Duration as ChronoDuration, Local, TimeZone};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub timestamp: i64,
    pub text: String,
    pub raw_text: String,
    pub duration_ms: u64,
    pub latency_ms: u64,
    pub app: Option<String>,
    pub app_title: Option<String>,
    pub provider: String,
    pub model: String,
    pub enhanced: bool,
    pub words: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct DayWords {
    pub day: String,
    pub words: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct AppWords {
    pub app: String,
    pub words: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub total_words: u64,
    pub total_sessions: u64,
    pub words_today: u64,
    pub words_this_week: u64,
    pub minutes_saved: f64,
    pub average_latency_ms: u64,
    pub daily: Vec<DayWords>,
    pub top_apps: Vec<AppWords>,
}

/// Typing speed used for the "time saved" estimate.
const TYPING_WPM: f64 = 40.0;

pub struct History {
    path: PathBuf,
    entries: Mutex<Vec<HistoryEntry>>,
}

impl History {
    pub fn load(path: PathBuf) -> Self {
        let entries = std::fs::read_to_string(&path)
            .ok()
            .and_then(|t| serde_json::from_str::<Vec<HistoryEntry>>(&t).ok())
            .unwrap_or_default();
        Self {
            path,
            entries: Mutex::new(entries),
        }
    }

    fn persist(&self, entries: &[HistoryEntry]) {
        let result = (|| -> anyhow::Result<()> {
            if let Some(dir) = self.path.parent() {
                std::fs::create_dir_all(dir)?;
            }
            let tmp = self.path.with_extension("json.tmp");
            std::fs::write(&tmp, serde_json::to_vec(entries)?)?;
            std::fs::rename(&tmp, &self.path)?;
            Ok(())
        })();
        if let Err(err) = result {
            log::warn!("could not save history: {err:#}");
        }
    }

    pub fn add(&self, entry: HistoryEntry, max_entries: usize) {
        let mut entries = self.entries.lock();
        entries.insert(0, entry);
        entries.truncate(max_entries.max(1));
        self.persist(&entries);
    }

    pub fn list(&self, query: &str, limit: usize, offset: usize) -> Vec<HistoryEntry> {
        let q = query.trim().to_lowercase();
        self.entries
            .lock()
            .iter()
            .filter(|e| {
                q.is_empty()
                    || e.text.to_lowercase().contains(&q)
                    || e.app.as_deref().is_some_and(|a| a.contains(&q))
                    || e.app_title
                        .as_deref()
                        .is_some_and(|t| t.to_lowercase().contains(&q))
            })
            .skip(offset)
            .take(limit.clamp(1, 500))
            .cloned()
            .collect()
    }

    pub fn delete(&self, id: &str) {
        let mut entries = self.entries.lock();
        entries.retain(|e| e.id != id);
        self.persist(&entries);
    }

    pub fn clear(&self) {
        let mut entries = self.entries.lock();
        entries.clear();
        self.persist(&entries);
    }

    pub fn stats(&self) -> Stats {
        compute_stats(&self.entries.lock(), Local::now())
    }
}

/// Import the small `history.jsonl` some v1 builds wrote ({id, created_at, text, delivery}).
pub fn import_v1_jsonl(src: &std::path::Path, dst: &std::path::Path) {
    let Ok(text) = std::fs::read_to_string(src) else {
        return;
    };
    let mut entries: Vec<HistoryEntry> = text
        .lines()
        .filter_map(|line| serde_json::from_str::<serde_json::Value>(line).ok())
        .filter_map(|v| {
            let body = v.get("text")?.as_str()?.trim().to_string();
            let ts = chrono::DateTime::parse_from_rfc3339(v.get("created_at")?.as_str()?).ok()?;
            Some(HistoryEntry {
                id: format!(
                    "v1-{}",
                    v.get("id").and_then(|i| i.as_str()).unwrap_or_default()
                ),
                timestamp: ts.timestamp_millis(),
                words: crate::text::word_count(&body),
                raw_text: body.clone(),
                text: body,
                duration_ms: 0,
                latency_ms: 0,
                app: None,
                app_title: None,
                provider: "groq".into(),
                model: String::new(),
                enhanced: false,
            })
        })
        .collect();
    if entries.is_empty() {
        return;
    }
    entries.sort_by_key(|e| std::cmp::Reverse(e.timestamp));
    let history = History {
        path: dst.to_path_buf(),
        entries: Mutex::new(Vec::new()),
    };
    history.persist(&entries);
    log::info!("imported {} v1 history entries", entries.len());
}

fn compute_stats<Tz: TimeZone>(entries: &[HistoryEntry], now: chrono::DateTime<Tz>) -> Stats
where
    Tz::Offset: Copy,
{
    let tz = now.timezone();
    let today = now.date_naive();
    let week_start = today - ChronoDuration::days(today.weekday().num_days_from_monday() as i64);
    let first_day = today - ChronoDuration::days(13);

    let mut daily: Vec<DayWords> = (0..14)
        .map(|i| DayWords {
            day: (first_day + ChronoDuration::days(i))
                .format("%Y-%m-%d")
                .to_string(),
            words: 0,
        })
        .collect();
    let mut apps: HashMap<String, u32> = HashMap::new();
    let (mut total_words, mut today_words, mut week_words) = (0u64, 0u64, 0u64);
    let (mut latency_sum, mut latency_n) = (0u64, 0u64);
    let mut speaking_ms = 0u64;

    for e in entries {
        let Some(when) = tz.timestamp_millis_opt(e.timestamp).single() else {
            continue;
        };
        let day = when.date_naive();
        total_words += e.words as u64;
        speaking_ms += e.duration_ms;
        if e.latency_ms > 0 {
            latency_sum += e.latency_ms;
            latency_n += 1;
        }
        if day == today {
            today_words += e.words as u64;
        }
        if day >= week_start {
            week_words += e.words as u64;
        }
        if day >= first_day && day <= today {
            let idx = (day - first_day).num_days() as usize;
            if let Some(slot) = daily.get_mut(idx) {
                slot.words += e.words;
            }
        }
        if let Some(app) = &e.app {
            *apps.entry(app.clone()).or_default() += e.words;
        }
    }

    let mut top_apps: Vec<AppWords> = apps
        .into_iter()
        .map(|(app, words)| AppWords { app, words })
        .collect();
    top_apps.sort_by(|a, b| b.words.cmp(&a.words).then(a.app.cmp(&b.app)));
    top_apps.truncate(5);

    let typing_minutes = total_words as f64 / TYPING_WPM;
    let speaking_minutes = speaking_ms as f64 / 60_000.0;
    Stats {
        total_words,
        total_sessions: entries.len() as u64,
        words_today: today_words,
        words_this_week: week_words,
        minutes_saved: ((typing_minutes - speaking_minutes).max(0.0) * 10.0).round() / 10.0,
        average_latency_ms: latency_sum.checked_div(latency_n).unwrap_or(0),
        daily,
        top_apps,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{FixedOffset, TimeZone};

    fn entry(ts: i64, words: u32, app: &str) -> HistoryEntry {
        HistoryEntry {
            id: ts.to_string(),
            timestamp: ts,
            text: "x".repeat(words as usize),
            raw_text: String::new(),
            duration_ms: 6_000,
            latency_ms: 400,
            app: Some(app.into()),
            app_title: None,
            provider: "groq".into(),
            model: "m".into(),
            enhanced: false,
            words,
        }
    }

    #[test]
    fn stats_bucket_by_local_day() {
        let tz = FixedOffset::west_opt(3 * 3600).unwrap();
        let now = tz.with_ymd_and_hms(2026, 12, 14, 10, 0, 0).unwrap(); // Monday
        let ms = |d: u32, h: u32| {
            tz.with_ymd_and_hms(2026, 12, d, h, 0, 0)
                .unwrap()
                .timestamp_millis()
        };
        let entries = vec![
            entry(ms(14, 9), 40, "slack.exe"),
            entry(ms(13, 23), 20, "chrome.exe"), // Sunday: last week
            entry(ms(1, 12), 10, "slack.exe"),
            entry(ms(1, 12) - 40 * 86_400_000, 999, "old.exe"),
        ];
        let s = compute_stats(&entries, now);
        assert_eq!(s.words_today, 40);
        assert_eq!(s.words_this_week, 40);
        assert_eq!(s.total_words, 1069);
        assert_eq!(s.daily.len(), 14);
        assert_eq!(s.daily[13].words, 40);
        assert_eq!(s.daily[12].words, 20);
        assert_eq!(s.daily[0].day, "2026-12-01");
        assert_eq!(s.daily[0].words, 10);
        assert_eq!(s.top_apps[0].app, "old.exe");
        assert_eq!(s.average_latency_ms, 400);
    }

    #[test]
    fn add_trims_and_searches() {
        let dir = std::env::temp_dir().join(format!("flowz-test-{}", std::process::id()));
        let h = History::load(dir.join("history.json"));
        for i in 0..5 {
            h.add(
                entry(i, 3, if i % 2 == 0 { "slack.exe" } else { "code.exe" }),
                3,
            );
        }
        assert_eq!(h.list("", 100, 0).len(), 3);
        assert_eq!(h.list("slack", 100, 0).len(), 2);
        let reloaded = History::load(dir.join("history.json"));
        assert_eq!(reloaded.list("", 100, 0).len(), 3);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn imports_v1_jsonl() {
        let dir = std::env::temp_dir().join(format!("flowz-v1-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("history.jsonl"),
            "{\"id\":\"a\",\"created_at\":\"2026-07-02T17:03:46-03:00\",\"text\":\"Olá mundo\",\"delivery\":\"paste\"}\nnot json\n",
        )
        .unwrap();
        import_v1_jsonl(&dir.join("history.jsonl"), &dir.join("history.json"));
        let h = History::load(dir.join("history.json"));
        let list = h.list("", 10, 0);
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].words, 2);
        assert_eq!(list[0].id, "v1-a");
        let _ = std::fs::remove_dir_all(dir);
    }
}
