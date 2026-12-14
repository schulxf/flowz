import { useState } from "react";
import { ArrowRight, Plus, Trash2, X } from "lucide-react";
import { useT, type I18nKey } from "../lib/i18n";
import { useStore } from "../lib/store";
import { Button, IconButton, PageHeader, Switch, TextInput } from "../components/ui";

const VOICE_COMMANDS: { say: I18nKey; result: string }[] = [
  { say: "dict.voice.newline", result: "↵" },
  { say: "dict.voice.paragraph", result: "↵↵" },
  { say: "dict.voice.period", result: "." },
  { say: "dict.voice.comma", result: "," },
  { say: "dict.voice.question", result: "?" },
  { say: "dict.voice.exclamation", result: "!" },
  { say: "dict.voice.colon", result: ":" },
];

export function DictionaryPage() {
  const t = useT();
  const { settings, update } = useStore();
  const dict = settings.dictionary;
  const [word, setWord] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const addWord = () => {
    const parts = word
      .split(/[,;\n]/)
      .map((w) => w.trim())
      .filter(Boolean);
    if (!parts.length) return;
    update((s) => {
      const seen = new Set(s.dictionary.words.map((w) => w.toLowerCase()));
      for (const p of parts) if (!seen.has(p.toLowerCase())) s.dictionary.words.push(p);
    });
    setWord("");
  };

  const addReplacement = () => {
    if (!from.trim() || !to.trim()) return;
    update((s) => {
      s.dictionary.replacements.push({ from: from.trim(), to: to.trim() });
    });
    setFrom("");
    setTo("");
  };

  return (
    <div className="page page-dictionary">
      <PageHeader title={t("dict.title")} subtitle={t("dict.subtitle")} />

      <h2 className="group-title">{t("dict.words.title")}</h2>
      <div className="group group-pad">
        <p className="row-desc">{t("dict.words.body")}</p>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            addWord();
          }}
        >
          <TextInput
            placeholder={t("dict.words.placeholder")}
            value={word}
            onChange={(e) => setWord(e.target.value)}
            aria-label={t("dict.words.placeholder")}
          />
          <Button type="submit" icon={<Plus size={15} />} disabled={!word.trim()}>
            {t("dict.words.add")}
          </Button>
        </form>
        {dict.words.length === 0 ? (
          <p className="muted-sm">{t("dict.words.empty")}</p>
        ) : (
          <ul className="chips">
            {dict.words.map((w) => (
              <li key={w} className="chip">
                <span>{w}</span>
                <button
                  className="chip-x"
                  aria-label={t("dict.words.remove", { w })}
                  onClick={() =>
                    update((s) => {
                      s.dictionary.words = s.dictionary.words.filter((x) => x !== w);
                    })
                  }
                >
                  <X size={12} strokeWidth={2.4} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <h2 className="group-title">{t("dict.repl.title")}</h2>
      <div className="group">
        <p className="row-desc group-pad-top">{t("dict.repl.body")}</p>
        <div className="repl-table" role="table">
          <div className="repl-head" role="row">
            <span role="columnheader">{t("dict.repl.from")}</span>
            <span />
            <span role="columnheader">{t("dict.repl.to")}</span>
            <span />
          </div>
          {dict.replacements.map((r, i) => (
            <div className="repl-row" role="row" key={i}>
              <TextInput
                value={r.from}
                aria-label={t("dict.repl.from")}
                onChange={(e) =>
                  update((s) => {
                    s.dictionary.replacements[i].from = e.target.value;
                  })
                }
              />
              <ArrowRight size={15} className="repl-arrow" aria-hidden="true" />
              <TextInput
                value={r.to}
                aria-label={t("dict.repl.to")}
                onChange={(e) =>
                  update((s) => {
                    s.dictionary.replacements[i].to = e.target.value;
                  })
                }
              />
              <IconButton
                label={t("history.delete")}
                className="is-danger"
                onClick={() =>
                  update((s) => {
                    s.dictionary.replacements.splice(i, 1);
                  })
                }
              >
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
          <form
            className="repl-row repl-new"
            onSubmit={(e) => {
              e.preventDefault();
              addReplacement();
            }}
          >
            <TextInput placeholder={t("dict.repl.from")} value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t("dict.repl.from")} />
            <ArrowRight size={15} className="repl-arrow" aria-hidden="true" />
            <TextInput placeholder={t("dict.repl.to")} value={to} onChange={(e) => setTo(e.target.value)} aria-label={t("dict.repl.to")} />
            <IconButton label={t("dict.repl.add")} type="submit" disabled={!from.trim() || !to.trim()}>
              <Plus size={16} />
            </IconButton>
          </form>
        </div>
      </div>

      <h2 className="group-title">{t("dict.voice.title")}</h2>
      <div className="group">
        <div className="row">
          <div className="row-text">
            <div className="row-label">{t("dict.voice.toggle")}</div>
            <div className="row-desc">{t("dict.voice.body")}</div>
          </div>
          <div className="row-control">
            <Switch
              label={t("dict.voice.title")}
              checked={dict.voiceCommands}
              onChange={(v) =>
                update((s) => {
                  s.dictionary.voiceCommands = v;
                })
              }
            />
          </div>
        </div>
        <ul className={`voice-list ${dict.voiceCommands ? "" : "is-off"}`}>
          {VOICE_COMMANDS.map((c) => (
            <li key={c.say}>
              <span className="voice-say">“{t(c.say)}”</span>
              <span className="voice-result">{c.result}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
