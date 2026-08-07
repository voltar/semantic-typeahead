import {
  Badge,
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Card,
  Divider,
  Dropdown,
  Label,
  makeStyles,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Option,
  shorthands,
  Subtitle2,
  Switch,
  tokens,
  Toolbar,
  ToolbarButton,
  ToolbarDivider,
  Tooltip,
} from "@fluentui/react-components";
import {
  ArrowClockwiseRegular,
  DatabaseRegular,
  LibraryRegular,
  DocumentBulletListRegular,
  FlashRegular,
  InfoRegular,
  QuestionCircleRegular,
  SettingsRegular,
  ShieldTaskRegular,
} from "@fluentui/react-icons";
import { useMemo, useState } from "react";
import type { HostInfo } from "../lib/teams";
import type { RankMode } from "../lib/typeahead";
import { TypeaheadSearch, type CommitPayload } from "./TypeaheadSearch";

const useStyles = makeStyles({
  page: {
    boxSizing: "border-box",
    ...shorthands.padding("20px", "28px", "28px"),
    maxWidth: "960px",
    width: "100%",
    marginLeft: "auto",
    marginRight: "auto",
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("16px"),
    color: tokens.colorNeutralForeground1,
  },
  hero: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    ...shorthands.gap("12px"),
  },
  heroText: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("6px"),
    maxWidth: "560px",
    color: tokens.colorNeutralForeground1,
  },
  kicker: {
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase200,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
  },
  pageTitle: {
    margin: 0,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeHero700,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightHero700,
    // Fallback falls Theme-Token blass wirkt
    WebkitTextFillColor: "currentColor",
    opacity: 1,
  },
  pageSubtitle: {
    color: tokens.colorNeutralForeground2,
    margin: 0,
  },
  badgeRow: {
    display: "flex",
    flexWrap: "wrap",
    ...shorthands.gap("8px"),
    alignItems: "center",
  },
  commandCard: {
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke1),
    ...shorthands.borderRadius(tokens.borderRadiusLarge),
    boxShadow: tokens.shadow2,
    overflow: "hidden",
  },
  commandBar: {
    ...shorthands.padding("4px", "8px"),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  panel: {
    ...shorthands.padding("16px", "18px", "18px"),
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("14px"),
  },
  settingsRow: {
    display: "flex",
    flexWrap: "wrap",
    ...shorthands.gap("20px"),
    alignItems: "flex-end",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("4px"),
    minWidth: "200px",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "1fr",
    ...shorthands.gap("16px"),
    "@media (min-width: 840px)": {
      gridTemplateColumns: "1fr 280px",
      alignItems: "start",
    },
  },
  sideCard: {
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke1),
    ...shorthands.borderRadius(tokens.borderRadiusLarge),
    ...shorthands.padding("14px", "16px"),
    display: "flex",
    flexDirection: "column",
    ...shorthands.gap("10px"),
    boxShadow: tokens.shadow2,
  },
  sideItem: {
    display: "flex",
    ...shorthands.gap("10px"),
    alignItems: "flex-start",
  },
  iconBox: {
    width: "32px",
    height: "32px",
    minWidth: "32px",
    ...shorthands.borderRadius(tokens.borderRadiusMedium),
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  footerNote: {
    color: tokens.colorNeutralForeground3,
    display: "flex",
    flexWrap: "wrap",
    ...shorthands.gap("8px"),
    alignItems: "center",
  },
});

interface Props {
  host: HostInfo;
  showChrome: boolean;
}

export function AppShell({ host, showChrome }: Props) {
  const styles = useStyles();
  const [mode, setMode] = useState<RankMode>("balanced");
  const [autoSave, setAutoSave] = useState(true);
  const [last, setLast] = useState<CommitPayload | null>(null);

  const envLabel = useMemo(() => {
    if (host.kind === "teams") return "Microsoft Teams";
    return showChrome ? "Browser · Teams-Chrome-Mock" : "Browser · bare";
  }, [host.kind, showChrome]);

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroText}>
          <span className={styles.kicker}>Microsoft 365 · Contoso IT</span>
          <h1 className={styles.pageTitle}>Semantic Type-Ahead</h1>
          <Body1 className={styles.pageSubtitle}>
            Stellen Sie eine Frage in natürlicher Sprache. Vorschläge kommen aus dem
            NL2SQL-Katalog — freie Formulierungen werden nicht durch ähnliche Treffer
            überschrieben.
          </Body1>
        </div>
        <div className={styles.badgeRow}>
          <Badge appearance="filled" color="brand">
            {envLabel}
          </Badge>
          <Badge appearance="tint" color="success" icon={<ShieldTaskRegular />}>
            Personal Tab
          </Badge>
          <Badge appearance="outline">{host.locale}</Badge>
        </div>
      </div>

      {host.kind !== "teams" && showChrome && (
        <MessageBar intent="info" icon={<InfoRegular />}>
          <MessageBarBody>
            <MessageBarTitle>Demo-Modus</MessageBarTitle>
            Der äußere Teams-Rahmen ist gemockt. In der echten Integration (
            <code>host.kind === &quot;teams&quot;</code>) entfällt er vollständig — nur
            dieser Tab-Inhalt bleibt.
          </MessageBarBody>
        </MessageBar>
      )}

      <Card className={styles.commandCard}>
        <Toolbar className={styles.commandBar} aria-label="Befehlsleiste" size="small">
          <ToolbarButton
            appearance="primary"
            icon={<FlashRegular />}
            disabled={!last}
          >
            An NL2SQL senden
          </ToolbarButton>
          <ToolbarButton icon={<ArrowClockwiseRegular />}>Aktualisieren</ToolbarButton>
          <ToolbarButton icon={<DocumentBulletListRegular />}>Verlauf</ToolbarButton>
          <ToolbarDivider />
          <ToolbarButton icon={<DatabaseRegular />}>Katalog</ToolbarButton>
          <ToolbarButton icon={<SettingsRegular />}>Einstellungen</ToolbarButton>
          <ToolbarDivider />
          <Tooltip content="Hilfe (Mock)" relationship="label">
            <ToolbarButton icon={<QuestionCircleRegular />} />
          </Tooltip>
        </Toolbar>
        <Divider />
        <div className={styles.panel}>
          <div className={styles.settingsRow}>
            <div className={styles.field}>
              <Label htmlFor="mode" weight="semibold">
                Ranking-Modus
              </Label>
              <Dropdown
                id="mode"
                value={mode === "balanced" ? "Balanced (empfohlen)" : "Semantic First"}
                selectedOptions={[mode]}
                onOptionSelect={(_, d) => {
                  const v = d.optionValue as RankMode;
                  if (v === "balanced" || v === "semantic_first") setMode(v);
                }}
              >
                <Option value="balanced" text="Balanced (empfohlen)">
                  Balanced (empfohlen)
                </Option>
                <Option value="semantic_first" text="Semantic First">
                  Semantic First
                </Option>
              </Dropdown>
            </div>
            <Switch
              label="Neue Fragen in Katalog übernehmen"
              checked={autoSave}
              onChange={(_, d) => setAutoSave(!!d.checked)}
            />
            <Caption1 style={{ color: tokens.colorNeutralForeground3, maxWidth: 220 }}>
              Entspricht der Python-App-Option „Freie Fragen auto speichern“.
            </Caption1>
          </div>

          <Divider />

          <div className={styles.grid}>
            <div>
              <Subtitle2 style={{ marginBottom: 8 }}>Neue Abfrage</Subtitle2>
              <TypeaheadSearch
                mode={mode}
                autoSave={autoSave}
                onCommit={setLast}
                lastCommit={last}
              />
            </div>

            <aside className={styles.sideCard}>
              <Body1Strong>Arbeitsbereich</Body1Strong>
              <div className={styles.sideItem}>
                <div className={styles.iconBox}>
                  <LibraryRegular />
                </div>
                <div>
                  <Body1Strong style={{ fontSize: 13 }}>Katalog</Body1Strong>
                  <Caption1>~150 Sample-Fragen im Bundle</Caption1>
                </div>
              </div>
              <div className={styles.sideItem}>
                <div className={styles.iconBox}>
                  <FlashRegular />
                </div>
                <div>
                  <Body1Strong style={{ fontSize: 13 }}>Engine</Body1Strong>
                  <Caption1>
                    Browser-Mock (Fuzzy). Produktion: Python SemanticTypeahead API.
                  </Caption1>
                </div>
              </div>
              <div className={styles.sideItem}>
                <div className={styles.iconBox}>
                  <ShieldTaskRegular />
                </div>
                <div>
                  <Body1Strong style={{ fontSize: 13 }}>Frei vs. Katalog</Body1Strong>
                  <Caption1>
                    Erste Vorschlagszeile = exakt Ihre Eingabe an NL2SQL.
                  </Caption1>
                </div>
              </div>
              <Divider />
              <Button appearance="subtle" size="small" icon={<SettingsRegular />}>
                Erweiterte Optionen
              </Button>
            </aside>
          </div>
        </div>
      </Card>

      <div className={styles.footerNote}>
        <Caption1>
          Theme: {host.theme} · Host: {host.kind}
          {showChrome ? " · Chrome-Mock aktiv" : " · Chrome aus"}
        </Caption1>
        <Caption1>·</Caption1>
        <Caption1>
          Query: <code>?chrome=0</code> erzwingt nackten Tab, <code>?chrome=1</code> den
          Mock-Rahmen.
        </Caption1>
      </div>
    </div>
  );
}
