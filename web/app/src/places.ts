// Where each demo bridge sits, and a sketch of the South Bay behind them. Real places, approximate points; the bridges are invented.
// Coordinates are [lat, lng]. Live bridges without a point simply get no pin.
export type LL = [number, number];

export const POINTS: Record<string, LL> = {
  "33-0142": [37.3345, -121.8615], // Story Rd over Coyote Creek
  "33-0177": [37.3175, -121.8925], // Lincoln Ave over Caltrain
  "33-0201": [37.3195, -121.9325], // Bascom Ave over I-280
  "33-0233": [37.2655, -121.8745], // Almaden Rd over Guadalupe River
  "33-0250": [37.3095, -121.8865], // Willow St over Guadalupe River
  "33-0255": [37.3265, -121.7905], // Quimby Rd over Thompson Creek
  "33-0262": [37.3705, -121.9115], // Skyport Dr over SR 87
  "33-0310": [37.3145, -121.8455], // Tully Rd over Coyote Creek
  "33-0315": [37.3015, -121.8125], // Capitol Expwy over Silver Creek
  "33-0322": [37.2945, -121.9325], // Hamilton Ave over Los Gatos Creek
  "33-0330": [37.2855, -121.8815], // Curtner Ave over Guadalupe River
  "33-0338": [37.3335, -121.9015], // Julian St over Caltrain
  "33-0341": [37.2475, -121.9115], // Camden Ave over SR 85
  "33-0346": [37.2725, -121.8645], // Hillsdale Ave over Canoas Creek
  "33-0352": [37.3945, -121.9405], // Montague Expwy over Guadalupe River
  "33-0360": [37.2635, -121.9035], // Branham Ln over Ross Creek
  "33-0364": [37.3045, -121.8545], // Senter Rd over UP rail line
  "33-0371": [37.4245, -121.9745], // Gold St over Alviso Slough
  "33-0377": [37.2525, -121.8155], // Blossom Hill Rd over Coyote Creek
};

/** The frame the sketch covers. */
export const BOX = { n: 37.44, s: 37.235, w: -122.06, e: -121.72 };

export const WATER: LL[][] = [
  // Guadalupe River
  [[37.15, -121.86], [37.20, -121.868], [37.235, -121.872], [37.255, -121.873], [37.285, -121.882], [37.31, -121.887], [37.333, -121.898], [37.355, -121.914], [37.38, -121.93], [37.40, -121.946], [37.425, -121.972], [37.47, -121.99]],
  // Coyote Creek
  [[37.15, -121.74], [37.20, -121.775], [37.235, -121.80], [37.255, -121.815], [37.29, -121.835], [37.315, -121.846], [37.335, -121.862], [37.36, -121.878], [37.39, -121.905], [37.42, -121.932], [37.46, -121.955]],
  // Los Gatos Creek
  [[37.15, -122.0], [37.20, -121.985], [37.235, -121.962], [37.26, -121.946], [37.294, -121.932], [37.318, -121.913], [37.331, -121.901]],
];

/** The Bay's southern edge, top left. Closed shape. */
export const BAY: LL[] = [[37.55, -122.2], [37.43, -122.2], [37.418, -122.07], [37.41, -122.03], [37.413, -121.99], [37.42, -121.965], [37.43, -121.945], [37.47, -121.93], [37.55, -121.95]];

export const ROADS: { name: string; at: LL; path: LL[] }[] = [
  { name: "101", at: [37.385, -121.925], path: [[37.15, -121.68], [37.20, -121.74], [37.235, -121.778], [37.30, -121.822], [37.34, -121.862], [37.37, -121.902], [37.395, -121.955], [37.41, -122.005], [37.425, -122.07], [37.44, -122.15]] },
  { name: "280", at: [37.316, -121.965], path: [[37.335, -121.858], [37.322, -121.89], [37.316, -121.94], [37.32, -122.005], [37.30, -122.07], [37.29, -122.15]] },
  { name: "880", at: [37.37, -121.895], path: [[37.316, -121.944], [37.34, -121.925], [37.37, -121.906], [37.52, -121.89]] },
  { name: "87", at: [37.352, -121.903], path: [[37.20, -121.85], [37.247, -121.866], [37.30, -121.883], [37.33, -121.894], [37.37, -121.911]] },
  { name: "85", at: [37.248, -121.94], path: [[37.29, -121.65], [37.27, -121.72], [37.256, -121.79], [37.25, -121.86], [37.247, -121.92], [37.262, -121.97], [37.28, -122.005], [37.30, -122.07], [37.32, -122.15]] },
];

export const LABELS: { text: string; at: LL }[] = [
  { text: "Downtown", at: [37.346, -121.878] },
  { text: "Alviso", at: [37.432, -121.962] },
  { text: "Airport", at: [37.36, -121.935] },
];
