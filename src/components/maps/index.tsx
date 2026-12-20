// src/components/maps/index.tsx — every map in the app comes from here, and every one is Google Maps.
// Android and our own iPhone builds: the built-in Google map (react-native-maps).
// Expo Go on iPhone: since SDK 58 it no longer contains Google's map, so Google's web map is shown instead.
import React, { forwardRef } from "react";
import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import RNMapView, {
  Marker as RNMarker, Polyline as RNPolyline, Circle as RNCircle, PROVIDER_GOOGLE,
  type MapViewProps, type MapMarkerProps,
} from "react-native-maps";
import GoogleWebMap, { WebCircle, WebMarker, WebPolyline } from "./GoogleWebMap";

const useWebMap = Platform.OS === "ios" && Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

// How a pin looks on the web map, which can't show a marker's own children
export interface Pin { size?: number; color: string; border?: number; icon?: string; iconSize?: number; text?: string; label?: string }

// Always give both zoom limits: on iPhone a missing one is sent to Google as 0, and "closest 0, furthest 10" closes the app
const NativeMap = forwardRef<RNMapView, MapViewProps>((props, ref) => (
  <RNMapView {...props} minZoomLevel={props.minZoomLevel ?? 2} maxZoomLevel={props.maxZoomLevel ?? 21} ref={ref} provider={PROVIDER_GOOGLE} />
));
const NativeMarker = ({ pin: _pin, ...props }: MapMarkerProps & { pin?: Pin }) => <RNMarker {...props} />;

type MapView = RNMapView;
const MapView = (useWebMap ? GoogleWebMap : NativeMap) as typeof NativeMap;
export const Marker = (useWebMap ? WebMarker : NativeMarker) as typeof NativeMarker;
export const Polyline = (useWebMap ? WebPolyline : RNPolyline) as typeof RNPolyline;
export const Circle = (useWebMap ? WebCircle : RNCircle) as typeof RNCircle;

export default MapView;
