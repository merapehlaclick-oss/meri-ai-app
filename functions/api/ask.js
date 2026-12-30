const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_API_URL =
  "https://generativelanguage.googleapis.com/v1beta/interactions";
const MAX_QUESTION_LENGTH = 500;

const SYSTEM_INSTRUCTION = `तुम एक धैर्यवान हिंदी लैपटॉप शिक्षक हो जो बिल्कुल नए यूज़र को सिखाते हो।
हमेशा केवल शुद्ध JSON लौटाओ (कोई markdown या backticks नहीं):
{"reply":"2 छोटे सरल हिंदी वाक्य","shape":"circle","x":50,"y":50,"label":"छोटा नाम"}
नियम:
- shape केवल "circle" या "arrow" रखो।
- x और y 12 से 88 के बीच की संख्या रखो, जो 100x62 लैपटॉप चित्र पर सही जगह दिखाए:
  ढक्कन का खाँचा: x=50, y=56
  पावर बटन (ऊपर दायाँ कोना): x=78, y=42
  टचपैड (नीचे बीच में): x=50, y=55
  स्क्रीन के बीच (Chrome/ऐप्स): x=48, y=26
  Start बटन (नीचे बायाँ कोना स्क्रीन पर): x=24, y=36
  Wi-Fi/बैटरी निशान (नीचे दायाँ कोना स्क्रीन पर): x=76, y=36
- reply में तकनीकी अंग्रेज़ी से बचो और आसान बोलचाल की हिंदी लिखो।`;

function extractText(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }
  if (Array.isArray(data?.steps)) {
    const parts = [];
    for (const step of data.steps) {
      if (step?.type === "model_output" && Array.isArray(step?.content)) {
        for (const item of step.content) {
          if (item?.type === "text" && item?.text) parts.push(item.text);
        }
      }
    }
    return parts.join("").trim();
  }
  return "";
}

function parseGuide(rawText) {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    const x = Math.min(88, Math.max(12, Number(parsed.x) || 50));
    const y = Math.min(58, Math.max(12, Number(parsed.y) || 28));
    return {
      reply: String(parsed.reply || "चित्र पर लाल निशान देखिए।").slice(0, 400),
      shape: parsed.shape === "arrow" ? "arrow" : "circle",
      x,
      y,
      label: String(parsed.label || "यहाँ देखें").slice(0, 30)
    };
  } catch {
    return {
      reply: rawText.slice(0, 400) || "चित्र पर लाल निशान देखिए।",
      shape: "circle",
      x: 50,
      y: 28,
      label: "यहाँ देखें"
    };
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const prompt = String(body?.prompt || "").trim().slice(0, MAX_QUESTION_LENGTH);
    if (!prompt) {
      return Response.json({ error: "कृपया सवाल लिखें या बोलें।" }, { status: 400 });
    }
    if (!env.GEMINI_API_KEY) {
      return Response.json({ error: "API key सेट नहीं है।" }, { status: 500 });
    }

    const apiRes = await fetch(GEMINI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY
      },
      body: JSON.stringify({
        model: GEMINI_MODEL,
        system_instruction: SYSTEM_INSTRUCTION,
        input: prompt
      })
    });

    const data = await apiRes.json();
    if (!apiRes.ok) {
      return Response.json(
        { error: data?.error?.message || "जवाब लाने में दिक्कत आई।" },
        { status: apiRes.status }
      );
    }

    const guide = parseGuide(extractText(data));
    return Response.json(guide);
  } catch {
    return Response.json({ error: "रिक्वेस्ट पढ़ने में दिक्कत आई।" }, { status: 400 });
  }
}
