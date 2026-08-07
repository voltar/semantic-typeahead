import {
  FluentProvider,
  Spinner,
  teamsDarkTheme,
  teamsHighContrastTheme,
  teamsLightTheme,
  makeStyles,
} from "@fluentui/react-components";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "./components/AppShell";
import { TeamsMockChrome } from "./components/TeamsMockChrome";
import {
  initHost,
  shouldShowTeamsChrome,
  subscribeTheme,
  type HostInfo,
} from "./lib/teams";

const useStyles = makeStyles({
  boot: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f5f5f5",
  },
});

function themeFor(t: HostInfo["theme"]) {
  if (t === "dark") return teamsDarkTheme;
  if (t === "contrast") return teamsHighContrastTheme;
  return teamsLightTheme;
}

export default function App() {
  const styles = useStyles();
  const [host, setHost] = useState<HostInfo | null>(null);

  useEffect(() => {
    let off: () => void = () => {};
    void initHost().then((info) => {
      setHost(info);
      if (info.kind === "teams") {
        off = subscribeTheme((theme) => {
          setHost((h) => (h ? { ...h, theme } : h));
        });
      }
    });
    return () => {
      off();
    };
  }, []);

  const theme = useMemo(
    () => themeFor(host?.theme ?? "default"),
    [host?.theme],
  );

  const showChrome = host ? shouldShowTeamsChrome(host) : false;

  if (!host) {
    return (
      <FluentProvider theme={teamsLightTheme}>
        <div className={styles.boot}>
          <Spinner label="Microsoft Teams wird vorbereitet…" />
        </div>
      </FluentProvider>
    );
  }

  return (
    <FluentProvider theme={theme} style={{ minHeight: "100%" }}>
      <TeamsMockChrome host={host} showChrome={showChrome}>
        <AppShell host={host} showChrome={showChrome} />
      </TeamsMockChrome>
    </FluentProvider>
  );
}
