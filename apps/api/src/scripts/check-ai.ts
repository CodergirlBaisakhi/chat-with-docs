// Smoke test: `npm run check:ai`. Confirms the key works and retrieval-style similarity makes sense.
import { chat, embedder } from "../ai/index.js";

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0);

const docs = [
  "Employees must give 30 days written notice before resigning.",
  "The cafeteria serves lunch between 12pm and 2pm.",
];
const [notice, lunch] = await embedder.embedDocuments(docs);
const query = await embedder.embedQuery("How much notice do I need to give if I quit?");
if (!notice || !lunch) throw new Error("missing embeddings");

console.log(`embedding dims: ${query.length}`);
console.log(`similarity to notice-period text: ${dot(query, notice).toFixed(3)}`);
console.log(`similarity to lunch text:         ${dot(query, lunch).toFixed(3)}  (should be lower)`);

const reply = await chat.generate({
  system: "Reply with exactly the word OK.",
  messages: [{ role: "user", text: "ping" }],
});
console.log(`chat reply: ${reply.trim()}`);
