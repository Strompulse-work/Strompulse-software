// Every StromPulse device, keyed by its exact node name under PowerMonitor in Firebase.
//  • STROM001–STROM012 are shown by their device ID (their old area names now belong to the
//    newer devices placed in those areas, e.g. Eleyele and Monatan).
//  • Named devices (AERODROME, CARLTONGATE, Eleyele, KolapoIsholaEstate, MONATAN) are shown by their
//    area name. The devices report 0,0 as their location, so lat/lng are the area's Google Maps pin.
export const DEVICE_LOCATIONS: Record<string, { name: string; type: string; lat: number; lng: number; roads: string[] }> = {
  "STROM001": { name: "STROM001", type: "estate", lat: 7.3970, lng: 3.8650, roads: ["Kudeti", "Onireke", "Jericho GRA"] },
  "STROM002": { name: "STROM002", type: "estate", lat: 7.4080, lng: 3.9050, roads: ["Parliament", "Secretariat", "Ikolaba"] },
  "STROM003": { name: "STROM003", type: "estate", lat: 7.4100, lng: 3.9000, roads: ["Awolowo Road", "Osuntokun", "Housing Corp"] },
  "STROM004": { name: "STROM004", type: "area", lat: 7.3600, lng: 3.8800, roads: ["Ring Rd", "Lagos Ibadan Exp", "Molete"] },
  "STROM005": { name: "STROM005", type: "area", lat: 7.3950, lng: 3.8850, roads: ["Sabo", "Queen Elizabeth Road", "Oremeji"] },
  "STROM006": { name: "STROM006", type: "estate", lat: 7.3500, lng: 3.8650, roads: ["Mobil", "Adeoyo", "Ring Road"] },
  "STROM007": { name: "STROM007", type: "area", lat: 7.3650, lng: 3.8600, roads: ["State Hospital", "Liberty Stadium", "Oni and Sons"] },
  "STROM008": { name: "STROM008", type: "school", lat: 7.4420, lng: 3.9000, roads: ["Bello", "Tafawa Balewa Way", "Agbowa"] },
  "STROM009": { name: "STROM009", type: "area", lat: 7.3750, lng: 3.8950, roads: ["Bere", "Oja Oba Market", "Oje"] },
  "STROM010": { name: "STROM010", type: "area", lat: 7.4050, lng: 3.8550, roads: ["Waterworks", "Jericho Rd", "Polytechnic Rd"] },
  "STROM011": { name: "STROM011", type: "area", lat: 7.3880, lng: 3.8750, roads: ["New Ife Road", "Old Ife Road"] },
  "STROM012": { name: "STROM012", type: "area", lat: 7.3780, lng: 3.9100, roads: ["Oyo Road", "Agbowo Road"] },

  // Named devices — Google Maps pins, Ibadan
  "AERODROME": { name: "Aerodrome GRA, Samonda", type: "estate", lat: 7.4301342, lng: 3.9057, roads: ["Aerodrome", "Samonda", "Aerodrome GRA"] },
  "CARLTONGATE": { name: "Carlton Gate Estate", type: "estate", lat: 7.4273305, lng: 3.9617431, roads: ["Akobo", "Carlton Gate"] },
  "Eleyele": { name: "Eleyele", type: "area", lat: 7.4133304, lng: 3.8629852, roads: ["Eleyele Road", "Eleyele Dam"] },
  "KolapoIsholaEstate": { name: "Kolapo Ishola Estate", type: "estate", lat: 7.423275, lng: 3.9597871, roads: ["Kolapo Ishola GRA", "Ranch Avenue", "Akobo"] },
  "MONATAN": { name: "Monatan", type: "area", lat: 7.4082202, lng: 3.9650177, roads: ["Iwo Road", "Monatan Junction"] },
};

export const CITIES = [
  { name: "Ibadan", available: true },
  { name: "Abuja", available: false },
  { name: "Port Harcourt", available: false },
  { name: "Abeokuta", available: false },
  { name: "Osogbo", available: false },
  { name: "Ilorin", available: false },
];