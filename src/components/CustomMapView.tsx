import React, { useRef, useEffect, useState } from "react";
import { StyleSheet, View, Text, TouchableOpacity } from "react-native";
import * as Location from "expo-location";
import { Crosshair } from "phosphor-react-native";
import UserPulseMarker from "./UserPulseMarker";
import MapView, { Marker, Circle } from "./maps";
import { useTheme } from "../theme/ThemeContext";

const STATUS_COLORS = {
  online: { solid: "#10BE7E", coverage: "rgba(16,190,126, 0.25)" },
  checking: { solid: "#F59E0B", coverage: "rgba(245, 158, 11, 0.25)" },
  offline: { solid: "#EF4444", coverage: "rgba(239, 68, 68, 0.25)" },
};

const getMarkerStatusColors = (marker: any) => {
  if (marker.connectionState === "checking" || marker.isChecking) {
    return STATUS_COLORS.checking;
  }
  if (marker.connectionState === "online" || marker.isOnline) {
    return STATUS_COLORS.online;
  }
  return STATUS_COLORS.offline;
};

const CustomMapView = ({ 
  markers = [], 
  style, 
  showCoverage = false, 
  showLegend = true, 
  onMarkerPress,
  region,
  minZoomLevel,
  mapBoundaries,
  zoomEnabled = true,     // Added prop
  scrollEnabled = true,   // Added prop
  onDoublePress,
  showLocateButton = false,
  pulseKey,
  locateBottom = 10,
  legendTop = 8,
}: { 
  markers?: any[]; 
  style?: any; 
  showCoverage?: boolean; 
  showLegend?: boolean;
  onMarkerPress?: (id: string) => void;
  region?: any;
  minZoomLevel?: number;
  mapBoundaries?: { northEast: { latitude: number; longitude: number }, southWest: { latitude: number; longitude: number } };
  zoomEnabled?: boolean;  // Added type
  scrollEnabled?: boolean; // Added type
  onDoublePress?: () => void; // e.g. open the map full screen
  showLocateButton?: boolean; // "back to where I am" button, like Google Maps
  pulseKey?: any; // change it to look up my position again
  locateBottom?: number;
  legendTop?: number;
}) => {
  const { isDarkMode } = useTheme();
  const mapRef = useRef<MapView>(null);

  // My position (only if location permission was already given) — for the pulse and the locate button
  const [me, setMe] = useState<{ latitude: number; longitude: number } | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted) return;
        const last = await Location.getLastKnownPositionAsync();
        if (alive && last) setMe({ latitude: last.coords.latitude, longitude: last.coords.longitude });
        const cur = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (alive && cur) setMe({ latitude: cur.coords.latitude, longitude: cur.coords.longitude });
      } catch {}
    })();
    return () => { alive = false; };
  }, [pulseKey]);

  const EDGE = 0.0005;
  const insideBounds = (p: { latitude: number; longitude: number }) =>
    !mapBoundaries ||
    (p.latitude >= mapBoundaries.southWest.latitude - EDGE && p.latitude <= mapBoundaries.northEast.latitude + EDGE &&
     p.longitude >= mapBoundaries.southWest.longitude - EDGE && p.longitude <= mapBoundaries.northEast.longitude + EDGE);

  // Back to where I am (or to the city view when I'm outside this city)
  const locate = async () => {
    let p = me;
    try {
      let perm = await Location.getForegroundPermissionsAsync();
      if (!perm.granted) perm = await Location.requestForegroundPermissionsAsync();
      if (perm.granted) {
        const cur = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        p = { latitude: cur.coords.latitude, longitude: cur.coords.longitude };
        setMe(p);
      }
    } catch {}
    // When zooming is off, only move the map to you — keep the same zoom
    if (p && insideBounds(p)) {
      if (zoomEnabled) mapRef.current?.animateToRegion({ ...p, latitudeDelta: 0.06, longitudeDelta: 0.06 }, 600);
      else mapRef.current?.animateCamera({ center: { latitude: p.latitude, longitude: p.longitude } }, { duration: 600 });
    }
    else if (region) mapRef.current?.animateToRegion(region, 600);
  };

  // Animate map dynamically when city changes
  useEffect(() => {
    if (region && mapRef.current) {
      mapRef.current.animateToRegion(region, 800);
    }
  }, [region]);

  // Keep the map inside the city: dragged past the border, it slides back to the edge
  const keepInCity = (r: { latitude: number; longitude: number }) => {
    if (!mapBoundaries || insideBounds(r)) return;
    const { northEast, southWest } = mapBoundaries;
    mapRef.current?.animateCamera({
      center: {
        latitude: Math.min(Math.max(r.latitude, southWest.latitude), northEast.latitude),
        longitude: Math.min(Math.max(r.longitude, southWest.longitude), northEast.longitude),
      },
    }, { duration: 300 });
  };

  return (
    <View style={[styles.container, style]}>
      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={region || {
          latitude: 7.4000,
          longitude: 3.8800,
          latitudeDelta: 0.12,
          longitudeDelta: 0.12,
        }}
        minZoomLevel={minZoomLevel} 
        zoomEnabled={zoomEnabled}     // Passed to native map
        scrollEnabled={scrollEnabled} // Passed to native map
        showsUserLocation={false}
        showsMyLocationButton={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        onDoublePress={onDoublePress}
        onRegionChangeComplete={keepInCity}
        userInterfaceStyle={isDarkMode ? "dark" : "light"}
      >
        {me && <UserPulseMarker coordinate={me} />}
        {markers.map((marker, index) => {
          const statusColors = getMarkerStatusColors(marker);

          return (
            <React.Fragment key={marker.id || index}>
              {showCoverage && (
                <Circle
                  center={{ latitude: marker.latitude, longitude: marker.longitude }}
                  radius={1800}
                  fillColor={statusColors.coverage}
                  strokeColor={"transparent"}
                />
              )}

              <Marker
                coordinate={{ latitude: marker.latitude, longitude: marker.longitude }}
                anchor={{ x: 0.5, y: 0.5 }}
                onPress={() => onMarkerPress && onMarkerPress(marker.id)}
                pin={{ size: 14, color: statusColors.solid, border: 2, label: marker.title }}
              >
                <View style={styles.markerWrapper}>
                  <View style={[styles.markerDot, { backgroundColor: statusColors.solid }]} />
                  <Text style={styles.markerText}>{marker.title}</Text>
                </View>
              </Marker>
            </React.Fragment>
          );
        })}
      </MapView>

      {showLocateButton && (
        <TouchableOpacity onPress={locate} activeOpacity={0.85} style={[styles.locateBtn, { bottom: locateBottom, backgroundColor: isDarkMode ? "rgba(18,26,22,0.92)" : "#FFFFFF" }]}>
          <Crosshair size={20} color="#10BE7E" weight="bold" />
        </TouchableOpacity>
      )}

      {showLegend && (
        <View style={[
          styles.legendContainer, 
          { top: legendTop,
            
            backgroundColor: isDarkMode ? "rgba(18, 26, 22, 0.85)" : "rgba(255, 255, 255, 0.85)",
            borderColor: isDarkMode ? "#252C28" : "#F1F5F9"
          }
        ]}>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: STATUS_COLORS.online.solid }]} />
            <Text style={[styles.legendText, { color: isDarkMode ? "#F8FAFC" : "#1E293B" }]}>Power Stable</Text>
          </View>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: STATUS_COLORS.checking.solid }]} />
            <Text style={[styles.legendText, { color: isDarkMode ? "#F8FAFC" : "#1E293B" }]}>Checking</Text>
          </View>
          <View style={[styles.legendRow, { marginBottom: 0 }]}>
            <View style={[styles.legendDot, { backgroundColor: STATUS_COLORS.offline.solid }]} />
            <Text style={[styles.legendText, { color: isDarkMode ? "#F8FAFC" : "#1E293B" }]}>Power Outage</Text>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: "100%",
    height: "100%",
    overflow: "hidden",
  },
  map: {
    ...StyleSheet.absoluteFill,
  },
  markerWrapper: {
    alignItems: "center",
    justifyContent: "center",
  },
  markerDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 3,
  },
  markerText: {
    marginTop: 4,
    fontSize: 10,
    fontFamily: "Chirp-Bold",
    color: "#FFFFFF", 
    textShadowColor: "rgba(0, 0, 0, 0.7)", 
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3, 
  },
  locateBtn: {
    position: "absolute",
    right: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
  },
  // Small key in the very top-left corner, out of the way of the map
  legendContainer: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 3,
  },
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  legendText: {
    fontSize: 9,
    fontFamily: "Chirp-Medium",
  }
});

export default CustomMapView;