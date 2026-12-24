// Manual only. These messages are synthetic, and no database is opened.
import { interpretChat } from "../src/lib/ai/chat";
import { continuationSchema, freeChatSchema } from "../src/lib/ai/assistant";
import { prepareDialogue, type Dialogue } from "../src/lib/ai/dialogue";
import { genericCategoryNames, prepareAiInput } from "../src/lib/ai/input";
import { deepseekProvider } from "../src/lib/ai/provider";
import { AI_TIMEOUT_MS, getAiConfig } from "../src/lib/config/ai";

if (process.env.CI) throw new Error("Manual provider checks are disabled in CI");
const config = getAiConfig(process.env);
if (!config) {
  console.log("Skipped: DeepSeek Flash is not configured.");
  process.exit(0);
}

const cases = [
  { name: "Casual Malay", text: "Duit aku bocor kat mana bulan ni?", expected: "top_categories" },
  { name: "Mixed Malay and English", text: "Kategori apa paling banyak aku spend?", expected: "top_categories" },
  { name: "English", text: "Which outgoings took the biggest chunk of my money last month?", expected: "top_categories" },
  { name: "Month follow-up", text: "Kalau untuk bulan yang lepas pulak?", expected: "last_month" },
  { name: "Contextual payment", text: "I've already settled that installment.", expected: "bill_context_proposal" },
];
const provider = deepseekProvider(config.DEEPSEEK_API_KEY);
const now = new Date("2026-11-19T04:00:00Z");
for (const { name, text, expected } of process.argv.includes("--conversation") || process.argv.includes("--direct") ? [] : cases) {
  const start = performance.now();
  try {
    const input = prepareAiInput(text);
    if (!input) throw new Error();
    const response = await provider.parse({ message: input.message, categoryNames: genericCategoryNames }, AbortSignal.timeout(AI_TIMEOUT_MS));
    const interpreted = interpretChat(response, input, text, [], now);
    const actual = interpreted?.kind === "FINANCE" ? interpreted.query.operation
      : interpreted?.kind === "FOLLOWUP" && interpreted.followup.kind === "PERIOD" ? interpreted.followup.period
      : interpreted?.kind === "BILL" && interpreted.bill.kind === "PAY" && interpreted.bill.name === "bil yang tadi"
        ? "bill_context_proposal" : interpreted?.kind ?? "unsupported";
    console.log(name, actual === expected ? "PASS" : "FAIL", actual, Math.round(performance.now() - start) + "ms");
    if (actual !== expected) process.exitCode = 1;
  } catch {
    console.log(name, "FAIL provider or validation", Math.round(performance.now() - start) + "ms");
    process.exitCode = 1;
  }
}

const conversation: Array<{
  name: string; text: string; expected: string; history?: Dialogue["history"]; previous?: Dialogue["previous"]; includes?: RegExp;
}> = [
  { name: "Casual chat", text: "Hi, apa khabar bro?", expected: "answer" },
  { name: "Category in small talk", text: "Aku suka minum kopi", expected: "answer" },
  { name: "General follow-up", text: "In English please, one word", expected: "answer", includes: /jupiter/i,
    history: [{ question: "Planet apa paling besar?", answer: "Musytari paling besar dalam sistem suria." }] },
  { name: "Translate the latest short answer", text: "What is it called in English? One word please.", expected: "answer", includes: /^jupiter[.!]?$/i,
    history: [
      { question: "Can you give me an idea for a pet name?", answer: "Leo." },
      { question: "Planet apa yang paling besar dalam sistem suria? Jawab satu perkataan sahaja.", answer: "Musytari" },
    ] },
  { name: "Direct spending", text: "brp sy spend bln ni", expected: "total_for_period" },
  { name: "Follow a category", previous: "category", text: "so yg tu camne aku nak kurangkan sikit?", expected: "reduce" },
  { name: "Explain a result", previous: "month", text: "Why was that so high?", expected: "why" },
  { name: "Ask for records", previous: "history", text: "Can you break that down?", expected: "details" },
  { name: "Summarise", previous: "category", text: "Pendekkan jawapan tadi sikit", expected: "simple" },
];
for (const item of process.argv.includes("--intake") ? [] : conversation) {
  if (process.argv.includes("--direct") && item.name !== "Direct spending") continue;
  const start = performance.now();
  let stage = "provider";
  try {
    const input = prepareAiInput(item.text);
    const text = prepareDialogue(item.text, []);
    if (!text) throw new Error();
    const raw = await provider.parse({ message: input?.message ?? "[NAME_1]", categoryNames: genericCategoryNames,
      dialogue: { text, history: item.history ?? [], previous: item.previous } }, AbortSignal.timeout(AI_TIMEOUT_MS));
    stage = "schema";
    const result = freeChatSchema.parse(JSON.parse(raw));
    stage = "grounding";
    const actual = result.intent === "continue_finance" ? continuationSchema.parse(result).focus
      : result.intent === "finance_query" && input ? (interpretChat(raw, input, item.text, [], now)?.kind === "FINANCE" ? result.query.operation : "invalid")
      : result.intent;
    const ok = actual === item.expected && (!item.includes || (result.intent === "answer" && item.includes.test(result.text)));
    console.log(item.name, ok ? "PASS" : "FAIL", actual, Math.round(performance.now() - start) + "ms");
    if (!ok) process.exitCode = 1;
  } catch {
    console.log(item.name, "FAIL", stage, Math.round(performance.now() - start) + "ms");
    process.exitCode = 1;
  }
}
