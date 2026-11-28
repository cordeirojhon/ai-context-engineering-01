import {openai} from "./clients/openai.ts";

const response = await openai.chat.completions.create({
  model: "gemini-3.1-flash-lite",
  messages: [
    {
      role: "user",
      content: "Me explique RAG em três parágrafos, como se eu fosse uma pessoa leiga em IA.",
    },
  ],
  stream: true,
});

for await (const chunk of response) {
  process.stdout.write(chunk.choices[0].delta?.content || "");
}