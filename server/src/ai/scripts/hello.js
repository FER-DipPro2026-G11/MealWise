import { styleText } from "node:util";
import { listModels, streamChat } from "../llm.js";

// Checks that the language model (LLM_* in .env) works:
// - `npm run llm:hello` sends it one message and prints the answer as it
//   arrives, with the model's thinking (if any) in gray before it
// - `npm run llm:hello -- models` only lists the models the server offers

const [command] = process.argv.slice(2);

if (command === "models") {
    for (const id of await listModels()) console.log(id);
} else if (command === undefined) {
    const pieces = streamChat({
        messages: [{ role: "user", content: "Reci hello world" }],
    });
    let thinking = false;
    for await (const { type, text } of pieces) {
        if (type === "reasoning") {
            thinking = true;
            process.stdout.write(styleText("gray", text));
        } else {
            // A blank line between the thinking and the answer.
            if (thinking) process.stdout.write("\n\n");
            thinking = false;
            process.stdout.write(text);
        }
    }
    process.stdout.write("\n");
} else {
    console.error(`Unknown command "${command}": use "models" or nothing`);
    process.exitCode = 1;
}
