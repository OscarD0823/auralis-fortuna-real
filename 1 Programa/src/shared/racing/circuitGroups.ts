import type { CircuitId } from "./circuits.ts";
import { dakarCircuits } from "./dakarCircuits.ts";
import { historicalDakarSeasons } from "./dakarHistory.ts";

export const seasonYears = [2021, 2022, 2023, 2024, 2025, 2026] as const;
export type CircuitYear = typeof seasonYears[number];
type CircuitSeasons = Readonly<Record<CircuitYear, readonly CircuitId[]>>;
type CircuitGroup = { id: string; name: string; ids: readonly CircuitId[]; seasons?: CircuitSeasons };

const seasonGroup = (id: string, name: string, seasons: CircuitSeasons): CircuitGroup => ({
  id, name, seasons, ids: [...new Set(seasonYears.flatMap(year => seasons[year]))],
});

// One entry per distinct layout in race order, even when a venue held several rounds.
export const circuitGroups: readonly CircuitGroup[] = [
  seasonGroup("f1", "Fórmula 1", {
    2021: ["sakhir", "imola", "portimao", "barcelona21", "monaco", "bakou", "paulricard", "spielberg", "silverstone",
      "budapest", "spa", "zandvoort", "monza", "sochi", "istanbul", "austin", "mexico", "brazil", "lusail", "jeddah", "yasmarina"],
    2022: ["sakhir", "jeddah", "melbourne", "imola", "miami", "barcelona21", "monaco", "bakou", "montreal", "silverstone",
      "spielberg", "paulricard", "budapest", "spa", "zandvoort", "monza", "singapore22", "suzuka", "austin", "mexico", "brazil", "yasmarina"],
    2023: ["sakhir", "jeddah", "melbourne", "bakou", "miami", "monaco", "barcelona26", "montreal", "spielberg", "silverstone",
      "budapest", "spa", "zandvoort", "monza", "singapore", "suzuka", "lusail", "austin", "mexico", "brazil", "lasvegas", "yasmarina"],
    2024: ["sakhir", "jeddah", "melbourne", "suzuka", "shanghai", "miami", "imola", "monaco", "montreal", "barcelona26", "spielberg",
      "silverstone", "budapest", "spa", "zandvoort", "monza", "bakou", "singapore", "austin", "mexico", "brazil", "lasvegas", "lusail", "yasmarina"],
    2025: ["melbourne", "shanghai", "suzuka", "sakhir", "jeddah", "miami", "imola", "monaco", "barcelona26", "montreal", "spielberg",
      "silverstone", "spa", "budapest", "zandvoort", "monza", "bakou", "singapore", "austin", "mexico", "brazil", "lasvegas", "lusail", "yasmarina"],
    2026: ["melbourne", "shanghai", "suzuka", "miami", "montreal", "monaco", "barcelona26", "spielberg", "silverstone", "spa", "budapest",
      "zandvoort", "monza", "madrid", "bakou", "sepang", "singapore", "austin", "mexico", "brazil", "lasvegas", "lusail", "yasmarina"],
  }),
  seasonGroup("wec", "Resistencia (WEC)", {
    2021: ["spa", "portimao", "monza", "lemans", "sakhir"],
    2022: ["sebring", "spa", "lemans", "monza", "fuji", "sakhir"],
    2023: ["sebring", "portimao", "spa", "lemans", "monza", "fuji", "sakhir"],
    2024: ["lusail", "imola", "spa", "lemans", "brazil", "austin", "fuji", "sakhir"],
    2025: ["lusail", "imola", "spa", "lemans", "brazil", "austin", "fuji", "sakhir"],
    2026: ["imola", "spa", "lemans", "brazil", "austin", "fuji", "lusail", "sakhir"],
  }),
  seasonGroup("indy", "IndyCar", {
    2021: ["barber", "stpetersburg", "texasoval", "indianapolisroad", "indianapolisoval", "belleisle", "roadamerica", "midohio",
      "nashvillestreet", "gateway", "portland", "lagunaseca", "longbeach"],
    2022: ["stpetersburg", "texasoval", "longbeach", "barber", "indianapolisroad", "indianapolisoval", "belleisle", "roadamerica",
      "midohio", "toronto", "iowaspeedway", "nashvillestreet", "gateway", "portland", "lagunaseca"],
    2023: ["stpetersburg", "texasoval", "longbeach", "barber", "indianapolisroad", "indianapolisoval", "detroit", "roadamerica",
      "midohio", "toronto", "iowaspeedway", "nashvillestreet", "gateway", "portland", "lagunaseca"],
    2024: ["stpetersburg", "thermal", "longbeach", "barber", "indianapolisroad", "indianapolisoval", "detroit", "roadamerica",
      "lagunaseca", "midohio", "iowaspeedway", "toronto", "gateway", "portland", "milwaukee", "nashville"],
    2025: ["stpetersburg", "thermal", "longbeach", "barber", "indianapolisroad", "indianapolisoval", "detroit", "gateway",
      "roadamerica", "midohio", "iowaspeedway", "toronto", "lagunaseca", "portland", "milwaukee", "nashville"],
    2026: ["stpetersburg", "phoenix", "arlington", "barber", "longbeach", "indianapolisroad", "indianapolisoval", "detroit",
      "gateway", "roadamerica", "midohio", "nashville", "portland", "markham", "washingtondc", "milwaukee", "lagunaseca"],
  }),
  // Formula E uses the year in which the season ends.
  seasonGroup("fe", "Fórmula E", {
    2021: ["diriyah", "romeeur", "valenciae", "monacoe21", "puebla", "brooklyn", "london21", "berlin21", "berlinreverse"],
    2022: ["diriyah", "mexicoe", "romeeur", "monaco", "berlin21", "berlinreverse", "jakarta", "marrakech", "brooklyn", "london22", "seoul"],
    2023: ["mexicoechicane", "diriyah", "hyderabad", "capetown", "saopauloe", "berlin21", "monaco", "jakarta", "portlandfe", "romeeur", "london23"],
    2024: ["mexicoechicane", "diriyah", "saopauloe", "tokyo24", "misanoe", "monaco", "berlin24", "shanghaie", "portlandfe", "london23"],
    2025: ["saopauloe", "mexicoechicane", "jeddahe", "homestead", "monaco", "tokyo", "shanghaie", "jakarta", "berlintermpelhof", "london23"],
    2026: ["saopauloe", "mexicoe", "miamie", "jeddahe", "jarama", "berlintermpelhof", "monaco", "sanya", "shanghaie", "tokyo", "londonexcel"],
  }),
  { id: "fe27", name: "Sedes de Fórmula E · 2026/27", ids: [
    "mexicoe", "austin", "miamie", "saopauloe", "sanya", "jeddahe", "monaco", "berlintermpelhof", "brandshatch", "zandvoort", "jarama", "shanghaie", "tokyo",
  ] },
  seasonGroup("motogp", "MotoGP", {
    2021: ["lusail", "portimao", "jerez", "bugatti", "mugello", "barcelona26", "sachsenring", "assen", "spielberg", "silverstone",
      "aragon", "misano", "austin", "valencia"],
    2022: ["lusail", "mandalika", "termas", "austin", "portimao", "jerez", "bugatti", "mugello", "barcelona26", "sachsenring", "assen",
      "silverstone", "spielbergmoto", "misano", "aragon", "motegi", "buriram", "phillipisland", "sepang", "valencia"],
    2023: ["portimao", "termas", "austin", "jerez", "bugatti", "mugello", "sachsenring", "assen", "silverstone", "spielbergmoto",
      "barcelona26", "misano", "buddh", "motegi", "mandalika", "phillipisland", "buriram", "sepang", "lusail", "valencia"],
    2024: ["lusail", "portimao", "austin", "jerez", "bugatti", "barcelona26", "mugello", "assen", "sachsenring", "silverstone",
      "spielbergmoto", "aragon", "misano", "mandalika", "motegi", "phillipisland", "buriram", "sepang"],
    2025: ["buriram", "termas", "austin", "lusail", "jerez", "bugatti", "silverstone", "aragon", "mugello", "assen", "sachsenring", "brno",
      "spielbergmoto", "balaton", "barcelona26", "misano", "motegi", "mandalika", "phillipisland", "sepang", "portimao", "valencia"],
    2026: ["buriram", "goiania", "austin", "jerez", "bugatti", "barcelona26", "mugello", "balaton", "brno", "assen", "sachsenring",
      "silverstone", "aragon", "misano", "spielbergmoto", "motegi", "mandalika", "phillipisland", "sepang", "lusail", "portimao", "valencia"],
  }),
  seasonGroup("dakar", "Dakar · etapas adaptadas", {
    ...historicalDakarSeasons,
    2026: Object.keys(dakarCircuits) as (keyof typeof dakarCircuits)[],
  }),
  { id: "nurburgring", name: "Nürburgring", ids: [
    "nurtrack", "nurtouristen", "nurgp", "nurgpf1", "nurgpdtm", "nursprint", "nursprintf1", "nursprintdtm", "nurmullenbach",
    "nur24h", "nurnls", "nurfull", "nurrallycross", "nursteilst",
    "nur1927", "nurnord1927", "nursud1927", "nurbeton1927", "nur1967", "nurnord1967", "nur1984gp", "nur1995gp",
  ] },
];
