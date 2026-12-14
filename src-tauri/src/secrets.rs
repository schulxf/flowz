//! API keys live in the Windows Credential Manager, never in plain JSON on disk.

use std::collections::HashMap;

use parking_lot::Mutex;
use serde::Serialize;

use crate::settings::TranscriptionProvider;

const SERVICE: &str = "Flowz";

#[derive(Debug, Clone, Default, Serialize)]
pub struct SecretStatus {
    pub groq: Option<String>,
    pub openai: Option<String>,
    pub deepgram: Option<String>,
    pub custom: Option<String>,
}

/// Small cache in front of the credential store: reading Credential Manager on
/// every dictation costs a few milliseconds we would rather not spend.
#[derive(Default)]
pub struct Secrets {
    cache: Mutex<HashMap<TranscriptionProvider, Option<String>>>,
}

impl Secrets {
    fn entry(provider: TranscriptionProvider) -> keyring::Result<keyring::Entry> {
        keyring::Entry::new(SERVICE, &format!("api-key:{}", provider.id()))
    }

    pub fn get(&self, provider: TranscriptionProvider) -> Option<String> {
        if let Some(cached) = self.cache.lock().get(&provider) {
            return cached.clone();
        }
        let value = Self::entry(provider)
            .and_then(|e| e.get_password())
            .ok()
            .map(|k| k.trim().to_string())
            .filter(|k| !k.is_empty());
        self.cache.lock().insert(provider, value.clone());
        value
    }

    pub fn set(&self, provider: TranscriptionProvider, key: &str) -> anyhow::Result<()> {
        let key = key.trim();
        anyhow::ensure!(!key.is_empty(), "empty key");
        Self::entry(provider)?.set_password(key)?;
        self.cache.lock().insert(provider, Some(key.to_string()));
        Ok(())
    }

    pub fn delete(&self, provider: TranscriptionProvider) -> anyhow::Result<()> {
        match Self::entry(provider)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => {}
            Err(err) => return Err(err.into()),
        }
        self.cache.lock().insert(provider, None);
        Ok(())
    }

    pub fn status(&self) -> SecretStatus {
        let hint = |p| self.get(p).map(|k| mask(&k));
        SecretStatus {
            groq: hint(TranscriptionProvider::Groq),
            openai: hint(TranscriptionProvider::Openai),
            deepgram: hint(TranscriptionProvider::Deepgram),
            custom: hint(TranscriptionProvider::Custom),
        }
    }
}

/// "gsk_abcdef123456" -> "gsk_…3456"
pub fn mask(key: &str) -> String {
    let chars: Vec<char> = key.chars().collect();
    if chars.len() <= 8 {
        return "••••".into();
    }
    let prefix: String = match key.find('_') {
        Some(i) if i <= 6 => key[..=i].to_string(),
        _ => chars[..3].iter().collect(),
    };
    let suffix: String = chars[chars.len() - 4..].iter().collect();
    format!("{prefix}…{suffix}")
}

#[cfg(test)]
mod tests {
    use super::mask;

    #[test]
    fn masks_keys() {
        assert_eq!(mask("gsk_abcdefghijkl1234"), "gsk_…1234");
        assert_eq!(mask("sk-proj-abcdefghijkl9876"), "sk-…9876");
        assert_eq!(mask("short"), "••••");
    }
}
