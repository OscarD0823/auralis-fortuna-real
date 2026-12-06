const landscapes = {
  coast: [
    [-74, 10], [-85, -15], [-70, -37], [-40, -47], [-13, -36], [15, -45], [51, -33],
    [78, -10], [72, 10], [49, 19], [26, 18], [3, 30], [-18, 23], [-45, 34], [-67, 27],
  ],
  canyons: [
    [-95, 13], [-81, -13], [-92, -30], [-65, -53], [-39, -56], [-22, -39], [-29, -18],
    [-10, -11], [5, -29], [31, -42], [59, -33], [82, -49], [101, -34], [91, -13], [71, 4],
    [84, 32], [69, 47], [38, 39], [12, 53], [-11, 38], [-32, 54], [-64, 44],
  ],
  dunes: [
    [-89, -10], [-74, -39], [-57, -52], [-38, -44], [-24, -25], [-4, -33], [9, -59], [35, -62],
    [56, -41], [47, -19], [66, -7], [88, -19], [105, 3], [96, 31], [65, 49], [34, 42],
    [21, 25], [9, 48], [-17, 56], [-39, 40], [-65, 45], [-83, 26],
  ],
  plateau: [
    [-109, -4], [-88, -28], [-51, -39], [-26, -31], [-3, -41], [36, -46], [80, -33], [108, -10],
    [94, 11], [66, 26], [40, 24], [6, 39], [-25, 48], [-51, 34], [-78, 41], [-102, 21],
  ],
  rocks: [
    [-92, 2], [-78, -11], [-88, -28], [-70, -53], [-43, -42], [-29, -49], [-9, -30],
    [4, -36], [21, -53], [41, -37], [67, -43], [93, -23], [73, -3], [96, 19], [70, 39],
    [38, 22], [20, 44], [-7, 39], [-28, 50], [-53, 33], [-79, 37],
  ],
  marathon: [
    [-111, -8], [-86, -36], [-55, -50], [-35, -32], [-13, -46], [7, -55], [31, -48],
    [47, -23], [70, -20], [70, -51], [99, -48], [112, -18], [102, 17], [80, 38], [58, 25],
    [40, 44], [12, 53], [-15, 45], [-30, 22], [-53, 24], [-72, 49], [-98, 38],
  ],
} as const;

type DakarStage = readonly [id: string, name: string, km: number, terrain: keyof typeof landscapes];

// The published route and stage updates guide the playable loops for the main rally.
const stages = {
  2021: [
    ["dakar2100", "Prólogo · Yeda", 11, "coast"],
    ["dakar2101", "Etapa 1 · Yeda–Bisha", 277, "rocks"],
    ["dakar2102", "Etapa 2 · Bisha–Wadi ad-Dawasir", 457, "dunes"],
    ["dakar2103", "Etapa 3 · Wadi ad-Dawasir", 403, "dunes"],
    ["dakar2104", "Etapa 4 · Wadi ad-Dawasir–Riad", 337, "plateau"],
    ["dakar2105", "Etapa 5 · Riad–Al Qaisumah", 456, "rocks"],
    ["dakar2106", "Etapa 6 · Al Qaisumah–Ha’il", 348, "dunes"],
    ["dakar2107", "Etapa 7 · Ha’il–Sakaka", 471, "marathon"],
    ["dakar2108", "Etapa 8 · Sakaka–Neom", 375, "canyons"],
    ["dakar2109", "Etapa 9 · Neom", 465, "coast"],
    ["dakar2110", "Etapa 10 · Neom–AlUla", 342, "canyons"],
    ["dakar2111", "Etapa 11 · AlUla–Yanbu", 464, "rocks"],
    ["dakar2112", "Etapa 12 · Yanbu–Yeda", 225, "coast"],
  ],
  2022: [
    ["dakar2200", "Prólogo 1A · Yeda–Ha’il", 19, "dunes"],
    ["dakar2201", "Etapa 1B · Ha’il", 333, "canyons"],
    ["dakar2202", "Etapa 2 · Ha’il–Al Qaisumah", 338, "dunes"],
    ["dakar2203", "Etapa 3 · Al Qaisumah", 255, "dunes"],
    ["dakar2204", "Etapa 4 · Al Qaisumah–Riad", 465, "plateau"],
    ["dakar2205", "Etapa 5 · Riad", 348, "rocks"],
    ["dakar2206", "Etapa 6 · Riad", 421, "plateau"],
    ["dakar2207", "Etapa 7 · Riad–Al Duwadimi", 401, "dunes"],
    ["dakar2208", "Etapa 8 · Al Duwadimi–Wadi ad-Dawasir", 394, "canyons"],
    ["dakar2209", "Etapa 9 · Wadi ad-Dawasir", 287, "dunes"],
    ["dakar2210", "Etapa 10 · Wadi ad-Dawasir–Bisha", 374, "canyons"],
    ["dakar2211", "Etapa 11 · Bisha", 345, "rocks"],
    ["dakar2212", "Etapa 12 · Bisha–Yeda", 163, "coast"],
  ],
  2023: [
    ["dakar2300", "Prólogo · Sea Camp", 13, "coast"],
    ["dakar2301", "Etapa 1 · Sea Camp", 368, "coast"],
    ["dakar2302", "Etapa 2 · Sea Camp–AlUla", 430, "canyons"],
    ["dakar2303", "Etapa 3 · AlUla–Ha’il", 377, "rocks"],
    ["dakar2304", "Etapa 4 · Ha’il", 425, "dunes"],
    ["dakar2305", "Etapa 5 · Ha’il", 373, "dunes"],
    ["dakar2306", "Etapa 6 · Ha’il–Riad", 357, "plateau"],
    ["dakar2307", "Etapa 7 · Riad–Al Duwadimi", 333, "marathon"],
    ["dakar2308", "Etapa 8 · Al Duwadimi–Riad", 345, "canyons"],
    ["dakar2309", "Etapa 9 · Riad–Haradh", 358, "rocks"],
    ["dakar2310", "Etapa 10 · Haradh–Shubaytah", 114, "dunes"],
    ["dakar2311", "Etapa 11 · Shubaytah–Empty Quarter", 274, "marathon"],
    ["dakar2312", "Etapa 12 · Empty Quarter–Shubaytah", 185, "dunes"],
    ["dakar2313", "Etapa 13 · Shubaytah–Al Hofuf", 154, "plateau"],
    ["dakar2314", "Etapa 14 · Al Hofuf–Dammam", 136, "coast"],
  ],
  2024: [
    ["dakar2400", "Prólogo · AlUla", 28, "canyons"],
    ["dakar2401", "Etapa 1 · AlUla–Al Henakiyah", 405, "rocks"],
    ["dakar2402", "Etapa 2 · Al Henakiyah–Al Duwadimi", 463, "canyons"],
    ["dakar2403", "Etapa 3 · Al Duwadimi–Al Salamiya", 440, "marathon"],
    ["dakar2404", "Etapa 4 · Al Salamiya–Al Hofuf", 299, "plateau"],
    ["dakar2405", "Etapa 5 · Al Hofuf–Shubaytah", 118, "dunes"],
    ["dakar2406", "Etapa 6 · Shubaytah, 48 h", 532, "marathon"],
    ["dakar2407", "Etapa 7 · Riad–Al Duwadimi", 483, "rocks"],
    ["dakar2408", "Etapa 8 · Al Duwadimi–Ha’il", 458, "canyons"],
    ["dakar2409", "Etapa 9 · Ha’il–AlUla", 417, "dunes"],
    ["dakar2410", "Etapa 10 · AlUla", 371, "canyons"],
    ["dakar2411", "Etapa 11 · AlUla–Yanbu", 480, "rocks"],
    ["dakar2412", "Etapa 12 · Yanbu", 175, "coast"],
  ],
  2025: [
    ["dakar2500", "Prólogo · Bisha", 29, "rocks"],
    ["dakar2501", "Etapa 1 · Bisha", 412, "rocks"],
    ["dakar2502", "Etapa 2 · Bisha, 48 h", 965, "marathon"],
    ["dakar2503", "Etapa 3 · Bisha–Al Henakiyah", 496, "canyons"],
    ["dakar2504", "Etapa 4 · Al Henakiyah–AlUla", 415, "marathon"],
    ["dakar2505", "Etapa 5 · AlUla–Ha’il", 428, "plateau"],
    ["dakar2506", "Etapa 6 · Ha’il–Al Duwadimi", 606, "dunes"],
    ["dakar2507", "Etapa 7 · Al Duwadimi", 481, "canyons"],
    ["dakar2508", "Etapa 8 · Al Duwadimi–Riad", 487, "plateau"],
    ["dakar2509", "Etapa 9 · Riad–Haradh", 357, "plateau"],
    ["dakar2510", "Etapa 10 · Haradh–Shubaytah", 119, "dunes"],
    ["dakar2511", "Etapa 11 · Shubaytah", 280, "dunes"],
    ["dakar2512", "Etapa 12 · Shubaytah", 134, "dunes"],
  ],
} as const satisfies Record<number, readonly DakarStage[]>;

export type HistoricalDakarYear = keyof typeof stages;
type HistoricalDakarId = (typeof stages)[HistoricalDakarYear][number][0];

function adaptStage(year: HistoricalDakarYear, stage: DakarStage, index: number) {
  const [, name, km, terrain] = stage;
  const scale = 5 + 9 * Math.sqrt(km / 500);
  const phase = (year - 2021) * 1.13 + index * .49;
  const width = 1 + .16 * Math.sin(phase);
  const depth = 1 + .20 * Math.cos(phase);
  const points = landscapes[terrain].map(([x, z]) => [
    (x * width + Math.sin(z / 24 + phase) * 8) * scale,
    (z * depth + Math.sin(x / 29 + phase) * 10) * scale,
  ]);
  return { name: `${year} · ${name}`, terrain: "dry" as const, points, note: "Etapa adaptada a un circuito" };
}

export const historicalDakarCircuits = {} as Record<HistoricalDakarId, ReturnType<typeof adaptStage>>;
export const historicalDakarSeasons = {} as Record<HistoricalDakarYear, readonly HistoricalDakarId[]>;

for (const year of Object.keys(stages).map(Number) as HistoricalDakarYear[]) {
  const edition = stages[year];
  historicalDakarSeasons[year] = edition.map(([id]) => id);
  for (const [index, stage] of edition.entries()) {
    historicalDakarCircuits[stage[0]] = adaptStage(year, stage, index);
  }
}
