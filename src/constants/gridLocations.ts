// Every Strompulse device, keyed by its exact node name under PowerMonitor in Firebase.
// The devices report 0,0 as their location, so lat/lng are each area's Google Maps pin (Ibadan).
// Every device has its own area name, so no two devices share a name.
export const DEVICE_LOCATIONS: Record<string, { name: string; type: string; lat: number; lng: number; roads: string[] }> = {
  "STROM001": { name: "Jericho", type: "estate", lat: 7.3963254, lng: 3.8643952, roads: ["Jericho GRA", "Kudeti", "Onireke"] },
  "STROM002": { name: "Agodi GRA", type: "estate", lat: 7.4104759, lng: 3.914437, roads: ["Parliament Road", "Secretariat", "Ikolaba"] },
  "STROM003": { name: "Bodija", type: "estate", lat: 7.4172369, lng: 3.8982059, roads: ["Awolowo Avenue", "Osuntokun Avenue", "Bodija Market"] },
  "STROM004": { name: "Challenge", type: "area", lat: 7.3458035, lng: 3.8794919, roads: ["Molete", "Felele", "Lagos-Ibadan Road"] },
  "STROM005": { name: "Mokola", type: "area", lat: 7.4050561, lng: 3.8896899, roads: ["Mokola Road", "Sabo", "Queen Elizabeth Road"] },
  "STROM006": { name: "Oluyole Estate", type: "estate", lat: 7.3606334, lng: 3.8411389, roads: ["Oluyole", "Alalubosa"] },
  "STROM007": { name: "Ring Road", type: "area", lat: 7.3611905, lng: 3.8678863, roads: ["MKO Abiola Way", "Adeoyo", "Liberty Stadium"] },
  "STROM008": { name: "Agbowo", type: "area", lat: 7.4452686, lng: 3.9139109, roads: ["UI Road", "Agbowo Shopping Complex"] },
  "STROM009": { name: "Dugbe", type: "area", lat: 7.387562, lng: 3.8795305, roads: ["Dugbe Market", "Cocoa House"] },
  "STROM010": { name: "Apata", type: "area", lat: 7.3871708, lng: 3.8355484, roads: ["Apata", "Abeokuta Road"] },
  "STROM011": { name: "Sango", type: "area", lat: 7.433333, lng: 3.883333, roads: ["Sango", "Polytechnic Road"] },
  "STROM012": { name: "Ojoo", type: "area", lat: 7.4685604, lng: 3.9129555, roads: ["Ojoo", "Alaka", "Oyo Road"] },

  // Named devices — Google Maps pins, Ibadan
  "AERODROME": { name: "Aerodrome GRA, Samonda", type: "estate", lat: 7.4301342, lng: 3.9057, roads: ["Aerodrome", "Samonda", "Aerodrome GRA"] },
  "CARLTONGATE": { name: "Carlton Gate Estate", type: "estate", lat: 7.4273305, lng: 3.9617431, roads: ["Akobo", "Carlton Gate"] },
  "Eleyele": { name: "Eleyele", type: "area", lat: 7.4133304, lng: 3.8629852, roads: ["Eleyele Road", "Eleyele Dam"] },
  "KolapoIsholaEstate": { name: "Kolapo Ishola Estate", type: "estate", lat: 7.423275, lng: 3.9597871, roads: ["Kolapo Ishola GRA", "Ranch Avenue", "Akobo"] },
  "MONATAN": { name: "Monatan", type: "area", lat: 7.4082202, lng: 3.9650177, roads: ["Iwo Road", "Monatan Junction"] },
};

export const CITIES = [
  { name: "Ibadan", available: true },
  { name: "Lagos", available: false },
  { name: "Abuja", available: false },
  { name: "Port Harcourt", available: false },
  { name: "Abeokuta", available: false },
  { name: "Osogbo", available: false },
  { name: "Ilorin", available: false },
];