export const themes = Object.freeze({
  asia: { names: ["亚洲", "アジア", "Asia"], cover: "#742c30", edge: "#2c192b", foil: "#f3c876", paper: "#f7e6ca", ink: "#822f3d", border: "cloud" },
  europe: { names: ["欧洲", "ヨーロッパ", "Europe"], cover: "#593143", edge: "#281d2b", foil: "#d9be87", paper: "#f2e8db", ink: "#69425c", border: "shield" },
  africa: { names: ["非洲", "アフリカ", "Africa"], cover: "#8e542b", edge: "#40251a", foil: "#f7ce8e", paper: "#f4e2c3", ink: "#805227", border: "sun" },
  "north-america": { names: ["北美洲", "北アメリカ", "North America"], cover: "#294358", edge: "#151e2d", foil: "#eeb78b", paper: "#ece8d6", ink: "#33536a", border: "woodcut" },
  "south-america": { names: ["南美洲", "南アメリカ", "South America"], cover: "#246650", edge: "#142e2a", foil: "#f0ce71", paper: "#eee7ca", ink: "#315e3e", border: "leaf" },
  oceania: { names: ["大洋洲", "オセアニア", "Oceania"], cover: "#256780", edge: "#162c46", foil: "#ffbc9e", paper: "#e9eeeb", ink: "#316979", border: "wave" },
  antarctica: { names: ["南极洲纪念册", "南極記念パスポート", "Antarctica commemorative passport"], cover: "#476d89", edge: "#263950", foil: "#f0f5f8", paper: "#ecf1f5", ink: "#466479", border: "ice" },
  archive: { cover: "#174432", edge: "#0d2820", foil: "#e8cc86", paper: "#f5e8cf", ink: "#8c4838", border: "archive" }
});
export const continents = Object.freeze(Object.keys(themes).filter((key) => key !== "archive"));
export const starterContinents = Object.freeze(continents.filter((key) => key !== "antarctica"));

export function themeName(id, locale) {
  return themes[id]?.names?.[["zh-CN", "ja-JP", "en-US"].indexOf(locale)] || themes[id]?.names?.[0] || "";
}

export const watermarks = Object.freeze({
  asia: ["asia", "silk-route", "tea", "spice", "rice-field", "street-food", "roof", "table"],
  europe: ["europe", "bread", "vineyard", "cafe", "tiles", "cheese", "europe-port", "arch"],
  africa: ["africa", "dunes", "millet", "coffee", "market", "clay", "grass", "coast-trade"],
  "north-america": ["north-america", "maple", "corn", "smoke", "pacific", "mountains", "farm-stall", "rail"],
  "south-america": ["south-america", "andes", "coffee-branch", "chilli", "cacao", "tropical-leaf", "roots", "river"],
  oceania: ["oceania", "navigation", "swell", "islands", "shell", "marine", "fern", "south-stars"],
  antarctica: ["antarctica", "crystals", "glacier", "aurora", "penguin", "station", "polar-sea", "journey"]
});
