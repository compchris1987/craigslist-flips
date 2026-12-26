import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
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
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from "firebase/firestore";

import { auth, db } from "./firebase";
import savedReport from "./report.json";

const API_PORT = 8080;
const isWeb = Platform.OS === "web";

const LOCATIONS = [
  { id: "sfbay", label: "SF bay" },
  { id: "losangeles", label: "Los Angeles" },
  { id: "sandiego", label: "San Diego" },
  { id: "sacramento", label: "Sacramento" },
  { id: "newyork", label: "New York" },
  { id: "chicago", label: "Chicago" },
  { id: "seattle", label: "Seattle" },
  { id: "portland", label: "Portland" },
  { id: "austin", label: "Austin" },
  { id: "dallas", label: "Dallas" },
  { id: "houston", label: "Houston" },
  { id: "denver", label: "Denver" },
  { id: "phoenix", label: "Phoenix" },
  { id: "boston", label: "Boston" },
  { id: "atlanta", label: "Atlanta" },
  { id: "miami", label: "Miami" },
  { id: "philadelphia", label: "Philadelphia" },
  { id: "washington", label: "Washington DC" },
];

function locationLabel(id) {
  const match = LOCATIONS.find((item) => item.id === id);
  return match ? match.label : "SF bay";
}

function money(value) {
  const amount = Math.abs(Number(value) || 0).toLocaleString("en-US");
  return value < 0 ? "-$" + amount : "$" + amount;
}

function profitOf(item) {
  return item.deal_profit ?? item.market_profit ?? item.profit;
}

function resaleOf(item) {
  return item.resale_value ?? item.market_sell ?? item.probable_sell;
}

function itemKey(item) {
  const source = String(item && (item.url || item.title) || "");
  let hash = 2166136261;
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return "flip-" + (hash >>> 0).toString(36);
}

function cleanItem(item) {
  try {
    return JSON.parse(JSON.stringify(item));
  } catch (error) {
    return Object.assign({}, item);
  }
}

function authError(error) {
  const code = (error && error.code) || "";
  if (code.indexOf("invalid-credential") >= 0 || code.indexOf("wrong-password") >= 0 || code.indexOf("user-not-found") >= 0) {
    return "Email or password is not right.";
  }
  if (code.indexOf("email-already-in-use") >= 0) return "That email already has an account. Sign in instead.";
  if (code.indexOf("weak-password") >= 0) return "Use a password with at least 6 characters.";
  if (code.indexOf("invalid-email") >= 0) return "That email does not look right.";
  if (code.indexOf("popup-closed") >= 0) return "The Google window closed before finishing.";
  if (code.indexOf("popup-blocked") >= 0) return "Allow pop-ups to continue with Google.";
  if (code.indexOf("unauthorized-domain") >= 0) return "This domain is not authorized for Google sign-in yet.";
  if (code.indexOf("operation-not-allowed") >= 0) return "That sign-in method is not enabled yet.";
  if (code.indexOf("too-many-requests") >= 0) return "Too many tries. Wait a minute and try again.";
  return (error && error.message) || "That did not work. Try again.";
}

function devHost() {
  const scriptURL = NativeModules?.SourceCode?.scriptURL || "";
  const match = scriptURL.match(/https?:\/\/([^:/]+)/);
  return match ? match[1] : null;
}

function apiBases() {
  const bases = ["http://127.0.0.1:" + API_PORT];
  const host = devHost();
  if (host && host !== "127.0.0.1" && host !== "localhost") {
    bases.unshift("http://" + host + ":" + API_PORT);
  }
  return bases;
}

async function request(path, options, bases) {
  let lastError = new Error("The scanner is not running.");
  for (const base of bases) {
    try {
      const response = await fetch("" + base + path, options);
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

function DealCard({ item, colors, onOpen, saved, onToggleSave }) {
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
        {item.basis ? " · " + item.basis : ""}
      </Text>
      {item.suspicious ? (
        <Text style={[styles.flag, { color: colors.warn, backgroundColor: colors.warnBg }]}>
          Ask is far below the comparison price
        </Text>
      ) : null}
      <View style={[styles.cardFooter, { borderTopColor: colors.line }]}>
        <Pressable
          onPress={(event) => {
            if (event && event.stopPropagation) event.stopPropagation();
            if (onToggleSave) onToggleSave(item);
          }}
          style={styles.footerButton}
        >
          <Text style={{ color: saved ? colors.pos : colors.muted, fontWeight: "600" }}>
            {saved ? "★ Saved" : "☆ Save"}
          </Text>
        </Pressable>
        {item.sold_url ? (
          <Pressable
            onPress={(event) => {
              if (event && event.stopPropagation) event.stopPropagation();
              onOpen(item.sold_url);
            }}
            style={styles.footerButton}
          >
            <Text style={[styles.link, { color: colors.pos, marginTop: 0 }]}>Sale prices</Text>
          </Pressable>
        ) : null}
      </View>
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
  const [address, setAddress] = useState("http://127.0.0.1:" + API_PORT);

  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState("signin");
  const [showSettings, setShowSettings] = useState(false);
  const [ent, setEnt] = useState(null);
  const [entNote, setEntNote] = useState(null);
  const [entBusy, setEntBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState("");
  const [saved, setSaved] = useState({});
  const [splash, setSplash] = useState(true);
  const [location, setLocation] = useState(() => {
    try {
      if (isWeb && typeof localStorage !== "undefined") {
        const stored = localStorage.getItem("flips-location");
        if (stored && LOCATIONS.some((item) => item.id === stored)) return stored;
      }
    } catch (error) {}
    return "sfbay";
  });

  const scanSeq = useRef(0);
  const scanForRef = useRef(null);
  const locationRef = useRef(location);
  locationRef.current = location;

  useEffect(() => {
    const timer = setTimeout(() => setSplash(false), 1200);
    return () => clearTimeout(timer);
  }, []);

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

  async function scanFor(loc) {
    const seq = ++scanSeq.current;
    setScanning(true);
    setStatus("Scanning Craigslist in " + locationLabel(loc) + ". This can take a few seconds.");
    try {
      if (isWeb) {
        const response = await fetch("/api/scan?location=" + encodeURIComponent(loc), {
          signal: AbortSignal.timeout(90000),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "The scan failed.");
        if (seq !== scanSeq.current) return;
        setReport(data);
        setStatus("");
      } else {
        const bases = [address].concat(apiBases());
        const result = await request(
          "/api/refresh?location=" + encodeURIComponent(loc),
          { method: "POST", signal: AbortSignal.timeout(8 * 60 * 1000) },
          bases,
        );
        if (seq !== scanSeq.current) return;
        setReport(result.data);
        setAddress(result.base);
        setStatus("Scan finished.");
      }
    } catch (error) {
      if (seq === scanSeq.current) setStatus(error.message || "The scan failed.");
    } finally {
      if (seq === scanSeq.current) setScanning(false);
    }
  }
  scanForRef.current = scanFor;

  useEffect(() => {
    let stored = null;
    try {
      if (isWeb && typeof localStorage !== "undefined") stored = localStorage.getItem("flips-location");
    } catch (error) {}
    if (stored && stored !== "sfbay" && LOCATIONS.some((item) => item.id === stored)) {
      setLocation(stored);
      void scanForRef.current?.(stored);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (next) => {
      setUser(next);
      setAuthReady(true);
      setAuthMsg("");
      if (!next) {
        setSaved({});
        return;
      }
      try {
        const snapshot = await getDocs(collection(db, "users", next.uid, "savedFlips"));
        const nextSaved = {};
        snapshot.forEach((entry) => {
          nextSaved[entry.id] = entry.data();
        });
        setSaved(nextSaved);
      } catch (error) {}
      try {
        const pref = await getDoc(doc(db, "users", next.uid, "meta", "flipsPrefs"));
        const storedLocation = pref.exists() ? pref.data().location : null;
        if (storedLocation && storedLocation !== locationRef.current && LOCATIONS.some((item) => item.id === storedLocation)) {
          setLocation(storedLocation);
          void scanForRef.current?.(storedLocation);
        }
      } catch (error) {}
    });
    return () => unsubscribe();
  }, []);

  async function submitAuth() {
    setAuthMsg("");
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setAuthMsg("Enter your email.");
      return;
    }
    if (authMode === "reset") {
      setAuthBusy(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setAuthMsg("Password reset email sent. Check your inbox.");
      } catch (error) {
        setAuthMsg(authError(error));
      } finally {
        setAuthBusy(false);
      }
      return;
    }
    if (!password) {
      setAuthMsg("Enter your password.");
      return;
    }
    setAuthBusy(true);
    try {
      if (authMode === "signup") {
        await createUserWithEmailAndPassword(auth, cleanEmail, password);
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
      setPassword("");
      setAuthMsg("");
    } catch (error) {
      setAuthMsg(authError(error));
    } finally {
      setAuthBusy(false);
    }
  }

  async function googleAuth() {
    setAuthMsg("");
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
      setPassword("");
    } catch (error) {
      setAuthMsg(authError(error));
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOutUser() {
    try {
      await signOut(auth);
      setSaved({});
    } catch (error) {
      setStatus(authError(error));
    }
  }

  const MEMBERSHIP_API = "https://yarbindustries.com";
  const APP_PRO_URL = "https://buy.stripe.com/bJefZh9dqbYzcEr2Uo5Rm07";
  const YARB_PRO_URL = "https://buy.stripe.com/5kQ6oHahu4w733R8eI5Rm09";
function YarbPlanFrame() {
  if (Platform.OS !== "web") return null;
  return React.createElement("iframe", {
    src: "https://yarbindustries.com/yarb-plan-embed.html",
    title: "YARB Pro plan",
    style: { width: "100%", height: 560, border: 0, borderRadius: 14, background: "transparent" },
  });
}

  const entPro = Boolean(ent && (ent.yarbPro || (ent.apps && ent.apps.craigfliptrack)));
  const entSubscription = (ent?.purchases || []).find((p) => p.kind === "subscription" && p.active);

  async function refreshEntitlements() {
    if (!user?.email) return;
    setEntBusy(true);
    setEntNote(null);
    try {
      const r = await fetch(MEMBERSHIP_API + "/api/entitlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user.email }),
      });
      const j = await r.json();
      setEnt(j);
      const active = j.yarbPro || (j.apps && j.apps.craigfliptrack);
      setEntNote(active ? "Pro is active." : "No active purchase found for " + user.email + ".");
    } catch {
      setEntNote("Could not reach the purchase lookup. Try again.");
    }
    setEntBusy(false);
  }

  async function manageBilling() {
    if (!user?.email) return;
    setEntNote(null);
    try {
      const r = await fetch(MEMBERSHIP_API + "/api/billing-portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user.email, returnUrl: "https://craigslist-flips.vercel.app/" }),
      });
      const j = await r.json();
      if (j.url) {
        if (Platform.OS === "web") window.open(j.url, "_blank");
        else void Linking.openURL(j.url);
        return;
      }
    } catch {}
    setEntNote("No Stripe billing record found for this email.");
  }

  async function toggleSaved(item) {
    if (!user) {
      setStatus("Sign in to save flips to your list.");
      setAuthMsg("Sign in to save items.");
      return;
    }
    const id = itemKey(item);
    if (saved[id]) {
      try {
        await deleteDoc(doc(db, "users", user.uid, "savedFlips", id));
        setSaved((prev) => {
          const next = Object.assign({}, prev);
          delete next[id];
          return next;
        });
      } catch (error) {
        setStatus("Could not remove that saved item.");
      }
      return;
    }
    const record = Object.assign({}, cleanItem(item), { savedAt: Date.now() });
    try {
      await setDoc(doc(db, "users", user.uid, "savedFlips", id), record);
      setSaved((prev) => Object.assign({}, prev, { [id]: record }));
    } catch (error) {
      setStatus("Could not save that item.");
    }
  }

  function chooseLocation(id) {
    if (id === location && !status) {
      void scanFor(id);
      return;
    }
    setLocation(id);
    try {
      if (isWeb && typeof localStorage !== "undefined") localStorage.setItem("flips-location", id);
    } catch (error) {}
    if (user) {
      void setDoc(doc(db, "users", user.uid, "meta", "flipsPrefs"), { location: id }, { merge: true }).catch(() => {});
    }
    void scanFor(id);
  }

  async function reload() {
    setRefreshing(true);
    try {
      if (isWeb) {
        await scanFor(location);
      } else {
        await load();
      }
    } catch (error) {
      setStatus(error.message || "Could not reach the scanner.");
    } finally {
      setRefreshing(false);
    }
  }

  const profitable = (report.profitable || []).filter((item) => profitOf(item) > 0);
  const rows = profitable.length ? profitable : (report.scored || []).slice(0, 5);
  const bikes = report.bikes || [];
  const savedItems = Object.values(saved).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  const open = (url) => {
    if (url) Linking.openURL(url);
  };
  const toggleFromReport = (item) => {
    void toggleSaved(item);
  };

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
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
                  {report.fetched_at ? "Last scan " + report.fetched_at : "No scan yet."}
                </Text>
                {isWeb ? (
                  <Text style={[styles.meta, { color: colors.muted }]}>
                    Live Craigslist scan for {locationLabel(location)}. Sign in to save flips.
                  </Text>
                ) : (
                  <TextInput
                    value={address}
                    onChangeText={setAddress}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    style={[styles.input, { color: colors.text, borderColor: colors.line }]}
                    placeholder={"http://127.0.0.1:" + API_PORT}
                    placeholderTextColor={colors.muted}
                  />
                )}
              </View>
              <Pressable
                onPress={reload}
                disabled={scanning}
                style={[styles.button, { borderColor: colors.line, opacity: scanning ? 0.6 : 1 }]}
              >
                {scanning ? (
                  <ActivityIndicator color={colors.text} />
                ) : (
                  <Text style={{ color: colors.text }}>{isWeb ? "Scan" : "Refresh"}</Text>
                )}
              </Pressable>
            </View>

            <Text style={[styles.section, { color: colors.text }]}>Scrape location</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {LOCATIONS.map((item) => {
                const selected = item.id === location;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => chooseLocation(item.id)}
                    style={[
                      styles.chip,
                      {
                        borderColor: selected ? colors.text : colors.line,
                        backgroundColor: selected ? colors.text : colors.card,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: selected ? colors.bg : colors.text }]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {authReady && !user ? (
              <View style={[styles.authBox, { borderColor: colors.line, backgroundColor: colors.card }]}>
                <Text style={[styles.authTitle, { color: colors.text }]}>
                  {authMode === "signup" ? "Create an account" : authMode === "reset" ? "Reset password" : "Sign in"}
                </Text>
                <Text style={[styles.meta, { color: colors.muted }]}>
                  Save flips to your list and keep your scan location across devices.
                </Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  placeholder="Email"
                  placeholderTextColor={colors.muted}
                  style={[styles.input, { color: colors.text, borderColor: colors.line }]}
                />
                {authMode !== "reset" ? (
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    placeholder="Password"
                    placeholderTextColor={colors.muted}
                    style={[styles.input, { color: colors.text, borderColor: colors.line }]}
                  />
                ) : null}
                <View style={styles.authButtons}>
                  <Pressable
                    onPress={() => void submitAuth()}
                    disabled={authBusy}
                    style={[styles.primaryBtn, { backgroundColor: colors.text, opacity: authBusy ? 0.6 : 1 }]}
                  >
                    {authBusy ? (
                      <ActivityIndicator color={colors.bg} />
                    ) : (
                      <Text style={{ color: colors.bg, fontWeight: "700" }}>
                        {authMode === "signup" ? "Create account" : authMode === "reset" ? "Send reset link" : "Sign in"}
                      </Text>
                    )}
                  </Pressable>
                  {authMode !== "reset" ? (
                    <Pressable
                      onPress={() => void googleAuth()}
                      disabled={authBusy}
                      style={[styles.button, { borderColor: colors.line, opacity: authBusy ? 0.6 : 1 }]}
                    >
                      <Text style={{ color: colors.text }}>Continue with Google</Text>
                    </Pressable>
                  ) : null}
                </View>
                <View style={styles.authLinks}>
                  <Pressable
                    onPress={() => {
                      setAuthMsg("");
                      setAuthMode(authMode === "signup" ? "signin" : "signup");
                    }}
                  >
                    <Text style={[styles.link, { color: colors.muted, marginTop: 0 }]}>
                      {authMode === "signup" ? "Have an account? Sign in" : "New here? Create an account"}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setAuthMsg("");
                      setAuthMode(authMode === "reset" ? "signin" : "reset");
                    }}
                  >
                    <Text style={[styles.link, { color: colors.muted, marginTop: 0 }]}>
                      {authMode === "reset" ? "Back to sign in" : "Forgot password?"}
                    </Text>
                  </Pressable>
                </View>
                {authMsg ? <Text style={[styles.meta, { color: colors.warn }]}>{authMsg}</Text> : null}
              </View>
            ) : null}

            {user ? (
              <View style={[styles.accountBar, { borderColor: colors.line, backgroundColor: colors.card }]}>
                <Text style={{ color: colors.muted, fontSize: 14, flex: 1 }}>
                  Signed in as <Text style={{ color: colors.text }}>{user.email}</Text>
                </Text>
                <Pressable
                  onPress={() => {
                    const next = !showSettings;
                    setShowSettings(next);
                    if (next && !ent) void refreshEntitlements();
                  }}
                  style={{ marginRight: 14 }}
                >
                  <Text style={[styles.link, { color: colors.muted, marginTop: 0 }]}>{showSettings ? "Close settings" : "Settings"}</Text>
                </Pressable>
                <Pressable onPress={() => void signOutUser()}>
                  <Text style={[styles.link, { color: colors.muted, marginTop: 0 }]}>Sign out</Text>
                </Pressable>
              </View>
            ) : null}

            {user && showSettings ? (
              <View style={[styles.accountBar, { borderColor: colors.line, backgroundColor: colors.card, flexDirection: "column", alignItems: "stretch", gap: 10 }]}>
                <Text style={{ color: colors.text, fontWeight: "700", fontSize: 16 }}>Membership</Text>
                <Text style={{ color: colors.muted, fontSize: 14 }}>
                  Status:{" "}
                  <Text style={{ color: colors.text, fontWeight: "600" }}>
                    {entPro ? (ent?.yarbPro ? "YARB Pro" : "Craig Flip Track Pro") : "Free plan"}
                  </Text>
                  {entSubscription ? " · subscription" : ""}
                </Text>
                <YarbPlanFrame />
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {!entPro ? (
                    <Pressable onPress={() => void Linking.openURL(APP_PRO_URL)} style={[styles.button, { borderColor: colors.line }]}>
                      <Text style={{ color: colors.text }}>Subscribe — $4.99</Text>
                    </Pressable>
                  ) : null}
                  {!entPro ? (
                    <Pressable onPress={() => void Linking.openURL(YARB_PRO_URL)} style={[styles.button, { borderColor: colors.line }]}>
                      <Text style={{ color: colors.text }}>YARB Pro — $9.99/mo</Text>
                    </Pressable>
                  ) : null}
                  <Pressable onPress={() => void refreshEntitlements()} style={[styles.button, { borderColor: colors.line }]}>
                    <Text style={{ color: colors.text }}>{entBusy ? "Checking…" : "Refresh purchases"}</Text>
                  </Pressable>
                  {(entPro || entSubscription) ? (
                    <Pressable onPress={() => void manageBilling()} style={[styles.button, { borderColor: colors.line }]}>
                      <Text style={{ color: colors.text }}>Manage or cancel subscription</Text>
                    </Pressable>
                  ) : null}
                </View>
                {entNote ? <Text style={{ color: colors.muted, fontSize: 13 }}>{entNote}</Text> : null}
              </View>
            ) : null}

            {status ? <Text style={[styles.meta, { color: colors.muted }]}>{status}</Text> : null}

            <View style={styles.stats}>
              <Stat value={report.profitable_count ?? profitable.length} label="at least $50" colors={colors} />
              <Stat value={report.scored_count ?? 0} label="products priced" colors={colors} />
              <Stat value={report.listing_count ?? 0} label="listings scanned" colors={colors} />
            </View>

            {savedItems.length ? (
              <>
                <Text style={[styles.section, { color: colors.text }]}>Saved items ({savedItems.length})</Text>
                {savedItems.map((item) => (
                  <DealCard
                    key={itemKey(item)}
                    item={item}
                    colors={colors}
                    onOpen={open}
                    saved={true}
                    onToggleSave={toggleFromReport}
                  />
                ))}
              </>
            ) : null}

            <Text style={[styles.section, { color: colors.text }]}>
              {profitable.length ? "Highest profit" : "Nothing clears $50"}
            </Text>
            {rows.map((item) => (
              <DealCard
                key={item.url}
                item={item}
                colors={colors}
                onOpen={open}
                saved={Boolean(saved[itemKey(item)])}
                onToggleSave={toggleFromReport}
              />
            ))}
            {bikes.length ? (
              <Text style={[styles.section, { color: colors.text }]}>Bikes from the description</Text>
            ) : null}
            {bikes.map((item) => (
              <DealCard
                key={"bike-" + item.url}
                item={item}
                colors={colors}
                onOpen={open}
                saved={Boolean(saved[itemKey(item)])}
                onToggleSave={toggleFromReport}
              />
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
        {splash ? (
          <View style={[styles.splashOverlay, { backgroundColor: colors.bg }]}>
            <Image source={require("./assets/craigslist-splash.webp")} style={styles.splashImage} resizeMode="contain" />
          </View>
        ) : null}
      </View>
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
  input: { borderWidth: 1, borderRadius: 8, marginTop: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  cardFooter: { flexDirection: "row", alignItems: "center", gap: 18, marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  footerButton: { paddingVertical: 4 },
  chips: { gap: 8, paddingVertical: 4, paddingRight: 16 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 13, fontWeight: "600" },
  authBox: { borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 16, gap: 4 },
  authTitle: { fontSize: 18, fontWeight: "700" },
  authButtons: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
  primaryBtn: { borderRadius: 8, paddingHorizontal: 16, paddingVertical: 10, minWidth: 120, alignItems: "center", justifyContent: "center" },
  authLinks: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12, marginTop: 8 },
  accountBar: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginTop: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  splashOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 100, alignItems: "center", justifyContent: "center", padding: 24 },
  splashImage: { width: "78%", maxWidth: 380, aspectRatio: 1 },
});