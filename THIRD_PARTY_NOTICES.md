# Third-Party Notices

Flowz is built with open-source software, including:

- [Tauri](https://tauri.app) (MIT / Apache-2.0)
- [cpal](https://github.com/RustAudio/cpal) for native microphone capture (Apache-2.0)
- [reqwest](https://github.com/seanmonstar/reqwest) and [rustls](https://github.com/rustls/rustls) for HTTPS (MIT / Apache-2.0 / ISC)
- [windows-rs](https://github.com/microsoft/windows-rs) for Win32 APIs (MIT / Apache-2.0)
- [keyring-rs](https://github.com/hwchen/keyring-rs) for Windows Credential Manager storage (MIT / Apache-2.0)
- [React](https://react.dev) (MIT) and [Lucide](https://lucide.dev) icons (ISC)

Flowz v2 no longer bundles FFmpeg. Full dependency license texts can be listed with
`cargo about` (Rust) and `pnpm licenses list` (JavaScript).
