export const categoryIcons = [
  "food",
  "car",
  "receipt",
  "home",
  "health",
  "ticket",
  "briefcase",
  "wallet",
  "book",
  "chat",
  "sparkle",
  "tag",
  "pin",
  "chart",
  "calendar",
  "sun",
  "moon",
  "income",
  "expense",
] as const;
export const categoryColours = ["mint", "sun", "peach", "lilac", "sand", "iris"] as const;

export function suggestedIcon(name: string, income = false) {
  if (/makan|kopi|food|coffee|grocer|dapur|restoran/i.test(name)) return "food";
  if (/petrol|tol|kereta|motor|car|fuel|pengangkutan|transport/i.test(name)) return "car";
  if (/bil|utilit|internet|paylater/i.test(name)) return "receipt";
  if (/rumah|rent|home|sewa/i.test(name)) return "home";
  if (/kesihatan|health|klinik|ubat|farmasi/i.test(name)) return "health";
  if (/hiburan|wayang|movie|entertainment/i.test(name)) return "ticket";
  if (/gaji|salary|kerja/i.test(name)) return "briefcase";
  if (/pendapatan|income|bonus|tabung/i.test(name)) return "wallet";
  if (/sekolah|buku|book|education/i.test(name)) return "book";
  if (/travel|cuti|trip/i.test(name)) return "pin";
  return income ? "income" : "expense";
}
