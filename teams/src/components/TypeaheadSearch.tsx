import {
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Field,
  Input,
  makeStyles,
  mergeClasses,
  MessageBar,
  MessageBarBody,
  shorthands,
  Spinner,
  tokens,
} from "@fluentui/react-components";
import {
  CheckmarkCircleRegular,
  DatabaseRegular,
  SearchRegular,
  SendRegular,
  SparkleRegular,
} from "@fluentui/react-icons";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import catalog from "../data/catalog.json";
import {
  MockTypeahead,
  buildOptions,
  type RankMode,
  type Suggestion,
} from "../lib/typeahead";

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("12px"),
  },
  inputRow: {
    display: "flex",
    ...shorthands.gap("8px"),
    alignItems: "flex-end",
  },
  inputGrow: {
    flexGrow: 1,
  },
  menuWrap: {
    position: "relative",
    zIndex: 2,
  },
  menu: {
    listStyleType: "none",
    margin: 0,
    padding: 0,
    maxHeight: "340px",
    overflowY: "auto",
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke1),
    ...shorthands.borderRadius(tokens.borderRadiusMedium),
    boxShadow: tokens.shadow16,
  },
  item: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("4px"),
    ...shorthands.padding("10px", "14px"),
    cursor: "pointer",
    ...shorthands.borderBottom("1px", "solid", tokens.colorNeutralStroke2),
    ":last-child": {
      borderBottomWidth: 0,
    },
    ":hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
  },
  itemActive: {
    backgroundColor: tokens.colorBrandBackground2,
    ":hover": {
      backgroundColor: tokens.colorBrandBackground2Hover,
    },
  },
  itemFree: {
    backgroundColor: tokens.colorNeutralBackground3,
    borderLeftWidth: "3px",
    borderLeftStyle: "solid",
    borderLeftColor: tokens.colorBrandForeground1,
  },
  itemRow: {
    display: "flex",
    alignItems: "flex-start",
    ...shorthands.gap("10px"),
  },
  itemIcon: {
    marginTop: "2px",
    color: tokens.colorBrandForeground1,
    fontSize: "18px",
  },
  meta: {
    display: "flex",
    ...shorthands.gap("10px"),
    flexWrap: "wrap",
    color: tokens.colorNeutralForeground3,
  },
  result: {
    ...shorthands.padding("14px", "16px"),
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke1),
    ...shorthands.borderRadius(tokens.borderRadiusLarge),
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("10px"),
    boxShadow: tokens.shadow4,
  },
  resultHead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    ...shorthands.gap("8px"),
  },
  code: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase400,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    ...shorthands.padding("12px", "14px"),
    backgroundColor: tokens.colorNeutralBackground3,
    ...shorthands.borderRadius(tokens.borderRadiusMedium),
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    color: tokens.colorNeutralForeground1,
  },
  pill: {
    display: "inline-flex",
    alignItems: "center",
    ...shorthands.gap("4px"),
    ...shorthands.padding("2px", "8px"),
    ...shorthands.borderRadius(tokens.borderRadiusCircular),
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
  },
});

export interface CommitPayload {
  question: string;
  source: "free" | "catalog";
  mode: RankMode;
  saved?: boolean;
}

interface Props {
  mode: RankMode;
  autoSave?: boolean;
  onCommit: (payload: CommitPayload) => void;
  lastCommit?: CommitPayload | null;
}

export function TypeaheadSearch({
  mode,
  autoSave = true,
  onCommit,
  lastCommit,
}: Props) {
  const styles = useStyles();
  const listId = useId();
  const engine = useMemo(() => new MockTypeahead(catalog as string[]), []);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const debounceRef = useRef<number | null>(null);
  const suggestSeqRef = useRef(0);
  const [options, setOptions] = useState<Suggestion[]>([]);

  const runSuggest = useCallback(
    (q: string) => {
      const seq = ++suggestSeqRef.current;
      setBusy(true);
      const next = buildOptions(engine, q, { k: 8, mode });
      if (seq !== suggestSeqRef.current) return;
      setOptions(next);
      setBusy(false);
      setActive(0);
    },
    [engine, mode],
  );

  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    if (!query.trim()) {
      suggestSeqRef.current++;
      setOptions([]);
      setBusy(false);
      setOpen(false);
      return;
    }
    debounceRef.current = window.setTimeout(() => {
      runSuggest(query);
      setOpen(true);
    }, 120);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [query, runSuggest]);

  const finish = (s: Suggestion) => {
    setQuery(s.text);
    setOpen(false);
    onCommit({
      question: s.text,
      source: s.source,
      mode,
      saved: s.source === "free" ? autoSave : false,
    });
  };

  const commitTyped = () => {
    const q = query.trim();
    if (!q) return;
    const exact = engine.hasExact(q);
    onCommit({
      question: exact ?? q,
      source: exact ? "catalog" : "free",
      mode,
      saved: !exact && autoSave,
    });
    setOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open || !options.length) {
      if (e.key === "Enter") {
        e.preventDefault();
        commitTyped();
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      finish(options[active] ?? options[0]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className={styles.root}>
      <div className={styles.inputRow}>
        <Field
          className={styles.inputGrow}
          label="Ihre Frage"
          hint="Enter wählt die markierte Zeile — Zeile 1 ist immer Ihre freie Formulierung, falls neu."
        >
          <Input
            contentBefore={<SearchRegular />}
            contentAfter={busy ? <Spinner size="tiny" /> : undefined}
            appearance="filled-darker"
            size="large"
            placeholder="Nachricht eingeben oder Frage stellen…"
            value={query}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              open && options.length ? `${listId}-opt-${active}` : undefined
            }
            onChange={(_, d) => setQuery(d.value)}
            onKeyDown={onKeyDown}
            onFocus={() => query.trim() && setOpen(true)}
          />
        </Field>
        <Button
          appearance="primary"
          size="large"
          icon={<SendRegular />}
          disabled={!query.trim()}
          onClick={commitTyped}
        >
          Senden
        </Button>
      </div>

      {open && options.length > 0 && (
        <div className={styles.menuWrap}>
          <ul id={listId} className={styles.menu} role="listbox">
            {options.map((opt, idx) => {
              const isFree = opt.source === "free";
              return (
                <li
                  key={`${opt.source}-${opt.text}`}
                  id={`${listId}-opt-${idx}`}
                  role="option"
                  aria-selected={idx === active}
                  className={mergeClasses(
                    styles.item,
                    idx === active && styles.itemActive,
                    isFree && styles.itemFree,
                  )}
                  onMouseEnter={() => setActive(idx)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => finish(opt)}
                >
                  <div className={styles.itemRow}>
                    <span className={styles.itemIcon}>
                      {isFree ? <SparkleRegular /> : <DatabaseRegular />}
                    </span>
                    <div>
                      <Body1Strong>
                        {isFree
                          ? `Als freie Frage senden: ${opt.text}`
                          : opt.text}
                      </Body1Strong>
                      <div className={styles.meta}>
                        <Caption1>
                          {isFree
                            ? "Wird exakt so an NL2SQL übergeben"
                            : `Katalog · Relevanz ${opt.score.toFixed(2)}`}
                        </Caption1>
                        {!isFree && (
                          <Caption1>
                            lex {opt.lexical.toFixed(2)} · sem*{" "}
                            {opt.semantic.toFixed(2)}
                          </Caption1>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {lastCommit && (
        <div className={styles.result}>
          <div className={styles.resultHead}>
            <Body1Strong>
              <CheckmarkCircleRegular /> An NL2SQL übermittelt
            </Body1Strong>
            <span className={styles.pill}>
              {lastCommit.source === "free" ? "Freie Eingabe" : "Katalog"}
            </span>
          </div>
          <div className={styles.code}>{lastCommit.question}</div>
          {lastCommit.source === "free" && lastCommit.saved && (
            <MessageBar intent="success" icon={<CheckmarkCircleRegular />}>
              <MessageBarBody>
                Mock: Frage würde in den Katalog aufgenommen (wie Auto-Save in der
                Python-App).
              </MessageBarBody>
            </MessageBar>
          )}
          {lastCommit.source === "free" && !lastCommit.saved && (
            <Caption1>
              Auto-Save aus — nur Übermittlung, kein Katalog-Eintrag.
            </Caption1>
          )}
          <Body1>
            {lastCommit.source === "catalog"
              ? "Bekannte Katalogfrage — Backend mappt auf SQL-Template / Semantic Layer."
              : "Neue Formulierung — wird nicht durch ähnliche Katalogtreffer ersetzt."}
          </Body1>
        </div>
      )}
    </div>
  );
}
