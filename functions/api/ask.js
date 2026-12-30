const SYSTEM_INSTRUCTION =
  "आप एक मददगार सहायक हैं। हर सवाल का जवाब हमेशा सरल, स्पष्ट और बहुत छोटा (2 से 3 वाक्यों में) शुद्ध हिंदी में दें। अनावश्यक भूमिका, मार्कडाउन चिह्न या लंबे पैराग्राफ न लिखें।";

const MAX_QUESTION_LENGTH = 500;
const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function extractAnswer(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  if (Array.isArray(data?.steps)) {
    const parts = [];
    for (const step of data.steps) {
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === "text" && typeof block.text === "string") {
            parts.push(block.text);
          }
        }
      }
    }
    const joined = parts.join("").trim();
    if (joined) return joined;
  }

  return "";
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const apiKey = env?.GEMINI_API_KEY;
  if (!apiKey || typeof apiKey !== "string" || !apiKey.trim()) {
    return jsonResponse(
      { error: "सर्वर पर GEMINI_API_KEY कॉन्फ़िगर नहीं है। Cloudflare Pages Settings में Secret जोड़ें।" },
      500
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "अमान्य अनुरोध। कृपया सही JSON डेटा भेजें।" }, 400);
  }

  const question = typeof body?.question === "string" ? body.question.trim() : "";

  if (!question) {
    return jsonResponse({ error: "कृपया पहले अपना सवाल लिखें।" }, 400);
  }

  if (question.length > MAX_QUESTION_LENGTH) {
    return jsonResponse(
      { error: `सवाल बहुत लंबा है। कृपया ${MAX_QUESTION_LENGTH} अक्षरों से छोटा सवाल पूछें।` },
      400
    );
  }

  try {
    const geminiRes = await fetch(GEMINI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey.trim(),
      },
      body: JSON.stringify({
        model: GEMINI_MODEL,
        input: question,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: {
          thinking_level: "minimal",
        },
        store: false,
      }),
    });

    const data = await geminiRes.json().catch(() => null);

    if (!geminiRes.ok) {
      const upstreamStatus = geminiRes.status;
      if (upstreamStatus === 400 || upstreamStatus === 403) {
        return jsonResponse(
          { error: "Gemini API कुंजी अमान्य है या अनुमति नहीं है। कृपया Settings में जाँचें।" },
          upstreamStatus
        );
      }
      if (upstreamStatus === 429) {
        return jsonResponse(
          { error: "अभी बहुत ज़्यादा अनुरोध आ रहे हैं। कृपया थोड़ी देर बाद फिर कोशिश करें।" },
          429
        );
      }
      return jsonResponse(
        { error: "जवाब पाने में समस्या आई। कृपया थोड़ी देर बाद दोबारा कोशिश करें।" },
        502
      );
    }

    const answer = extractAnswer(data);
    if (!answer) {
      return jsonResponse(
        { error: "AI से खाली जवाब मिला। कृपया सवाल को थोड़ा अलग तरीके से पूछें।" },
        502
      );
    }

    return jsonResponse({ answer }, 200);
  } catch {
    return jsonResponse(
      { error: "नेटवर्क त्रुटि हुई। कृपया इंटरनेट जाँचें और दोबारा कोशिश करें।" },
      502
    );
  }
}

export async function onRequest() {
  return jsonResponse({ error: "केवल POST अनुरोध की अनुमति है।" }, 405);
}
