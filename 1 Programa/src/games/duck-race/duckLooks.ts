const duckLooks = [
  {
    id: "mallard", label: "Ánade real", body: "#c4bdad", wing: "#8e847a", feather: "#446589",
    tail: "#605953", breast: "#804c37", head: "#285d4c", bill: "#d4aa4d", billLower: "#80512e", trim: "#e8e2d3",
    length: 1, bulk: 1, neck: 1,
  },
  {
    id: "mandarin", label: "Mandarín", body: "#b98356", wing: "#725045", feather: "#c77939",
    tail: "#493e40", breast: "#693f5b", head: "#426158", bill: "#cd6248", billLower: "#782d2c", trim: "#f9e8ce",
    length: .92, bulk: .91, neck: .95,
  },
  {
    id: "pekin", label: "Pato de Pekín", body: "#f2e5c7", wing: "#d7c7ae", feather: "#fff4dc",
    tail: "#d9ccb6", breast: "#f4e5c6", head: "#f5e9d1", bill: "#ed993d", billLower: "#a95926", trim: "#fff1cf",
    length: 1.04, bulk: 1.13, neck: 1.16,
  },
  {
    id: "tufted", label: "Porrón moñudo", body: "#45474b", wing: "#e1ddd2", feather: "#2e333c",
    tail: "#31343c", breast: "#373740", head: "#383143", bill: "#91a9b5", billLower: "#4f6570", trim: "#d8b648",
    length: .92, bulk: .98, neck: .91,
  },
] as const;

export function duckLook(number: number) {
  return duckLooks[(number - 1) % duckLooks.length];
}
