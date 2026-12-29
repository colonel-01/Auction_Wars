import { config, GROQ_BASE } from "../config";
import { z } from "zod";
export async function checkModel(request = fetch) {
  if (!config.GROQ_API_KEY) throw Error("GROQ_API_KEY is missing");
  const r = await request(GROQ_BASE + "/models", {
    headers: { Authorization: "Bearer " + config.GROQ_API_KEY },
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok)
    throw Error(
      "Model access check failed (HTTP " +
        r.status +
        "). Check the API key and project access. No completion requested.",
    );
  const { data } = z
    .object({
      data: z.array(
        z.object({ id: z.string(), active: z.boolean().optional() }),
      ),
    })
    .parse(await r.json());
  if (!data.some((m) => m.id === config.GROQ_MODEL && m.active !== false))
    throw Error(
      "Groq did not list the configured model as active: " + config.GROQ_MODEL,
    );
  console.log("Groq lists the active model:", config.GROQ_MODEL);
}
