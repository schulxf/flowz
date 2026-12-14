//! Text post-processing that runs locally after transcription.

use regex::{Regex, RegexBuilder};
use std::sync::LazyLock;

use crate::settings::Replacement;

/// Phrases Whisper-family models invent on silence or noise (subtitle credits
/// learned from training data). These are never real dictation.
static CREDIT_HALLUCINATIONS: LazyLock<Regex> = LazyLock::new(|| {
    RegexBuilder::new(
        r"amara\.org|legendas? (pela|por) comunidade|legendado por|subtitles? by|transcri(bed|ption) by|\bsubscribe\b|inscreva-se no canal|www\.\w+\.com",
    )
    .case_insensitive(true)
    .build()
    .unwrap()
});

/// Short sign-offs that are hallucinated on near-silence; kept when clearly spoken.
const SHORT_HALLUCINATIONS: &[&str] = &[
    "obrigado",
    "obrigada",
    "obrigado por assistir",
    "tchau",
    "valeu",
    "thank you",
    "thanks for watching",
    "thanks",
    "you",
    "bye",
    "gracias",
    "...",
    ".",
];

pub fn is_hallucination(text: &str, voiced_ms: u32) -> bool {
    let t = text.trim();
    if t.is_empty() {
        return true;
    }
    if CREDIT_HALLUCINATIONS.is_match(t) && t.split_whitespace().count() <= 12 {
        return true;
    }
    let normalized: String = t
        .trim_matches(|c: char| c.is_ascii_punctuation() || c.is_whitespace() || c == '…')
        .to_lowercase();
    voiced_ms < 700 && SHORT_HALLUCINATIONS.contains(&normalized.as_str())
}

static PARAGRAPH: LazyLock<Regex> = LazyLock::new(|| {
    RegexBuilder::new(r"[,;:]?\s*\b(novo par[aá]grafo|new paragraph)\b[,.;:!]?\s*")
        .case_insensitive(true)
        .build()
        .unwrap()
});
static NEWLINE: LazyLock<Regex> = LazyLock::new(|| {
    RegexBuilder::new(
        r"[,;:]?\s*\b(nova linha|pr[oó]xima linha|quebra de linha|new line|next line)\b[,.;:!]?\s*",
    )
    .case_insensitive(true)
    .build()
    .unwrap()
});

/// "Olá nova linha tudo bem" -> "Olá\nTudo bem".
pub fn apply_voice_commands(text: &str) -> String {
    let t = PARAGRAPH.replace_all(text, "\n\n");
    let t = NEWLINE.replace_all(&t, "\n");
    capitalize_after_breaks(t.trim_matches(' '))
}

fn capitalize_after_breaks(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut upper_next = false;
    for c in text.chars() {
        if c == '\n' {
            upper_next = true;
            out.push(c);
        } else if upper_next && c.is_alphabetic() {
            out.extend(c.to_uppercase());
            upper_next = false;
        } else {
            if !c.is_whitespace() {
                upper_next = false;
            }
            out.push(c);
        }
    }
    out
}

static TRAILING_WS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[ \t]+\n").unwrap());

/// Drop Markdown-style "two spaces + newline" and stray spaces before line breaks.
pub fn tidy_line_breaks(text: &str) -> String {
    TRAILING_WS.replace_all(text.trim(), "\n").into_owned()
}

/// Whole-word, case-insensitive replacements from the user's dictionary.
pub fn apply_replacements(text: &str, replacements: &[Replacement]) -> String {
    let mut out = text.to_string();
    for r in replacements {
        let from = r.from.trim();
        if from.is_empty() {
            continue;
        }
        // Word boundaries only on sides that start/end with a word character, so
        // entries like "c++" or ".net" still match.
        let is_word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_');
        let left = if is_word(from.chars().next()) {
            r"\b"
        } else {
            ""
        };
        let right = if is_word(from.chars().last()) {
            r"\b"
        } else {
            ""
        };
        let pattern = format!("(?i){left}{}{right}", regex::escape(from));
        if let Ok(re) = Regex::new(&pattern) {
            out = re
                .replace_all(&out, regex::NoExpand(r.to.as_str()))
                .into_owned();
        }
    }
    out
}

pub fn with_trailing_space(text: &str) -> String {
    match text.chars().last() {
        Some('.' | '!' | '?' | ',' | ';' | ':' | '…') => format!("{text} "),
        _ => text.to_string(),
    }
}

pub fn word_count(text: &str) -> u32 {
    text.split_whitespace()
        .filter(|w| w.chars().any(|c| c.is_alphanumeric()))
        .count() as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_hallucinations() {
        assert!(is_hallucination("Legendas pela comunidade Amara.org", 3000));
        assert!(is_hallucination(" Obrigado. ", 200));
        assert!(!is_hallucination("Obrigado.", 1500));
        assert!(!is_hallucination(
            "Obrigado pela reunião de hoje, até amanhã.",
            300
        ));
        assert!(is_hallucination("", 5000));
    }

    #[test]
    fn voice_commands() {
        assert_eq!(
            apply_voice_commands("Oi, nova linha. tudo bem?"),
            "Oi\nTudo bem?"
        );
        assert_eq!(
            apply_voice_commands("Primeiro. Novo parágrafo. segundo"),
            "Primeiro.\n\nSegundo"
        );
        assert_eq!(
            apply_voice_commands("com o time. Nova linha. Me avisem"),
            "com o time.\nMe avisem"
        );
        assert_eq!(apply_voice_commands("Hello new line world"), "Hello\nWorld");
        assert_eq!(
            apply_voice_commands("sem comandos aqui"),
            "sem comandos aqui"
        );
    }

    #[test]
    fn replacements_are_whole_word_and_case_insensitive() {
        let reps = vec![
            Replacement {
                from: "flows".into(),
                to: "Flowz".into(),
            },
            Replacement {
                from: "mercurio cripto".into(),
                to: "Mercurius Crypto".into(),
            },
        ];
        assert_eq!(
            apply_replacements("Abri o Flows hoje", &reps),
            "Abri o Flowz hoje"
        );
        assert_eq!(
            apply_replacements("overflows ficam", &reps),
            "overflows ficam"
        );
        assert_eq!(
            apply_replacements("na Mercurio Cripto.", &reps),
            "na Mercurius Crypto."
        );
        assert_eq!(apply_replacements("flows flows", &reps), "Flowz Flowz");
    }

    #[test]
    fn tidies_line_breaks() {
        assert_eq!(tidy_line_breaks("a.  \nb \n\nc "), "a.\nb\n\nc");
    }

    #[test]
    fn trailing_space_only_after_punctuation() {
        assert_eq!(with_trailing_space("Olá."), "Olá. ");
        assert_eq!(with_trailing_space("Olá"), "Olá");
    }

    #[test]
    fn counts_words() {
        assert_eq!(word_count("Olá, tudo bem? — sim"), 4);
    }
}
