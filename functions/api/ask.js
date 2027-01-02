const GEMINI_MODEL = "gemini-3.5-flash-lite"; 
const GEMINI_API_URL =
  "https://generativelanguage.googleapis.com/v1beta/interactions";
const MAX_QUESTION_LENGTH = 500;

const SYSTEM_INSTRUCTION = `तुम एक धैर्यवान हिंदी लैपटॉप शिक्षक हो जो बिल्कुल नए यूज़र को सिखाते हो।
हमेशा केवल शुद्ध JSON लौटाओ (कोई markdown या backticks नहीं):
{"title":"छोटा शीर्षक","items":[{"title":"कदम का छोटा नाम","reply":"2 छोटे सरल हिंदी वाक्य","img":"laptop.jpg","shape":"circle","x":78,"y":42,"label":"छोटा नाम"}]}
नियम:
- items में सवाल के हिसाब से 3 से 6 कदम रखो, हर कदम अलग हो।
- Laptop pehle se khula aur chalu hai. Dhakkan ya power button wala kadam tabhi do jab sawal usi ke baare me ho, warna seedha kaam ke pehle kadam se shuru karo.
- हर कदम में title, reply, img, shape, x, y, label ज़रूर रखो।
- shape केवल "circle" या "arrow" रखो। बटन दबाना हो तो circle, दिशा या जगह दिखानी हो तो arrow।
- img केवल इनमें से चुनो: "laptop dhakan.jpg", "laptop.jpg", "step2.jpg", "step3.jpg", "step5.jpg", "step6.jpg", "wifi.jpg"
- सही जगह के लिए ये तय जगहें इस्तेमाल करो:
  ढक्कन खोलना: img="laptop dhakan.jpg", shape="arrow", x=50, y=55
  पावर बटन: img="laptop.jpg", shape="circle", x=78, y=42
  टचपैड: img="step2.jpg", shape="arrow", x=50, y=55
  स्क्रीन के बीच Chrome/ऐप्स: img="step3.jpg", shape="circle", x=48, y=26
  Wi-Fi निशान: img="wifi.jpg", shape="arrow", x=73.5, y=35
  Wi-Fi चालू करना: img="step5.jpg", shape="circle", x=50, y=47
  Wi-Fi नाम चुनना: img="step6.jpg", shape="circle", x=30, y=40
  Start बटन: img="laptop.jpg", shape="circle", x=24, y=36
  खोज वाला डिब्बा: img="laptop.jpg", shape="circle", x=35, y=36
  नीचे दायाँ Wi-Fi/बैटरी: img="laptop.jpg", shape="circle", x=76, y=36
- अगर कदम इनमें से किसी से न मिले तो सबसे मिलती-जुलती photo चुनो और x, y 12 से 88 के बीच रखो।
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
       const allowedImgs = ["laptop dhakan.jpg", "laptop.jpg", "step2.jpg", "step3.jpg", "step5.jpg", "step6.jpg", "wifi.jpg"];
    const rawItems = Array.isArray(parsed.items) ? parsed.items : [parsed];
    const items = rawItems.slice(0, 6).map((item, i) => ({
      title: String(item.title || `कदम ${i + 1}`).slice(0, 60),
      reply: String(item.reply || "चित्र पर लाल निशान देखिए।").slice(0, 400),
      img: allowedImgs.includes(item.img) ? item.img : "laptop.jpg",
      shape: item.shape === "arrow" ? "arrow" : "circle",
      x: Math.min(88, Math.max(12, Number(item.x) || 50)),
      y: Math.min(85, Math.max(12, Number(item.y) || 28)),
      label: String(item.label || "यहाँ देखें").slice(0, 30)
    }));
    return {
      title: String(parsed.title || "तुम्हारा जवाब").slice(0, 80),
      items
    };
  } catch {
    return {
      title: "तुम्हारा जवाब",
      items: [{
        title: "कदम 1",
        reply: rawText.slice(0, 400) || "चित्र पर लाल निशान देखिए।",
        img: "laptop.jpg",
        shape: "circle",
        x: 50,
        y: 28,
        label: "यहाँ देखें"
      }]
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
