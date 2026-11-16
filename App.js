import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  NativeModules,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import savedReport from "./report.json";

const API_PORT = 8080;
const isWeb = Platform.OS === "web";

function money(value) {
  const amount = Math.abs(Number(value) || 0).toLocaleString("en-US");
  return value < 0 ? `-$${amount}` : `$${amount}`;
}

function profitOf(item) {
  return item.deal_profit ?? item.market_profit ?? item.profit;
}

function resaleOf(item) {
  return item.resale_value ?? item.market_sell ?? item.probable_sell;
}

function devHost() {
  const scriptURL = NativeModules?.SourceCode?.scriptURL || "";
  const match = scriptURL.match(/https?:\/\/([^:/]+)/);
  return match ? match[1] : null;
}

function apiBases() {
  const bases = [`http://127.0.0.1:${API_PORT}`];
  const host = devHost();
  if (host && host !== "127.0.0.1" && host !== "localhost") {
    bases.unshift(`http://${host}:${API_PORT}`);
  }
  return bases;
}

async function request(path, options, bases) {
  let lastError = new Error("The scanner is not running.");
  for (const base of bases) {
    try {
      const response = await fetch(`${base}${path}`, options);
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "The scan failed.");
      }
      return { data, base };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function DealCard({ item, colors, onOpen }) {
  const profit = profitOf(item);
  const positive = profit >= 0;
  return (
    <Pressable
      onPress={() => onOpen(item.url)}
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}
    >
      <View style={styles.cardTop}>
        <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
        <Text style={[styles.profit, { color: positive ? colors.pos : colors.neg }]}>
          {money(profit)}
        </Text>
      </View>
      <Text style={[styles.meta, { color: colors.muted }]}>
        {item.product} · {item.location}
      </Text>
      <Text style={[styles.meta, { color: colors.muted }]}>
        Ask {money(item.ask)} · resale {money(resaleOf(item))}
        {item.basis ? ` · ${item.basis}` : ""}
      </Text>
      {item.sold_url ? (
        <Pressable onPress={() => onOpen(item.sold_url)}>
          <Text style={[styles.link, { color: colors.pos }]}>Sale prices</Text>
        </Pressable>
      ) : null}
      {item.suspicious ? (
        <Text style={[styles.flag, { color: colors.warn, backgroundColor: colors.warnBg }]}>
          Ask is far below the comparison price
        </Text>
      ) : null}
    </Pressable>
  );
}

export default function App() {
  const scheme = useColorScheme();
  const dark = scheme === "dark";
  const colors = dark ? darkColors : lightColors;
  const [report, setReport] = useState(savedReport);
  const [status, setStatus] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [address, setAddress] = useState(`http://127.0.0.1:${API_PORT}`);

  const load = useCallback(async () => {
    const result = await request("/api/report", { signal: AbortSignal.timeout(8000) }, apiBases());
    setReport(result.data);
    setAddress(result.base);
    setStatus("");
    return result.base;
  }, []);

  useEffect(() => {
    if (isWeb) return;
    load().catch(() => {
      setStatus("Showing the saved scan. The live scanner is not reachable.");
    });
  }, [load]);

  async function reload() {
    setRefreshing(true);
    try {
      await load();
    } catch (error) {
      setStatus(error.message || "Could not reach the scanner.");
    } finally {
      setRefreshing(false);
    }
  }

  async function scan() {
    setScanning(true);
    setStatus("Scanning Craigslist and checking sale prices. This usually takes a few minutes.");
    try {
      const bases = [address, ...apiBases()];
      const result = await request(
        "/api/refresh",
        { method: "POST", signal: AbortSignal.timeout(8 * 60 * 1000) },
        bases,
      );
      setReport(result.data);
      setAddress(result.base);
      setStatus("Scan finished.");
    } catch (error) {
      setStatus(error.message || "The scan failed.");
    } finally {
      setScanning(false);
    }
  }

  const profitable = (report.profitable || []).filter((item) => profitOf(item) > 0);
  const rows = profitable.length ? profitable : (report.scored || []).slice(0, 5);
  const bikes = report.bikes || [];
  const open = (url) => {
    if (url) Linking.openURL(url);
  };

  return (
    <SafeAreaProvider>
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <StatusBar style={dark ? "light" : "dark"} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          isWeb ? undefined : (
            <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={colors.muted} />
          )
        }
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={[styles.heading, { color: colors.text }]}>
              {report.city || "Craigslist"} flips
            </Text>
            <Text style={[styles.meta, { color: colors.muted }]}>
              {report.fetched_at
                ? `Last scan ${report.fetched_at}`
                : "No scan yet."}
            </Text>
            {isWeb ? (
              <Text style={[styles.meta, { color: colors.muted }]}>
                Demo of a saved scan. A new Craigslist pass still runs on the local scanner.
              </Text>
            ) : (
              <TextInput
                value={address}
                onChangeText={setAddress}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={[styles.input, { color: colors.text, borderColor: colors.line }]}
                placeholder={`http://127.0.0.1:${API_PORT}`}
                placeholderTextColor={colors.muted}
              />
            )}
          </View>
          {isWeb ? null : (
            <Pressable
              onPress={scan}
              disabled={scanning}
              style={[styles.button, { borderColor: colors.line, opacity: scanning ? 0.6 : 1 }]}
            >
              {scanning ? (
                <ActivityIndicator color={colors.text} />
              ) : (
                <Text style={{ color: colors.text }}>Refresh</Text>
              )}
            </Pressable>
          )}
        </View>
        {status ? <Text style={[styles.meta, { color: colors.muted }]}>{status}</Text> : null}
        <View style={styles.stats}>
          <Stat value={report.profitable_count ?? profitable.length} label="at least $50" colors={colors} />
          <Stat value={report.scored_count ?? 0} label="products priced" colors={colors} />
          <Stat value={report.listing_count ?? 0} label="listings scanned" colors={colors} />
        </View>
        <Text style={[styles.section, { color: colors.text }]}>
          {profitable.length ? "Highest profit" : "Nothing clears $50"}
        </Text>
        {rows.map((item) => (
          <DealCard key={item.url} item={item} colors={colors} onOpen={open} />
        ))}
        {bikes.length ? (
          <Text style={[styles.section, { color: colors.text }]}>Bikes from the description</Text>
        ) : null}
        {bikes.map((item) => (
          <DealCard key={`bike-${item.url}`} item={item} colors={colors} onOpen={open} />
        ))}
        {report.method ? (
          <Text style={[styles.method, { color: colors.muted }]}>{report.method}</Text>
        ) : null}
        {(report.questions || []).length ? (
          <Text style={[styles.section, { color: colors.text }]}>Still open</Text>
        ) : null}
        {(report.questions || []).map((question) => (
          <Text key={question} style={[styles.meta, { color: colors.muted, marginBottom: 8 }]}>
            {question}
          </Text>
        ))}
      </ScrollView>
    </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Stat({ value, label, colors }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.meta, { color: colors.muted }]}>{label}</Text>
    </View>
  );
}

const lightColors = {
  bg: "#f6f6f4",
  card: "#ffffff",
  text: "#161616",
  muted: "#5e5e5e",
  line: "#d9d9d4",
  pos: "#0b7a32",
  neg: "#a33b32",
  warn: "#8a5a00",
  warnBg: "#f8efd8",
};

const darkColors = {
  bg: "#111111",
  card: "#1c1c1c",
  text: "#f3f3f1",
  muted: "#a3a3a3",
  line: "#333330",
  pos: "#3dbe6a",
  neg: "#f07167",
  warn: "#e2b656",
  warnBg: "#3a2e14",
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingBottom: 48 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  headerText: { flex: 1 },
  heading: { fontSize: 28, fontWeight: "700" },
  section: { fontSize: 18, fontWeight: "600", marginTop: 22, marginBottom: 8 },
  stats: { flexDirection: "row", gap: 16, marginTop: 18 },
  stat: { flex: 1 },
  statValue: { fontSize: 22, fontWeight: "700" },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 10 },
  cardTop: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  title: { flex: 1, fontSize: 16, fontWeight: "600" },
  profit: { fontSize: 18, fontWeight: "700" },
  meta: { fontSize: 14, lineHeight: 20, marginTop: 4 },
  link: { fontSize: 14, marginTop: 8, fontWeight: "600" },
  flag: { alignSelf: "flex-start", marginTop: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: "hidden", fontSize: 13 },
  method: { marginTop: 18, fontSize: 14, lineHeight: 20 },
  button: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8, minWidth: 84, alignItems: "center" },
  input: { borderWidth: 1, borderRadius: 8, marginTop: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 14 },
});
