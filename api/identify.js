// api/identify.js — Vercel Serverless Function
export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const GEMINI_KEY = process.env.GEMINI_KEY;
  if (!GEMINI_KEY) {
    return new Response(
      JSON.stringify({ error: 'GEMINI_KEY 未設定', status: '失敗' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(
      JSON.stringify({ error: '無法解析請求內容', status: '失敗' }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  const { imageBase64, mimeType } = body;
  if (!imageBase64 || !mimeType) {
    return new Response(
      JSON.stringify({ error: '缺少圖片資料', status: '失敗' }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }

  const prompt = `請辨識這張圖片中的鳥類。
若能辨識，請只回覆鳥類的中文名稱（例如：麻雀、白頭翁、大冠鷲），不要加任何解釋。
若圖片中沒有鳥類或無法辨識，請只回覆「無法辨識」。`;

  const geminiBody = {
    contents: [
      {
        parts: [
          { text: prompt },
          { inline_data: { mime_type: mimeType, data: imageBase64 } },
        ],
      },
    ],
    generationConfig: { maxOutputTokens: 100, temperature: 0.1 },
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000); // 14秒，比前端15秒略短

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${GEMINI_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(geminiBody),
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    if (!res.ok) {
      const errText = await res.text();
      return new Response(
        JSON.stringify({
          error: `Gemini API 錯誤：${res.status} ${errText}`,
          status: '失敗',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';

    if (!text || text === '無法辨識') {
      return new Response(
        JSON.stringify({ birdName: '', status: '無法辨識' }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(JSON.stringify({ birdName: text, status: '成功' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    clearTimeout(timeout);
    const isTimeout = err.name === 'AbortError';
    return new Response(
      JSON.stringify({
        error: isTimeout
          ? 'AI 辨識逾時（超過 14 秒）'
          : `網路錯誤：${err.message}`,
        status: isTimeout ? '逾時' : '失敗',
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}
