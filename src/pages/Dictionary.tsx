import { useState } from "react";
import { ArrowRight, Plus, Trash2, X } from "lucide-react";
import { useT, type I18nKey } from "../lib/i18n";
import { useStore } from "../lib/store";
import { Button, Switch } from "../components/ui";

const COMMANDS: { say: I18nKey; does: I18nKey }[] = [
  { say: "dict.cmd.newline", does: "dict.cmd.newline.does" },
  { say: "dict.cmd.paragraph", does: "dict.cmd.paragraph.does" },
  { say: "dict.cmd.en", does: "dict.cmd.en.does" },
];

export function DictionaryPage() {
  const t = useT();
  const { settings, update } = useStore();
  const dict = settings.dictionary;
  const [word, setWord] = useState("");
  const [wordMsg, setWordMsg] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [subMsg, setSubMsg] = useState("");

  const addWord = () => {
    const parts = word
      .split(/[,;\n]/)
      .map((w) => w.trim())
      .filter(Boolean);
    if (!parts.length) {
      setWordMsg(t("dict.words.needText"));
      return;
    }
    const existing = new Set(dict.words.map((w) => w.toLowerCase()));
    const added = parts.filter((p) => !existing.has(p.toLowerCase()));
    if (!added.length) {
      setWordMsg(t("dict.words.dupe", { w: parts[0] }));
      return;
    }
    update((s) => {
      for (const p of added) s.dictionary.words.push(p);
    });
    setFresh(added[added.length - 1]);
    setWord("");
    setWordMsg("");
  };

  const addSub = () => {
    if (!from.trim() || !to.trim()) {
      setSubMsg(t("dict.subs.needBoth"));
      return;
    }
    update((s) => void s.dictionary.replacements.push({ from: from.trim(), to: to.trim() }));
    setFrom("");
    setTo("");
    setSubMsg("");
  };

  return (
    <div className="page is-entering">
      <header className="page-head">
        <div>
          <h1 className="page-title">{t("dict.title")}</h1>
          <p className="page-sub">{t("dict.sub")}</p>
        </div>
      </header>

      <section className="dict-sec" aria-labelledby="words-title">
        <div>
          <h2 id="words-title">{t("dict.words")}</h2>
          <p className="set-desc">{t("dict.words.desc")}</p>
        </div>
        <div>
          {dict.words.length > 0 ? (
            <ul className="chips">
              {dict.words.map((w) => (
                <li key={w} className={`chip ${fresh === w ? "is-new" : ""}`}>
                  <span>{w}</span>
                  <button
                    className="chip-x"
                    aria-label={t("dict.words.remove", { w })}
                    onClick={() => update((s) => void (s.dictionary.words = s.dictionary.words.filter((x) => x !== w)))}
                  >
                    <X className="ic" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dim">{t("dict.words.empty")}</p>
          )}
          <form
            className="add-row"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              addWord();
            }}
          >
            <label className="sr-only" htmlFor="word-in">
              {t("dict.words.placeholder")}
            </label>
            <input
              id="word-in"
              className="field"
              placeholder={t("dict.words.placeholder")}
              value={word}
              autoComplete="off"
              onChange={(e) => {
                setWord(e.target.value);
                setWordMsg("");
              }}
            />
            <Button type="submit" variant="lit" icon={<Plus className="ic" />}>
              {t("common.add")}
            </Button>
          </form>
          <p className={`msg ${wordMsg ? "is-bad" : ""}`} role="status">
            {wordMsg}
          </p>
        </div>
      </section>

      <section className="dict-sec" aria-labelledby="subs-title">
        <div>
          <h2 id="subs-title">{t("dict.subs")}</h2>
          <p className="set-desc">{t("dict.subs.desc")}</p>
        </div>
        <div>
          {dict.replacements.length > 0 && (
            <ul className="subs">
              {dict.replacements.map((r, i) => (
                <li className="sub-row" key={i}>
                  <input
                    className="field is-from"
                    value={r.from}
                    aria-label={t("dict.subs.from")}
                    onChange={(e) => update((s) => void (s.dictionary.replacements[i].from = e.target.value))}
                  />
                  <ArrowRight className="ic sub-arrow" aria-hidden="true" />
                  <input
                    className="field"
                    value={r.to}
                    aria-label={t("dict.subs.to")}
                    onChange={(e) => update((s) => void (s.dictionary.replacements[i].to = e.target.value))}
                  />
                  <button
                    className="chip-x"
                    aria-label={t("dict.subs.remove", { w: r.from })}
                    onClick={() => update((s) => void s.dictionary.replacements.splice(i, 1))}
                  >
                    <Trash2 className="ic" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="sub-add"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              addSub();
            }}
          >
            <input
              className="field"
              placeholder={t("dict.subs.fromPh")}
              aria-label={t("dict.subs.from")}
              value={from}
              autoComplete="off"
              onChange={(e) => setFrom(e.target.value)}
            />
            <ArrowRight className="ic sub-arrow" aria-hidden="true" />
            <input
              className="field"
              placeholder={t("dict.subs.toPh")}
              aria-label={t("dict.subs.to")}
              value={to}
              autoComplete="off"
              onChange={(e) => setTo(e.target.value)}
            />
            <Button type="submit" variant="lit" icon={<Plus className="ic" />}>
              {t("common.add")}
            </Button>
          </form>
          <p className={`msg ${subMsg ? "is-bad" : ""}`} role="status">
            {subMsg}
          </p>
        </div>
      </section>

      <section className="dict-sec" aria-labelledby="cmds-title">
        <div>
          <h2 id="cmds-title">{t("dict.cmds")}</h2>
          <p className="set-desc">{t("dict.cmds.desc")}</p>
        </div>
        <div>
          <div className="cmd-head">
            <span className="set-label">{t("dict.cmds.use")}</span>
            <Switch label={t("dict.cmds.use")} checked={dict.voiceCommands} onChange={(v) => update((s) => void (s.dictionary.voiceCommands = v))} />
          </div>
          <ul className={`cmds ${dict.voiceCommands ? "" : "is-dim"}`}>
            {COMMANDS.map((c) => (
              <li key={c.say} className="cmd">
                <span className="cmd-say">{t(c.say)}</span>
                <ArrowRight className="ic sub-arrow" aria-hidden="true" />
                <span>{t(c.does)}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
