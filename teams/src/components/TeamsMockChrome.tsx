/**
 * Gemockte Microsoft Teams Desktop-Chrome.
 * Wird NUR im Browser-Demo gerendert — in echtem Teams (host.kind === "teams") entfällt sie.
 */
import {
  Avatar,
  Body1,
  Caption1,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  Tooltip,
} from "@fluentui/react-components";
import {
  AlertRegular,
  AppsRegular,
  CalendarRegular,
  CallRegular,
  ChatRegular,
  ChevronDownRegular,
  CircleRegular,
  HomeRegular,
  MoreHorizontalRegular,
  PeopleTeamRegular,
  SearchRegular,
  SettingsRegular,
  WindowNewRegular,
} from "@fluentui/react-icons";
import type { ReactNode } from "react";
import type { HostInfo } from "../lib/teams";

const RAIL = "#201F1F";
const RAIL_ACTIVE = "#5B5FC7";
const APP_BAR = "#F0F0F0";
const TITLE_BAR = "#292929";

const useStyles = makeStyles({
  viewport: {
    minHeight: "100vh",
    height: "100vh",
    display: "flex",
    flexDirection: "column",
    backgroundColor: "#1F1F1F",
    // Kein helles color hier — sonst erben Tab-Inhalte weisse Schrift auf hellem BG
    color: tokens.colorNeutralForeground1,
    fontFamily: tokens.fontFamilyBase,
    overflow: "hidden",
  },
  titleBar: {
    height: "32px",
    minHeight: "32px",
    backgroundColor: TITLE_BAR,
    color: "#FFFFFF",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    ...shorthands.padding("0", "12px"),
    userSelect: "none",
  },
  titleLeft: {
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("8px"),
    fontSize: "12px",
    color: "#F3F2F1",
  },
  titleCenter: {
    position: "absolute",
    left: "50%",
    transform: "translateX(-50%)",
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("8px"),
    backgroundColor: "#3D3D3D",
    ...shorthands.borderRadius("4px"),
    ...shorthands.padding("4px", "48px"),
    fontSize: "12px",
    color: "#C8C8C8",
    minWidth: "280px",
    justifyContent: "center",
  },
  winButtons: {
    display: "flex",
    ...shorthands.gap("16px"),
    fontSize: "11px",
    opacity: 0.75,
  },
  body: {
    flexGrow: 1,
    display: "flex",
    minHeight: 0,
  },
  /* Far-left Teams activity rail */
  rail: {
    width: "68px",
    minWidth: "68px",
    backgroundColor: RAIL,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    ...shorthands.padding("10px", "0", "12px"),
    ...shorthands.gap("2px"),
  },
  railTop: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    ...shorthands.gap("2px"),
    flexGrow: 1,
  },
  railBtn: {
    width: "56px",
    height: "56px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    ...shorthands.gap("2px"),
    ...shorthands.borderRadius("4px"),
    color: "#D1D1D1",
    fontSize: "10px",
    cursor: "default",
    position: "relative",
    ":hover": {
      backgroundColor: "rgba(255,255,255,0.08)",
      color: "#fff",
    },
  },
  railBtnActive: {
    backgroundColor: "rgba(91, 95, 199, 0.35)",
    color: "#fff",
    "::before": {
      content: '""',
      position: "absolute",
      left: "0",
      top: "12px",
      bottom: "12px",
      width: "3px",
      backgroundColor: RAIL_ACTIVE,
      borderTopRightRadius: "2px",
      borderBottomRightRadius: "2px",
    },
  },
  railIcon: {
    fontSize: "22px",
    display: "flex",
  },
  railBottom: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    ...shorthands.gap("4px"),
  },
  /* App list column (Apps / installed) */
  appBar: {
    width: "68px",
    minWidth: "68px",
    backgroundColor: APP_BAR,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    ...shorthands.padding("12px", "0"),
    ...shorthands.gap("10px"),
    ...shorthands.borderRight("1px", "solid", "#E0E0E0"),
  },
  appIcon: {
    width: "40px",
    height: "40px",
    ...shorthands.borderRadius("8px"),
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
    boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
    color: "#616161",
    fontSize: "20px",
  },
  appIconActive: {
    outlineWidth: "2px",
    outlineStyle: "solid",
    outlineColor: RAIL_ACTIVE,
    outlineOffset: "2px",
    backgroundColor: "#E8EBFA",
    color: RAIL_ACTIVE,
  },
  appBrand: {
    width: "40px",
    height: "40px",
    ...shorthands.borderRadius("8px"),
    backgroundColor: RAIL_ACTIVE,
    color: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: "13px",
    letterSpacing: "-0.5px",
    boxShadow: "0 1px 3px rgba(91,95,199,0.45)",
  },
  /* Main stage */
  stage: {
    flexGrow: 1,
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    backgroundColor: tokens.colorNeutralBackground3,
  },
  appHeader: {
    height: "48px",
    minHeight: "48px",
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    ...shorthands.padding("0", "16px"),
    ...shorthands.borderBottom("1px", "solid", tokens.colorNeutralStroke2),
  },
  appHeaderLeft: {
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("12px"),
    color: tokens.colorNeutralForeground1,
  },
  appHeaderTitle: {
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase400,
  },
  appHeaderRight: {
    display: "flex",
    alignItems: "center",
    ...shorthands.gap("10px"),
    color: tokens.colorNeutralForeground2,
  },
  brandMark: {
    width: "28px",
    height: "28px",
    ...shorthands.borderRadius("6px"),
    backgroundColor: RAIL_ACTIVE,
    color: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "11px",
    fontWeight: 700,
  },
  tabStrip: {
    display: "flex",
    alignItems: "flex-end",
    ...shorthands.gap("4px"),
    ...shorthands.padding("0", "16px"),
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.borderBottom("1px", "solid", tokens.colorNeutralStroke2),
    height: "40px",
  },
  tab: {
    ...shorthands.padding("8px", "14px"),
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground2,
    cursor: "default",
    borderBottomWidth: "2px",
    borderBottomStyle: "solid",
    borderBottomColor: "transparent",
  },
  tabActive: {
    color: tokens.colorBrandForeground1,
    borderBottomColor: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
  },
  content: {
    flexGrow: 1,
    minHeight: 0,
    overflowY: "auto",
    backgroundColor: tokens.colorNeutralBackground3,
    // Explizit lesbare Vordergrundfarbe fuer Tab-Inhalt (Fluent Default)
    color: tokens.colorNeutralForeground1,
  },
  mockBanner: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    ...shorthands.gap("8px"),
    ...shorthands.padding("6px", "12px"),
    backgroundColor: "#FFF4CE",
    color: "#323130",
    fontSize: "12px",
    ...shorthands.borderBottom("1px", "solid", "#E0C35A"),
  },
  statusBar: {
    height: "22px",
    minHeight: "22px",
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.borderTop("1px", "solid", tokens.colorNeutralStroke2),
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    ...shorthands.padding("0", "12px"),
    color: tokens.colorNeutralForeground3,
    fontSize: "11px",
  },
  /* When NOT using chrome — just fill */
  bare: {
    minHeight: "100vh",
    height: "100%",
    display: "flex",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground1,
  },
});

const RAIL_ITEMS: { id: string; label: string; icon: ReactNode; active?: boolean }[] = [
  { id: "activity", label: "Aktivität", icon: <AlertRegular /> },
  { id: "chat", label: "Chat", icon: <ChatRegular /> },
  { id: "teams", label: "Teams", icon: <PeopleTeamRegular /> },
  { id: "calendar", label: "Kalender", icon: <CalendarRegular /> },
  { id: "calls", label: "Anrufe", icon: <CallRegular /> },
  { id: "files", label: "Dateien", icon: <HomeRegular /> },
  { id: "apps", label: "Apps", icon: <AppsRegular />, active: true },
];

interface Props {
  host: HostInfo;
  /** false = echte Teams-Integration / chrome aus */
  showChrome: boolean;
  children: ReactNode;
}

export function TeamsMockChrome({ host, showChrome, children }: Props) {
  const styles = useStyles();
  const name = host.userDisplayName || "Alex Müller";
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  if (!showChrome) {
    return <div className={styles.bare}>{children}</div>;
  }

  return (
    <div className={styles.viewport}>
      {/* Windows / Teams title bar mock */}
      <div className={styles.titleBar}>
        <div className={styles.titleLeft}>
          <CircleRegular fontSize={10} />
          Microsoft Teams
          <Caption1 style={{ opacity: 0.7 }}>· Demo-Umgebung</Caption1>
        </div>
        <div className={styles.titleCenter}>
          <SearchRegular fontSize={14} />
          Suche nach Nachrichten, Dateien, Apps…
        </div>
        <div className={styles.winButtons}>
          <span>─</span>
          <span>□</span>
          <span>×</span>
        </div>
      </div>

      <div className={styles.body}>
        <nav className={styles.rail} aria-label="Teams Navigation (Mock)">
          <div className={styles.railTop}>
            {RAIL_ITEMS.map((item) => (
              <Tooltip key={item.id} content={`${item.label} (Mock)`} relationship="label">
                <div
                  className={mergeClasses(
                    styles.railBtn,
                    item.active && styles.railBtnActive,
                  )}
                >
                  <span className={styles.railIcon}>{item.icon}</span>
                  <span>{item.label}</span>
                </div>
              </Tooltip>
            ))}
          </div>
          <div className={styles.railBottom}>
            <div className={styles.railBtn}>
              <span className={styles.railIcon}>
                <AppsRegular />
              </span>
              <span>Apps</span>
            </div>
            <Avatar name={name} color="colorful" size={32} />
          </div>
        </nav>

        <aside className={styles.appBar} aria-label="Installierte Apps (Mock)">
          <Tooltip content="Semantic Type-Ahead (aktiv)" relationship="label">
            <div className={mergeClasses(styles.appBrand)}>ST</div>
          </Tooltip>
          <div className={styles.appIcon}>
            <CalendarRegular />
          </div>
          <div className={styles.appIcon}>
            <PeopleTeamRegular />
          </div>
          <div className={styles.appIcon}>
            <SettingsRegular />
          </div>
          <div className={styles.appIcon}>
            <MoreHorizontalRegular />
          </div>
        </aside>

        <div className={styles.stage}>
          <div className={styles.mockBanner}>
            <WindowNewRegular />
            <span>
              <strong>Gemockte Teams-Umgebung</strong> — nur im Browser sichtbar. In der
              echten Teams-Integration wird dieser Rahmen automatisch ausgeblendet.
            </span>
          </div>

          <header className={styles.appHeader}>
            <div className={styles.appHeaderLeft}>
              <div className={styles.brandMark}>ST</div>
              <div>
                <div className={styles.appHeaderTitle}>Semantic Type-Ahead</div>
                <Caption1 style={{ display: "block", color: tokens.colorNeutralForeground3 }}>
                  NL2SQL · Contoso IT
                </Caption1>
              </div>
              <ChevronDownRegular />
            </div>
            <div className={styles.appHeaderRight}>
              <SearchRegular />
              <SettingsRegular />
              <Avatar name={name} size={28} badge={{ status: "available" }} />
              <Body1 style={{ fontSize: 13 }}>{name}</Body1>
              <Caption1>({initials})</Caption1>
            </div>
          </header>

          <div className={styles.tabStrip} role="tablist">
            <div className={mergeClasses(styles.tab, styles.tabActive)} role="tab">
              Abfrage
            </div>
            <div className={styles.tab} role="tab">
              Verlauf
            </div>
            <div className={styles.tab} role="tab">
              Katalog
            </div>
            <div className={styles.tab} role="tab">
              Einstellungen
            </div>
          </div>

          <main className={styles.content}>{children}</main>

          <footer className={styles.statusBar}>
            <span>Bereit · Mock-Engine · {host.locale}</span>
            <span>Persönlicher Tab · Sideload-Demo</span>
          </footer>
        </div>
      </div>
    </div>
  );
}
