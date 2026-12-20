/**
 * Optional Express route for your Render Node.js server:
 *   https://shopnexa-meridian-store.onrender.com
 *
 * Setup:
 * 1. Keep your existing GEMINI_API_KEY inside Render Environment Variables.
 *    (Do NOT put GEMINI_API_KEY inside the Android app APK.)
 * 2. Mount this route in your server.ts / server.js (after app.use(express.json({ limit: "2mb" }))).
 * 3. For production safety, protect this route with your existing admin authentication middleware.
 * 4. Commit & push to GitHub (ronivv290-glitch/SHOPNEXA-MERIDIAN-STORE-) and trigger Manual Deploy on Render.
 */

export function registerAiEditorRoute(app, requireAdminMiddleware = (_req, _res, next) => next()) {
  app.post("/api/ai-editor", requireAdminMiddleware, async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({ error: "GEMINI_API_KEY is missing in Render Environment Variables." });
      }

      const {
        prompt = "",
        snapshot = {},
        attachedImageUri = "",
        systemInstruction = "",
        actionTypes = ["none"],
      } = req.body || {};

      if (!String(prompt).trim()) {
        return res.status(400).json({ error: "Prompt is required." });
      }

      const fullPrompt =
        `CURRENT STORE SNAPSHOT (JSON):\n${JSON.stringify(snapshot)}\n\n` +
        (attachedImageUri ? `ATTACHED IMAGE URI (use verbatim if setting logo or product photo): ${attachedImageUri}\n\n` : "") +
        `ADMIN INSTRUCTION:\n${prompt}`;

      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: "user", parts: [{ text: fullPrompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: {
                type: "OBJECT",
                properties: {
                  reply: { type: "STRING" },
                  actionType: { type: "STRING", enum: actionTypes },
                  summary: { type: "STRING" },
                  settingsPatchJson: { type: "STRING" },
                  productPatchJson: { type: "STRING" },
                  entityPatchJson: { type: "STRING" },
                },
                required: ["reply", "actionType"],
              },
              maxOutputTokens: 8192,
            },
          }),
        }
      );

      const data = await response.json();
      if (!response.ok) {
        return res.status(response.status).json({
          error: data?.error?.message || `Gemini HTTP ${response.status} error`,
        });
      }

      const rawJson = data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || "")
        .join("")
        .trim();

      if (!rawJson) {
        return res.status(502).json({ error: "Gemini returned an empty response." });
      }

      return res.json({ rawJson });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Server error" });
    }
  });
}
