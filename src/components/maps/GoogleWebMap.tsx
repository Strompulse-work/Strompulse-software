// src/components/maps/GoogleWebMap.tsx — Google Maps for Expo Go on iPhone, which has no Google Maps of its own.
// Takes the same props and commands as react-native-maps, as far as our screens use them. See ./index.tsx.
import React, { createContext, forwardRef, useCallback, useContext, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Linking, Text, TouchableOpacity, View } from "react-native";
import * as Location from "expo-location";
import { WebView } from "react-native-webview";
import { buildGoogleMapHtml } from "./googleMapHtml";
import { GOOGLE_API_KEY } from "../../utils/routing";

// The web map may need its own key (one that isn't limited to the app); otherwise the app's key is used
const API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY || GOOGLE_API_KEY;

const REASONS: Record<string, string> = {
  Offline: "Check your internet connection.",
  ApiNotActivatedMapError: "Maps JavaScript API is not switched on for this Google key.",
  ApiTargetBlockedMapError: "This Google key is not allowed to use Maps JavaScript API.",
  RefererNotAllowedMapError: "This Google key is not allowed to be used here.",
  BillingNotEnabledMapError: "Billing is not set up on the Google account.",
  InvalidKeyMapError: "The Google key is not valid.",
};

type Handlers = { onPress?: () => void; onDragEnd?: (e: any) => void };
type Layer = { set: (id: string, shape: any, handlers?: Handlers) => void; remove: (id: string) => void };
const LayerContext = createContext<Layer | null>(null);

// A pin, line or circle: draws nothing itself, just keeps the map up to date
const useShape = (shape: any, handlers?: Handlers) => {
  const layer = useContext(LayerContext);
  const id = useId();
  useEffect(() => { layer?.set(id, shape, handlers); });
  useEffect(() => () => layer?.remove(id), [layer, id]);
  return null;
};

export const WebMarker = ({ coordinate, pin, title, description, onPress, onDragEnd, draggable, zIndex }: any) =>
  useShape({ kind: "marker", at: coordinate, pin: pin || { color: "#EF4444" }, title, description, press: !!onPress, draggable: !!draggable, zIndex }, { onPress, onDragEnd });
export const WebPolyline = ({ coordinates, strokeColor, strokeWidth = 3, lineDashPattern }: any) =>
  useShape({ kind: "line", path: coordinates, stroke: strokeColor, width: strokeWidth, dash: lineDashPattern });
export const WebCircle = ({ center, radius, strokeColor, fillColor }: any) =>
  useShape({ kind: "circle", at: center, radius, stroke: strokeColor || "transparent", fill: fillColor || "transparent" });

// The blue "you are here" dot (showsUserLocation)
const MyLocation = () => {
  const [at, setAt] = useState<{ latitude: number; longitude: number } | null>(null);
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let alive = true;
    (async () => {
      try {
        if (!(await Location.getForegroundPermissionsAsync()).granted) return;
        const s = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, distanceInterval: 10 }, (p) =>
          alive && setAt({ latitude: p.coords.latitude, longitude: p.coords.longitude }));
        if (alive) sub = s; else s.remove();
      } catch {}
    })();
    return () => { alive = false; sub?.remove(); };
  }, []);
  return at ? <WebMarker coordinate={at} pin={{ size: 20, color: "#1A73E8", border: 3 }} /> : null;
};

const GoogleWebMap = forwardRef<any, any>((props, ref) => {
  const { style, children, initialRegion, userInterfaceStyle, pointerEvents, showsUserLocation, minZoomLevel,
    scrollEnabled = true, zoomEnabled = true, onPoiClick } = props;
  const web = useRef<WebView<{}>>(null);
  const ready = useRef(false);
  const shapes = useRef(new Map<string, { json: string; shape: any; handlers?: Handlers }>());
  const pending = useRef<any[]>([]); // camera moves asked for before the map was up
  const latest = useRef(props);
  latest.current = props;
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const run = useCallback((list: any[]) => {
    if (list.length) web.current?.injectJavaScript(`window.cmd(${JSON.stringify(list)});true;`);
  }, []);
  const move = useCallback((c: any) => { if (ready.current) run([c]); else pending.current.push(c); }, [run]);

  const layer = useMemo<Layer>(() => ({
    set: (id, shape, handlers) => {
      const json = JSON.stringify(shape);
      const old = shapes.current.get(id);
      shapes.current.set(id, { json, shape, handlers });
      if (ready.current && old?.json !== json) run([{ do: "draw", id, ...shape }]);
    },
    remove: (id) => {
      shapes.current.delete(id);
      if (ready.current) run([{ do: "remove", id }]);
    },
  }), [run]);

  useImperativeHandle(ref, () => ({
    animateToRegion: (region: any) => move({ do: "region", region }),
    animateCamera: ({ center, zoom }: any) => move({ do: "camera", center, zoom }),
    fitToCoordinates: (points: any[], opts: any) => points.length && move({ do: "fit", points, padding: opts?.edgePadding }),
  }), [move]);

  const dark = userInterfaceStyle === "dark";
  // The page is built once (and again only for dark mode or a retry); later changes go through the commands
  const source = useMemo(() => ({
    baseUrl: "https://strompulse.com",
    html: buildGoogleMapHtml({
      apiKey: API_KEY,
      region: initialRegion || { latitude: 7.4, longitude: 3.88, latitudeDelta: 0.12, longitudeDelta: 0.12 },
      dark, scroll: scrollEnabled, zoom: zoomEnabled, poi: !!onPoiClick, minZoom: minZoomLevel,
    }),
  }), [dark, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = () => { ready.current = false; setProblem(null); setAttempt((n) => n + 1); };

  const onMessage = (raw: string) => {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
    const p = latest.current;
    const at = { latitude: m.latitude, longitude: m.longitude };
    switch (m.type) {
      case "ready":
        ready.current = true;
        run([...[...shapes.current].map(([id, s]) => ({ do: "draw", id, ...s.shape })), ...pending.current]);
        pending.current = [];
        p.onMapReady?.();
        break;
      case "fail":
        console.warn("Google Maps:", m.reason);
        setProblem(m.reason);
        break;
      case "press": p.onPress?.({ nativeEvent: { coordinate: at } }); break;
      case "poi": p.onPoiClick?.({ nativeEvent: { coordinate: at } }); break;
      case "doublePress": p.onDoublePress?.({ nativeEvent: {} }); break;
      case "drag": p.onPanDrag?.({ nativeEvent: {} }); break;
      case "region": p.onRegionChangeComplete?.({ ...at, latitudeDelta: m.latitudeDelta, longitudeDelta: m.longitudeDelta }); break;
      case "markerPress": shapes.current.get(m.id)?.handlers?.onPress?.(); break;
      case "dragEnd": shapes.current.get(m.id)?.handlers?.onDragEnd?.({ nativeEvent: { coordinate: at } }); break;
    }
  };

  return (
    <View style={[{ overflow: "hidden", backgroundColor: dark ? "#1B211E" : "#E8EAE6" }, style]} pointerEvents={pointerEvents}>
      <WebView<{}>
        key={`${dark}-${attempt}`}
        ref={web}
        source={source}
        originWhitelist={["*"]}
        onMessage={(e) => onMessage(e.nativeEvent.data)}
        onContentProcessDidTerminate={reload}
        // Google's logo and terms open in the browser, never inside the little map
        onShouldStartLoadWithRequest={(r) => {
          if (r.navigationType !== "click") return true;
          Linking.openURL(r.url).catch(() => {});
          return false;
        }}
        scrollEnabled={false}
        bounces={false}
        style={{ flex: 1, backgroundColor: "transparent" }}
      />
      <LayerContext.Provider value={layer}>
        {children}
        {showsUserLocation && <MyLocation />}
      </LayerContext.Provider>
      {problem && (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 20, backgroundColor: dark ? "#1B211E" : "#E8EAE6" }}>
          <Text style={{ fontFamily: "Chirp-Bold", fontSize: 14, color: dark ? "#FFF" : "#111827", textAlign: "center" }}>Google Maps couldn't load</Text>
          <Text style={{ fontFamily: "Chirp-Regular", fontSize: 12, color: dark ? "#A3ADA8" : "#4B5563", textAlign: "center", marginTop: 4 }}>{REASONS[problem] || problem}</Text>
          <TouchableOpacity onPress={reload} style={{ marginTop: 10, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, backgroundColor: "#10BE7E" }}>
            <Text style={{ fontFamily: "Chirp-Bold", fontSize: 12, color: "#FFF" }}>Try again</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
});

export default GoogleWebMap;
