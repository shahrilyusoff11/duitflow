// Keep explicit wallet hints out of the transaction description. Only a
// salary with an amount may use "masuk" so payday preferences still work.
export function walletEntry(text: string) {
  const phrase = text.trim().replace(/[.!]+$/, "").replace(/\s+/g, " ");
  const salary = /^(gaji|salary|bonus|income) (?:masuk|into) (.+?) (rm\s*[\d,.]+)$/i.exec(phrase);
  if (salary) return { body: salary[1] + " " + salary[3], name: salary[2] };
  const entry = /^(.+?) (?:guna|pakai|using) (.+)$/i.exec(phrase)
    ?? /^((?:gaji|salary|bonus|income) (?:rm\s*)?[\d,.]+) (?:masuk|into) (.+)$/i.exec(phrase);
  return entry ? { body: entry[1], name: entry[2] } : undefined;
}
