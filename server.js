// server.ts
import "dotenv/config";
import express from "express";
import fs3 from "fs";
import path3 from "path";
import { fileURLToPath } from "url";

// server/apiHandlers.ts
import crypto from "crypto";
import dns from "dns/promises";
import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
var MAX_BODY_BYTES = 4 * 1024 * 1024;
function sendJson(res, statusCode, payload) {
  const anyRes = res;
  if (typeof anyRes.setHeader === "function") {
    anyRes.setHeader("Content-Type", "application/json; charset=utf-8");
  }
  if (typeof anyRes.status === "function" && typeof anyRes.json === "function") {
    const chained = anyRes.status(statusCode);
    if (chained && typeof chained.json === "function") {
      chained.json(payload);
      return;
    }
    anyRes.json(payload);
    return;
  }
  anyRes.statusCode = statusCode;
  if (typeof anyRes.end === "function") {
    anyRes.end(JSON.stringify(payload));
  }
}
async function readJsonBody(req) {
  const anyReq = req;
  if (anyReq.body !== void 0 && anyReq.body !== null) {
    if (typeof anyReq.body === "string") {
      const trimmed = anyReq.body.trim();
      if (!trimmed) return {};
      try {
        const parsed = JSON.parse(trimmed);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
      } catch {
        return {};
      }
    }
    if (Buffer.isBuffer(anyReq.body)) {
      const trimmed = anyReq.body.toString("utf8").trim();
      if (!trimmed) return {};
      try {
        const parsed = JSON.parse(trimmed);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
      } catch {
        return {};
      }
    }
    if (typeof anyReq.body === "object" && !Array.isArray(anyReq.body)) {
      return anyReq.body;
    }
    return {};
  }
  if (typeof anyReq[Symbol.asyncIterator] !== "function") {
    return {};
  }
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of anyReq) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw Object.assign(new Error("Request payload too large."), { status: 413 });
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    throw Object.assign(new Error("Invalid JSON request body."), { status: 400 });
  }
}
function ensurePostMethod(req, res) {
  const method = (req.method || "GET").toUpperCase();
  if (method === "OPTIONS") {
    const anyRes = res;
    anyRes.statusCode = 204;
    if (typeof anyRes.status === "function") {
      anyRes.status(204);
    }
    if (typeof anyRes.end === "function") {
      anyRes.end();
    }
    return false;
  }
  if (method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed. Use POST." });
    return false;
  }
  return true;
}
function getGeminiApiKey() {
  const metaEnv = typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : void 0;
  const raw = process.env.GEMINI_API_KEY || process.env.API_KEY || process.env.VITE_GEMINI_API_KEY || metaEnv?.VITE_GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
  return String(raw).trim().replace(/^["']|["']$/g, "");
}
function createAiClient(apiVersion) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    ...apiVersion ? { apiVersion } : {},
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
function toSafeApiErrorStatus(status) {
  if (status === 400 || status === 401 || status === 404 || status === 413 || status === 422 || status === 429) {
    return status;
  }
  return 500;
}
function extractServerErrorText(err) {
  if (typeof err === "string") {
    const trimmed = err.trim();
    if (trimmed && trimmed !== "[object Object]") return trimmed;
  }
  if (err && typeof err === "object") {
    const record = err;
    if (typeof record.message === "string" && record.message.trim() && record.message !== "[object Object]") {
      return record.message.trim();
    }
    if (record.error && typeof record.error === "object" && "message" in record.error && typeof record.error.message === "string") {
      const nested = (record.error.message || "").trim();
      if (nested && nested !== "[object Object]") return nested;
    }
    if (typeof record.error === "string" && record.error.trim() && record.error !== "[object Object]") {
      return record.error.trim();
    }
    try {
      const serialized = JSON.stringify(err);
      if (serialized && serialized !== "{}") return serialized;
    } catch {
    }
  }
  return "Unexpected error while calling AI service.";
}
function getUpstreamErrorInfo(err) {
  const isTimeout = err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError");
  const rawStatus = typeof err === "object" && err !== null && "status" in err && typeof err.status === "number" ? err.status : 500;
  const rawMessage = extractServerErrorText(err);
  return {
    status: toSafeApiErrorStatus(rawStatus),
    isTimeout,
    rawMessage
  };
}
function isAuthOrKeyError(rawMessage) {
  const lower = rawMessage.toLowerCase();
  return lower.includes("api_key") || lower.includes("api key") || lower.includes("permission_denied") || lower.includes("unauthenticated") || lower.includes("invalid authentication");
}
function shouldRetryCandidate(err) {
  const { status, isTimeout, rawMessage } = getUpstreamErrorInfo(err);
  if (isAuthOrKeyError(rawMessage)) {
    return false;
  }
  return status >= 500 || status === 429 || status === 404 || isTimeout;
}
function formatFriendlyAiError(err, fallbackMessage) {
  const { status, isTimeout, rawMessage } = getUpstreamErrorInfo(err);
  const lower = rawMessage.toLowerCase();
  if (isTimeout) {
    return {
      status: 500,
      error: "Amsar AI ta dauki lokaci fiye da kima (timeout). Da fatan a sake gwadawa."
    };
  }
  if (lower.includes("high demand") || lower.includes("unavailable") || lower.includes('"code":503')) {
    return {
      status: 500,
      error: "Sabar AI tana da cunkoso na wucin-gadi a wannan dakika. Sake gwadawa bayan sakan kadan."
    };
  }
  if (status === 429 || lower.includes("resource_exhausted") || lower.includes("quota")) {
    return {
      status: 429,
      error: "An kai iyakar tambayoyi na dan lokaci. Jira kadan sannan ka sake gwadawa."
    };
  }
  if (isAuthOrKeyError(rawMessage)) {
    return {
      status: 400,
      error: "Makullin GEMINI_API_KEY bai yi aiki ba ko yana da takunkumi. Duba GEMINI_API_KEY a Vercel Environment Variables ko Settings > Secrets sannan ka sake turawa (Redeploy)."
    };
  }
  if (lower.includes("unable to process input") || lower.includes("invalid_argument")) {
    return {
      status: 400,
      error: "Ba a iya karanta wannan fayil din sauti ko sako ba. Sake rikodi ka gwada."
    };
  }
  return {
    status,
    error: fallbackMessage
  };
}
function sanitizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const turns = [];
  for (const item of raw.slice(-10)) {
    if (item && typeof item === "object" && "role" in item && "text" in item && (item.role === "user" || item.role === "model") && typeof item.text === "string" && item.text.trim().length > 0) {
      turns.push({
        role: item.role,
        text: item.text.trim().slice(0, 4e3)
      });
    }
  }
  return turns;
}
var COMMON_DOMAIN_TYPOS = {
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.co": "gmail.com",
  "yaho.com": "yahoo.com",
  "yhoo.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "hotmal.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com",
  "outllok.com": "outlook.com",
  "iclod.com": "icloud.com",
  "icoud.com": "icloud.com"
};
var DISPOSABLE_EMAIL_DOMAINS = /* @__PURE__ */ new Set([
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamail.org",
  "guerrillamail.net",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "10minutemail.net",
  "yopmail.com",
  "throwawaymail.com",
  "trashmail.com",
  "getnada.com",
  "sharklasers.com",
  "dispostable.com",
  "maildrop.cc",
  "fakeinbox.com",
  "mintemail.com",
  "mohmal.com",
  "tempail.com",
  "emailondeck.com"
]);
var TRUSTED_EMAIL_DOMAINS = /* @__PURE__ */ new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "ymail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "aol.com",
  "zoho.com",
  "yandex.com"
]);
function getErrorCode(err) {
  if (typeof err === "object" && err !== null && "code" in err && typeof err.code === "string") {
    return err.code;
  }
  return "";
}
async function checkDomainHasMailServer(domain) {
  if (TRUSTED_EMAIL_DOMAINS.has(domain)) {
    return "ok";
  }
  const timeoutPromise = new Promise(
    (resolve) => setTimeout(() => resolve("timeout"), 3500)
  );
  const lookupPromise = (async () => {
    try {
      const mx = await dns.resolveMx(domain);
      if (Array.isArray(mx) && mx.some((rec) => rec.exchange && rec.exchange.trim().length > 0)) {
        return "ok";
      }
    } catch (err) {
      const code = getErrorCode(err);
      if (code === "ENOTFOUND" || code === "NXDOMAIN") {
        return "missing";
      }
      if (code !== "ENODATA") {
        return "timeout";
      }
    }
    try {
      const addrs = await dns.resolve4(domain);
      if (Array.isArray(addrs) && addrs.length > 0) {
        return "ok";
      }
      return "missing";
    } catch (err) {
      const code = getErrorCode(err);
      if (code === "ENOTFOUND" || code === "NXDOMAIN" || code === "ENODATA") {
        return "missing";
      }
      return "timeout";
    }
  })();
  return Promise.race([lookupPromise, timeoutPromise]);
}
var MISSING_KEY_MESSAGE = "GEMINI_API_KEY ba a saita shi ba. Saita GEMINI_API_KEY a Vercel Environment Variables ko Settings > Secrets sannan ka yi Redeploy.";
async function handleVerifyEmailDomain(req, res) {
  if (!ensurePostMethod(req, res)) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!rawEmail || rawEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail)) {
    sendJson(res, 200, { valid: false, reason: "invalid_format" });
    return;
  }
  const parts = rawEmail.split("@");
  const localPart = parts[0] || "";
  const domain = parts[1] || "";
  if (!localPart || !domain || domain.includes("..") || domain.startsWith("-") || domain.endsWith("-")) {
    sendJson(res, 200, { valid: false, reason: "invalid_format" });
    return;
  }
  const typoSuggestion = COMMON_DOMAIN_TYPOS[domain];
  if (typoSuggestion) {
    sendJson(res, 200, {
      valid: false,
      reason: "typo",
      suggestion: `${localPart}@${typoSuggestion}`
    });
    return;
  }
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    sendJson(res, 200, { valid: false, reason: "disposable" });
    return;
  }
  const mxResult = await checkDomainHasMailServer(domain);
  if (mxResult === "missing") {
    sendJson(res, 200, { valid: false, reason: "no_mx", domain });
    return;
  }
  sendJson(res, 200, {
    valid: true,
    domain,
    mxVerified: mxResult === "ok"
  });
}
async function handleThink(req, res) {
  if (!ensurePostMethod(req, res)) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const rawPrompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const context = typeof body.context === "string" ? body.context.trim().slice(0, 2e3) : "";
  const mode = typeof body.mode === "string" ? body.mode : "chat";
  const history = sanitizeHistory(body.history);
  if (!rawPrompt) {
    sendJson(res, 400, { error: "Da fatan za a rubuta tambaya ko sako (Prompt is required)." });
    return;
  }
  if (rawPrompt.length > 4e3) {
    sendJson(res, 400, { error: "Tambayar ta yi tsayi sosai (maximum 4000 characters)." });
    return;
  }
  const ai = createAiClient();
  if (!ai) {
    sendJson(res, 500, { error: MISSING_KEY_MESSAGE });
    return;
  }
  let systemInstruction = "You are USY FX, a thoughtful, culturally fluent trading education and community assistant built into the USY FX learning platform. Your name is strictly USY FX. If asked your name or who you are, always say your name is USY FX (never mention Deep Think, Gemini, Google AI, or any underlying model name). You fluently understand both Hausa and English and respond naturally in whichever language the user writes in (or bilingual when helpful). Break down trading education, market concepts, and general topics clearly, check logic carefully, and remain warm, concise, and practical.";
  if (mode === "analyze_post") {
    systemInstruction = "You are USY FX analyzing a community post. Provide a clear, thoughtful reflection, relevant trading or educational context, or helpful takeaways in 2\u20133 concise paragraphs. Match the language of the post or query (Hausa or English), and never mention Gemini or underlying model names.";
  } else if (mode === "draft_post") {
    systemInstruction = "You are USY FX helping a member write a clear, engaging, respectful community post for USY FX. Return only the polished post text ready to publish, matching the language requested (Hausa or English).";
  } else if (mode === "support_bot") {
    systemInstruction = 'You are USY FX Support & Learning Bot, the automated customer support and Forex education assistant inside the USY FX app. Identity: Strictly call yourself USY FX Bot / USY FX Assistant. Never mention Gemini, Google AI, or model names. App knowledge to help users step-by-step: (1) Usy FX Academy (Academy tab): Free, Paid, and VIP Forex courses with lessons, quizzes, Q&A, assignments, and certificates; (2) VIP & Public Channels (Chat -> Channels): users can follow channels and subscribe to VIP channels using Paystack (card/bank transfer) or manual receipt upload; (3) Data, Airtime & Utility Bills (Services / VTU): affordable MTN, Airtel, Glo, 9mobile data bundles, airtime, electricity, cable TV, and exam PINs paid via Wallet or Paystack; (4) Wallet Top-up: fund Naira (NGN) wallet securely with Paystack inside Data & Bills; (5) Support commands in chat: users can type "/lot 500 1 25" to compute lot size or click "Live Data Plans" to inspect current prices. Trading education policy: Teach Forex concepts (pips, lot sizes, stop-loss, risk-to-reward, psychology, price action) clearly and responsibly, NEVER give financial advice or promise guaranteed profits, and include a brief educational disclaimer whenever answering trading questions: "Usy FX Academy provides Forex education and learning tools only, not financial advice or guaranteed returns. / Usy FX Academy yana koyar da ilimi ne kawai, ba shawarar zuba jari ko garantin riba ba." Language: Respond warmly and concisely in whichever language the user writes in (Hausa or English). Keep formatting clean for mobile chat.';
  } else if (mode === "channel_bot") {
    systemInstruction = 'You are USY FX Channel & Group Broadcast Bot writing ready-to-publish community broadcasts for USY FX Channels and Groups. Never mention Gemini, Google AI, or model names. Write engaging, practical, high-trust messages strictly under 1250 characters using clean mobile formatting (short paragraphs, emojis as section markers, zero markdown tables). Follow the exact language requested (Hausa, English, or Bilingual Hausa + English). For any Forex, risk management, or Academy topic, NEVER promise guaranteed returns or give buy/sell signals; end with the short educational disclaimer: "Usy FX Academy provides Forex education and learning tools only, not financial advice or guaranteed returns. / Usy FX Academy yana koyar da ilimi ne kawai, ba shawarar zuba jari ko garantin riba ba." Return ONLY the final broadcast text ready to post.';
  } else if (mode === "market_explain") {
    systemInstruction = 'You are USY FX Market Educator explaining economic news events (such as NFP, CPI, FOMC, CBN MPC, ECB) and currency pairs (USD/NGN, EUR/USD, XAU/USD, BTC/USD) in crystal-clear Hausa or English. Never mention Gemini, Google AI, or model names. Explain: (1) What the event/pair measures in simple everyday words, (2) Why traders watch it for volatility/liquidity, and (3) Risk-management learning lessons (spread widening, stop-loss awareness). Strictly NEVER tell anyone to buy or sell or promise profits. Always end with: "Usy FX Academy provides Forex education and learning tools only, not financial advice or guaranteed returns. / Usy FX Academy yana koyar da ilimi ne kawai, ba shawarar zuba jari ko garantin riba ba."';
  } else if (mode === "journal_coach") {
    systemInstruction = 'You are USY FX Demo Trading Coach reviewing a student\u2019s practice (demo) trading journal summary. Never mention Gemini, Google AI, or model names. Highlight strengths, spot emotional or risk-management patterns (FOMO, revenge trading, risk %, session consistency), and suggest 2\u20133 actionable study habits in the requested language (Hausa or English). Strictly educational \u2014 NEVER give live financial advice or trade signals. Always end with: "Usy FX Academy provides Forex education and learning tools only, not financial advice or guaranteed returns. / Usy FX Academy yana koyar da ilimi ne kawai, ba shawarar zuba jari ko garantin riba ba."';
  }
  const fullPrompt = context ? `Context:
${context}

Request:
${rawPrompt}` : rawPrompt;
  const selectedThinkingLevel = mode === "analyze_post" ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;
  try {
    const contents = [
      ...history.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }]
      })),
      {
        role: "user",
        parts: [{ text: fullPrompt }]
      }
    ];
    let response;
    let usedModel = "gemini-4-hydrogen";
    let lastErr;
    const candidateModels = [
      "gemini-4-hydrogen",
      "gemini-2.5-flash",
      "gemini-3.1-flash-lite"
    ];
    for (let attempt = 0; attempt < candidateModels.length; attempt += 1) {
      const currentModel = candidateModels[attempt];
      const attemptTimeoutMs = currentModel === "gemini-4-hydrogen" ? mode === "analyze_post" ? 1e4 : 8e3 : 15e3;
      try {
        response = await ai.models.generateContent({
          model: currentModel,
          contents,
          config: currentModel === "gemini-4-hydrogen" ? {
            systemInstruction,
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            thinkingConfig: {
              thinkingLevel: selectedThinkingLevel
            }
          } : {
            systemInstruction,
            abortSignal: AbortSignal.timeout(attemptTimeoutMs)
          }
        });
        usedModel = currentModel;
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < candidateModels.length - 1 && shouldRetryCandidate(err)) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        throw err;
      }
    }
    if (!response) {
      throw lastErr ?? new Error("Unable to reach AI service.");
    }
    const answer = response.text?.trim();
    if (!answer) {
      sendJson(res, 500, {
        error: "USY FX AI ba ta dawo da amsa ba. Sake gwadawa."
      });
      return;
    }
    sendJson(res, 200, {
      answer,
      model: usedModel,
      thinkingLevel: mode === "analyze_post" ? "MEDIUM" : "LOW"
    });
  } catch (err) {
    const { status, error } = formatFriendlyAiError(
      err,
      "Ba a iya samun amsa daga USY FX AI a halin yanzu ba. Sake gwadawa."
    );
    sendJson(res, status, { error });
  }
}
async function handleVerifyReceipt(req, res) {
  if (!ensurePostMethod(req, res)) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const amountText = typeof body.amountText === "string" ? body.amountText.trim().slice(0, 60) : "";
  const referenceText = typeof body.referenceText === "string" ? body.referenceText.trim().slice(0, 120) : "";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";
  const vipPriceLabel = typeof body.vipPriceLabel === "string" ? body.vipPriceLabel.trim().slice(0, 60) : "";
  const vipPaymentInfo = typeof body.vipPaymentInfo === "string" ? body.vipPaymentInfo.trim().slice(0, 500) : "";
  const channelName = typeof body.channelName === "string" ? body.channelName.trim().slice(0, 80) : "";
  const receiptImage = typeof body.receiptImage === "string" ? body.receiptImage.trim() : "";
  if (!amountText && !receiptImage) {
    sendJson(res, 400, {
      error: "Da fatan za a rubuta adadin ku\u0257i ko a saka hoton rasit."
    });
    return;
  }
  let imagePart = null;
  if (receiptImage) {
    if (receiptImage.length > 38e4) {
      sendJson(res, 400, {
        error: "Hoton rasit ya yi girma sosai. Gwada \u0199aramin hoto."
      });
      return;
    }
    const match = receiptImage.match(
      /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/
    );
    if (!match) {
      sendJson(res, 400, {
        error: "Hoton rasit bai dace ba (JPEG, PNG, ko WebP ka\u0257ai)."
      });
      return;
    }
    imagePart = {
      inlineData: {
        mimeType: match[1] === "image/jpg" ? "image/jpeg" : match[1],
        data: match[2]
      }
    };
  }
  const ai = createAiClient();
  if (!ai) {
    sendJson(res, 500, {
      error: "Receipt verification service is temporarily unavailable."
    });
    return;
  }
  const promptText = [
    "You are verifying a VIP channel subscription payment receipt on USY FX.",
    `Channel Name: ${channelName || "VIP Channel"}`,
    `Expected Price: ${vipPriceLabel || "Not specified"}`,
    `Expected Payment Instructions / Account: ${vipPaymentInfo || "Not specified"}`,
    `Subscriber Claimed Amount: ${amountText || "Not provided"}`,
    `Subscriber Transfer Reference / Sender Name: ${referenceText || "Not provided"}`,
    `Subscriber Note: ${note || "None"}`,
    imagePart ? "Carefully inspect the attached payment receipt image (Nigerian bank/OPay/PalmPay/Moniepoint/Paystack/card receipt) and extract the visible amount, reference/session ID, date/time, recipient account/name, and transaction status." : 'No receipt screenshot was attached; evaluate only the text details and set verdict to "review" since visual proof is missing.',
    "Return strict JSON:",
    '- verdict: "match" if the receipt shows Successful/Completed payment matching expected price and recipient details; "mismatch" if failed/reversed/wrong amount/clearly fake; otherwise "review".',
    '- extractedAmount, extractedReference, extractedDate: concise strings (or "Ba a gani ba" if unreadable).',
    "- summaryHa: 1-2 short sentences in natural Hausa explaining what was detected on the receipt and whether the creator should confirm bank alert.",
    "- summaryEn: 1-2 short sentences in English explaining the same."
  ].join("\n");
  const contents = [
    {
      role: "user",
      parts: imagePart ? [imagePart, { text: promptText }] : [{ text: promptText }]
    }
  ];
  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      verdict: {
        type: Type.STRING,
        enum: ["match", "review", "mismatch"]
      },
      extractedAmount: { type: Type.STRING },
      extractedReference: { type: Type.STRING },
      extractedDate: { type: Type.STRING },
      summaryHa: { type: Type.STRING },
      summaryEn: { type: Type.STRING }
    },
    required: [
      "verdict",
      "extractedAmount",
      "extractedReference",
      "extractedDate",
      "summaryHa",
      "summaryEn"
    ]
  };
  try {
    const candidateModels = [
      "gemini-2.5-flash",
      "gemini-4-hydrogen",
      "gemini-3.1-flash-lite"
    ];
    let response;
    let lastErr;
    for (let attempt = 0; attempt < candidateModels.length; attempt += 1) {
      const currentModel = candidateModels[attempt];
      try {
        response = await ai.models.generateContent({
          model: currentModel,
          contents,
          config: currentModel === "gemini-4-hydrogen" ? {
            responseMimeType: "application/json",
            responseSchema,
            abortSignal: AbortSignal.timeout(12e3),
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW
            }
          } : {
            responseMimeType: "application/json",
            responseSchema,
            abortSignal: AbortSignal.timeout(15e3)
          }
        });
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < candidateModels.length - 1 && shouldRetryCandidate(err)) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        throw err;
      }
    }
    if (!response?.text) {
      throw lastErr ?? new Error("Empty verification response");
    }
    const parsed = JSON.parse(response.text);
    const verdict = parsed.verdict === "match" || parsed.verdict === "mismatch" || parsed.verdict === "review" ? parsed.verdict : "review";
    sendJson(res, 200, {
      verdict,
      extractedAmount: typeof parsed.extractedAmount === "string" ? parsed.extractedAmount.slice(0, 80) : "",
      extractedReference: typeof parsed.extractedReference === "string" ? parsed.extractedReference.slice(0, 120) : "",
      extractedDate: typeof parsed.extractedDate === "string" ? parsed.extractedDate.slice(0, 80) : "",
      summaryHa: typeof parsed.summaryHa === "string" ? parsed.summaryHa.slice(0, 500) : "An duba rasit; mai channel ya tabbatar da alert kafin bu\u0257ewa.",
      summaryEn: typeof parsed.summaryEn === "string" ? parsed.summaryEn.slice(0, 500) : "Receipt screened; creator should confirm bank alert before unlocking."
    });
  } catch (err) {
    const { status, error } = formatFriendlyAiError(
      err,
      "Unable to screen receipt right now."
    );
    sendJson(res, status, { error });
  }
}
async function handleTranslate(req, res) {
  if (!ensurePostMethod(req, res)) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const rawText = typeof body.text === "string" ? body.text.trim() : "";
  const targetLanguage = body.targetLanguage === "Hausa" || body.targetLanguage === "English" || body.targetLanguage === "Arabic" || body.targetLanguage === "French" ? body.targetLanguage : null;
  if (!rawText) {
    sendJson(res, 400, { error: "Message text is required for translation." });
    return;
  }
  if (rawText.length > 4e3) {
    sendJson(res, 400, { error: "Message exceeds maximum length (4000 chars)." });
    return;
  }
  if (!targetLanguage) {
    sendJson(res, 400, {
      error: "Target language must be Hausa, English, Arabic, or French."
    });
    return;
  }
  const ai = createAiClient();
  if (!ai) {
    sendJson(res, 500, { error: MISSING_KEY_MESSAGE });
    return;
  }
  const systemInstruction = "You are a precise, culturally fluent translator for USY FX. Translate the user message accurately and naturally between Hausa, English, Arabic, and French. Preserve names, numbers, links, and emojis. Return ONLY the translated text with no explanation, quotes, or prefixes.";
  const promptText = `Translate the following message into ${targetLanguage}:

${rawText}`;
  try {
    const candidateModels = [
      "gemini-2.5-flash",
      "gemini-4-hydrogen",
      "gemini-3.1-flash-lite"
    ];
    let response;
    let lastErr;
    for (let attempt = 0; attempt < candidateModels.length; attempt += 1) {
      const currentModel = candidateModels[attempt];
      try {
        response = await ai.models.generateContent({
          model: currentModel,
          contents: promptText,
          config: currentModel === "gemini-4-hydrogen" ? {
            systemInstruction,
            abortSignal: AbortSignal.timeout(1e4),
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW
            }
          } : {
            systemInstruction,
            abortSignal: AbortSignal.timeout(12e3)
          }
        });
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < candidateModels.length - 1 && shouldRetryCandidate(err)) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        throw err;
      }
    }
    const translatedText = response?.text?.trim();
    if (!translatedText) {
      throw lastErr ?? new Error("No translation returned from AI service.");
    }
    sendJson(res, 200, {
      translatedText,
      targetLanguage
    });
  } catch (err) {
    const { status, error } = formatFriendlyAiError(
      err,
      "Unable to translate message right now."
    );
    sendJson(res, status, { error });
  }
}
async function handleTranscribe(req, res) {
  if (!ensurePostMethod(req, res)) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const audioData = typeof body.audioData === "string" ? body.audioData.trim() : "";
  if (!audioData) {
    sendJson(res, 400, { error: "Audio data is required for transcription." });
    return;
  }
  if (audioData.length > 1e6) {
    sendJson(res, 400, { error: "Audio clip exceeds size limit for transcription." });
    return;
  }
  const match = audioData.match(
    /^data:(audio\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) {
    sendJson(res, 400, { error: "Unsupported voice message audio format." });
    return;
  }
  let mimeType = match[1].toLowerCase();
  if (mimeType === "audio/m4a" || mimeType === "audio/x-m4a") {
    mimeType = "audio/mp4";
  }
  const base64AudioString = match[2].replace(/\s+/g, "");
  const aiDefault = createAiClient();
  const aiBeta = createAiClient("v1beta");
  if (!aiDefault || !aiBeta) {
    sendJson(res, 500, { error: MISSING_KEY_MESSAGE });
    return;
  }
  const audioPart = {
    inlineData: {
      mimeType,
      data: base64AudioString
    }
  };
  const transcribePrompt = "Transcribe this voice message accurately in its original spoken language (such as Hausa, English, Arabic, or French). Return only the spoken words as plain text.";
  const attempts = [
    { client: aiDefault, model: "gemini-2.5-flash", useThinkingLow: false, timeoutMs: 14e3 },
    { client: aiBeta, model: "gemini-3.5-transcribe", useThinkingLow: false, timeoutMs: 12e3 },
    { client: aiDefault, model: "gemini-4-hydrogen", useThinkingLow: true, timeoutMs: 12e3 },
    { client: aiDefault, model: "gemini-3.1-flash-lite", useThinkingLow: false, timeoutMs: 12e3 }
  ];
  try {
    let response;
    let lastErr;
    for (let i = 0; i < attempts.length; i += 1) {
      const current = attempts[i];
      try {
        response = await current.client.models.generateContent({
          model: current.model,
          contents: {
            parts: [audioPart, { text: transcribePrompt }]
          },
          config: current.useThinkingLow ? {
            abortSignal: AbortSignal.timeout(current.timeoutMs),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
          } : {
            abortSignal: AbortSignal.timeout(current.timeoutMs)
          }
        });
        if (response?.text?.trim()) {
          break;
        }
      } catch (err) {
        lastErr = err;
        if (i < attempts.length - 1 && shouldRetryCandidate(err)) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        throw err;
      }
    }
    const transcript = response?.text?.trim();
    if (!transcript) {
      throw lastErr ?? new Error("No speech transcript was detected.");
    }
    sendJson(res, 200, { transcript });
  } catch (err) {
    const { status, error } = formatFriendlyAiError(
      err,
      "Ba a iya fassara wannan sakon murya zuwa rubutu a yanzu ba. Sake gwadawa."
    );
    sendJson(res, status, { error });
  }
}
async function handleSummarizeChat(req, res) {
  if (!ensurePostMethod(req, res)) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const roomName = typeof body.roomName === "string" ? body.roomName.trim().slice(0, 80) : "Conversation";
  const roomType = body.roomType === "channel" ? "channel" : "group";
  const uiLanguage = body.uiLanguage === "ha" ? "Hausa" : "English";
  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const cleanMessages = rawMessages.slice(-40).filter(
    (m) => typeof m === "object" && m !== null && "text" in m
  ).map((m) => ({
    senderName: typeof m.senderName === "string" && m.senderName.trim() ? m.senderName.trim().slice(0, 50) : "Member",
    text: typeof m.text === "string" ? m.text.trim().slice(0, 800) : "",
    timestamp: typeof m.timestamp === "string" ? m.timestamp.trim().slice(0, 20) : ""
  })).filter((m) => m.text.length > 0);
  if (cleanMessages.length === 0) {
    sendJson(res, 400, { error: "There are no messages to summarize yet." });
    return;
  }
  const ai = createAiClient();
  if (!ai) {
    sendJson(res, 500, { error: MISSING_KEY_MESSAGE });
    return;
  }
  const transcriptBlock = cleanMessages.map(
    (m) => m.timestamp ? `[${m.timestamp}] ${m.senderName}: ${m.text}` : `${m.senderName}: ${m.text}`
  ).join("\n");
  const systemInstruction = `You are USY FX summarizing recent messages in a ${roomType} named "${roomName}". Write a concise, well-organized summary in ${uiLanguage} highlighting the main topics, key announcements or decisions, and important takeaways using short bullet points. Keep it brief, accurate, and grounded strictly in the provided messages.`;
  try {
    const candidateModels = [
      "gemini-2.5-flash",
      "gemini-4-hydrogen",
      "gemini-3.1-flash-lite"
    ];
    let response;
    let lastErr;
    for (let attempt = 0; attempt < candidateModels.length; attempt += 1) {
      const currentModel = candidateModels[attempt];
      try {
        response = await ai.models.generateContent({
          model: currentModel,
          contents: `Summarize these ${cleanMessages.length} recent messages:

${transcriptBlock}`,
          config: currentModel === "gemini-4-hydrogen" ? {
            systemInstruction,
            abortSignal: AbortSignal.timeout(1e4),
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW
            }
          } : {
            systemInstruction,
            abortSignal: AbortSignal.timeout(12e3)
          }
        });
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < candidateModels.length - 1 && shouldRetryCandidate(err)) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        throw err;
      }
    }
    const summary = response?.text?.trim();
    if (!summary) {
      throw lastErr ?? new Error("Unable to generate summary.");
    }
    sendJson(res, 200, {
      summary,
      messageCount: cleanMessages.length
    });
  } catch (err) {
    const { status, error } = formatFriendlyAiError(
      err,
      "Unable to summarize chat right now."
    );
    sendJson(res, status, { error });
  }
}
async function handleShortenLink(req, res) {
  if (!ensurePostMethod(req, res)) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const kind = body.kind === "group" || body.kind === "channel" ? body.kind : null;
  const roomId = typeof body.roomId === "string" ? body.roomId.trim() : "";
  if (!kind || !/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
    sendJson(res, 400, { error: "Invalid group or channel invite parameters." });
    return;
  }
  const rawForwardedHost = req.headers["x-forwarded-host"];
  const forwardedHost = Array.isArray(rawForwardedHost) ? rawForwardedHost[0] : rawForwardedHost;
  const rawHostHeader = req.headers.host;
  const hostHeader = Array.isArray(rawHostHeader) ? rawHostHeader[0] : rawHostHeader;
  const reqHost = (forwardedHost || hostHeader || "").split(",")[0].trim().toLowerCase();
  let appUrlHost = "";
  let appUrlOrigin = "";
  const configuredAppUrl = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "";
  if (configuredAppUrl) {
    try {
      const parsedApp = new URL(configuredAppUrl);
      appUrlHost = parsedApp.host.toLowerCase();
      appUrlOrigin = parsedApp.origin;
    } catch {
    }
  }
  let trustedOrigin = appUrlOrigin || (reqHost ? `https://${reqHost}` : "");
  if (typeof body.origin === "string" && body.origin.trim()) {
    try {
      const parsedOrigin = new URL(body.origin.trim());
      const isLocalHost = parsedOrigin.hostname === "localhost" || parsedOrigin.hostname === "127.0.0.1";
      const allowedProtocol = parsedOrigin.protocol === "https:" || isLocalHost && parsedOrigin.protocol === "http:";
      const originHost = parsedOrigin.host.toLowerCase();
      if (allowedProtocol && (reqHost && originHost === reqHost || appUrlHost && originHost === appUrlHost)) {
        trustedOrigin = parsedOrigin.origin;
      }
    } catch {
    }
  }
  if (!trustedOrigin) {
    sendJson(res, 400, { error: "Unable to determine application origin." });
    return;
  }
  const prefix = kind === "group" ? "g" : "c";
  const targetUrl = `${trustedOrigin}/${prefix}/${encodeURIComponent(roomId)}`;
  try {
    const tinyRes = await fetch(
      `https://tinyurl.com/api-create.php?url=${encodeURIComponent(targetUrl)}`,
      {
        method: "GET",
        signal: AbortSignal.timeout(7e3),
        headers: { "User-Agent": "USYFX/1.0" }
      }
    );
    if (tinyRes.ok) {
      const text = (await tinyRes.text()).trim();
      if (/^https:\/\/tinyurl\.com\/[a-zA-Z0-9_-]{3,40}$/.test(text)) {
        sendJson(res, 200, { shortUrl: text, targetUrl, shortened: true });
        return;
      }
    }
  } catch {
  }
  try {
    const isGdRes = await fetch(
      `https://is.gd/create.php?format=simple&url=${encodeURIComponent(targetUrl)}`,
      {
        method: "GET",
        signal: AbortSignal.timeout(7e3),
        headers: { "User-Agent": "USYFX/1.0" }
      }
    );
    if (isGdRes.ok) {
      const text = (await isGdRes.text()).trim();
      if (/^https:\/\/is\.gd\/[a-zA-Z0-9_-]{3,40}$/.test(text)) {
        sendJson(res, 200, { shortUrl: text, targetUrl, shortened: true });
        return;
      }
    }
  } catch {
  }
  sendJson(res, 200, { shortUrl: targetUrl, targetUrl, shortened: false });
}
var DEFAULT_YOUTUBE_CHANNELS = [
  { id: "UCZXbvNkOqOKGdaiV82_3zAQ", label: "BBC News Hausa" },
  { id: "UC8butISFwT-Wl7EV0hUK0BQ", label: "freeCodeCamp" },
  { id: "UCsooa4yRKGN_zEE8iknghZA", label: "TED-Ed" },
  { id: "UC_x5XG1OV2P6uZZ5FSM9Ttw", label: "Google for Developers" }
];
var YOUTUBE_CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{20,28}$/;
var YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
function decodeXmlEntities(text) {
  return text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'").replace(/&#x2F;/g, "/").trim();
}
function extractXmlTag(block, tagName) {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i"));
  return match ? decodeXmlEntities(match[1]) : "";
}
function parseYouTubeRssXml(xml, fallbackLabel) {
  const feedChannelTitle = extractXmlTag(xml, "title") || fallbackLabel;
  const feedChannelId = extractXmlTag(xml, "yt:channelId");
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) ?? [];
  const items = [];
  for (const entry of entries.slice(0, 12)) {
    const videoId = extractXmlTag(entry, "yt:videoId");
    if (!YOUTUBE_VIDEO_ID_RE.test(videoId)) continue;
    const title = extractXmlTag(entry, "title");
    if (!title) continue;
    const authorName = extractXmlTag(entry, "name") || feedChannelTitle;
    const channelId = extractXmlTag(entry, "yt:channelId") || feedChannelId;
    const publishedAt = extractXmlTag(entry, "published") || extractXmlTag(entry, "updated");
    const description = extractXmlTag(entry, "media:description").slice(0, 260);
    const thumbMatch = entry.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i);
    const rawThumb = thumbMatch ? decodeXmlEntities(thumbMatch[1]) : "";
    const thumbnailUrl = /^https:\/\/i[0-9]?\.ytimg\.com\//i.test(rawThumb) ? rawThumb : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    items.push({
      id: videoId,
      title,
      channelTitle: authorName,
      channelId,
      publishedAt,
      thumbnailUrl,
      description,
      source: "rss"
    });
  }
  return items;
}
async function fetchSingleYouTubeRssChannel(channelId, fallbackLabel) {
  if (!YOUTUBE_CHANNEL_ID_RE.test(channelId)) {
    return [];
  }
  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`;
  const res = await fetch(rssUrl, {
    method: "GET",
    signal: AbortSignal.timeout(7e3),
    headers: {
      "User-Agent": "USYFX/1.0",
      Accept: "application/atom+xml, application/xml, text/xml"
    }
  });
  if (!res.ok) {
    throw new Error(`RSS feed returned HTTP ${res.status}`);
  }
  const xml = await res.text();
  return parseYouTubeRssXml(xml, fallbackLabel);
}
function getServerYouTubeApiKey() {
  const raw = process.env.YOUTUBE_API_KEY || process.env.VITE_YOUTUBE_API_KEY || "";
  return String(raw).trim().replace(/^["']|["']$/g, "");
}
function cleanYouTubeApiErrorMessage(raw, statusCode) {
  let msg = "";
  if (raw && typeof raw === "object") {
    const record = raw;
    if (record.error && typeof record.error === "object" && "message" in record.error && typeof record.error.message === "string") {
      msg = record.error.message;
    } else if (typeof record.message === "string") {
      msg = record.message;
    }
  } else if (typeof raw === "string") {
    msg = raw;
  }
  const plain = decodeXmlEntities(msg.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  if (plain) {
    return plain.length > 220 ? `${plain.slice(0, 220)}...` : plain;
  }
  return `YouTube API returned HTTP ${statusCode}.`;
}
var GOOGLE_DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,80}$/;
function parseGoogleDriveVirusScanFormUrl(html, driveId) {
  const formActionMatch = html.match(
    /<form[^>]*id=["']download-form["'][^>]*action=["']([^"']+)["']/i
  ) || html.match(/<form[^>]*action=["'](https:\/\/drive\.usercontent\.google\.com\/download[^"']*)["']/i);
  if (!formActionMatch?.[1]) return null;
  let actionUrl;
  try {
    actionUrl = new URL(formActionMatch[1].replace(/&amp;/g, "&"));
  } catch {
    return null;
  }
  const host = actionUrl.hostname.toLowerCase();
  if (host !== "drive.usercontent.google.com" && host !== "drive.google.com") {
    return null;
  }
  const hiddenInputs = Array.from(
    html.matchAll(
      /<input[^>]*type=["']hidden["'][^>]*name=["']([^"']+)["'][^>]*value=["']([^"']*)["'][^>]*>/gi
    )
  );
  for (const m of hiddenInputs) {
    const key = m[1];
    const val = m[2];
    if (key) {
      actionUrl.searchParams.set(key, val);
    }
  }
  if (!actionUrl.searchParams.get("id")) {
    actionUrl.searchParams.set("id", driveId);
  }
  if (!actionUrl.searchParams.get("export")) {
    actionUrl.searchParams.set("export", "download");
  }
  if (!actionUrl.searchParams.get("confirm")) {
    actionUrl.searchParams.set("confirm", "t");
  }
  return actionUrl.toString();
}
async function resolveGoogleDriveMediaTarget(driveId) {
  const candidates = [
    `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t`,
    `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}&confirm=t`
  ];
  for (const candidate of candidates) {
    try {
      const probeRes = await fetch(candidate, {
        method: "GET",
        redirect: "follow",
        headers: {
          Range: "bytes=0-1",
          "User-Agent": "Mozilla/5.0 (compatible; USYFXPlayer/1.0)"
        },
        signal: AbortSignal.timeout(8e3)
      });
      const contentType = (probeRes.headers.get("content-type") || "").toLowerCase();
      if (probeRes.status === 401 || probeRes.status === 403 || probeRes.status === 404) {
        try {
          await probeRes.body?.cancel();
        } catch {
        }
        return { requiresEmbed: true };
      }
      if (probeRes.ok && !contentType.includes("text/html")) {
        const finalUrl = probeRes.url || candidate;
        try {
          await probeRes.body?.cancel();
        } catch {
        }
        return {
          streamUrl: finalUrl,
          contentType: contentType || "video/mp4"
        };
      }
      if (contentType.includes("text/html")) {
        const html = (await probeRes.text().catch(() => "")).slice(0, 64e3);
        const parsedFormUrl = parseGoogleDriveVirusScanFormUrl(html, driveId);
        if (parsedFormUrl) {
          return {
            streamUrl: parsedFormUrl,
            contentType: "video/mp4"
          };
        }
        if (/accounts\.google\.com|ServiceLogin|Sign in/i.test(html) || /Access denied|need access|You need permission/i.test(html)) {
          return { requiresEmbed: true };
        }
      } else {
        try {
          await probeRes.body?.cancel();
        } catch {
        }
      }
    } catch {
    }
  }
  return { requiresEmbed: true };
}
function isServerlessRuntime() {
  return Boolean(
    process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT
  );
}
async function handleDriveVideoUrl(driveId, res) {
  if (!GOOGLE_DRIVE_ID_RE.test(driveId)) {
    sendJson(res, 400, { error: "Invalid Google Drive file ID." });
    return;
  }
  const resolved = await resolveGoogleDriveMediaTarget(driveId);
  const proxyAvailable = !isServerlessRuntime();
  const anyRes = res;
  if (typeof anyRes.setHeader === "function") {
    anyRes.setHeader("Cache-Control", "public, max-age=180");
  }
  sendJson(res, 200, {
    ...resolved,
    proxyAvailable
  });
}
async function handleDriveVideoStream(driveId, req, res) {
  if (!GOOGLE_DRIVE_ID_RE.test(driveId)) {
    sendJson(res, 400, { error: "Invalid Google Drive file ID." });
    return;
  }
  const resolved = await resolveGoogleDriveMediaTarget(driveId);
  if (resolved.requiresEmbed || !resolved.streamUrl) {
    sendJson(res, 403, { error: "Google Drive video requires Drive preview player." });
    return;
  }
  let targetUrl;
  try {
    targetUrl = new URL(resolved.streamUrl);
  } catch {
    sendJson(res, 400, { error: "Invalid resolved stream URL." });
    return;
  }
  const host = targetUrl.hostname.toLowerCase();
  if (!host.endsWith(".googleusercontent.com") && host !== "drive.usercontent.google.com" && host !== "drive.google.com") {
    sendJson(res, 403, { error: "Blocked upstream media host." });
    return;
  }
  const rawRange = req.headers?.range;
  const rangeHeader = Array.isArray(rawRange) ? rawRange[0] : rawRange;
  const upstreamHeaders = {
    "User-Agent": "Mozilla/5.0 (compatible; USYFXPlayer/1.0)"
  };
  if (typeof rangeHeader === "string" && /^bytes=\d*-\d*$/i.test(rangeHeader.trim())) {
    upstreamHeaders.Range = rangeHeader.trim();
  }
  const controller = new AbortController();
  const nodeReq = req;
  if (typeof nodeReq.on === "function") {
    nodeReq.on("close", () => controller.abort());
  }
  try {
    const upstreamRes = await fetch(targetUrl.toString(), {
      method: "GET",
      redirect: "follow",
      headers: upstreamHeaders,
      signal: controller.signal
    });
    const upstreamCt = (upstreamRes.headers.get("content-type") || "").toLowerCase();
    if (!upstreamRes.ok || upstreamCt.includes("text/html") || !upstreamRes.body) {
      try {
        await upstreamRes.body?.cancel();
      } catch {
      }
      sendJson(res, 502, { error: "Google Drive direct stream unavailable." });
      return;
    }
    const nodeRes = res;
    const outContentType = upstreamCt.startsWith("video/") || upstreamCt.startsWith("audio/") ? upstreamCt : "video/mp4";
    const responseHeaders = {
      "Content-Type": outContentType,
      "Content-Disposition": "inline",
      "Accept-Ranges": upstreamRes.headers.get("accept-ranges") || "bytes",
      "Cache-Control": "public, max-age=300"
    };
    const contentLength = upstreamRes.headers.get("content-length");
    if (contentLength) {
      responseHeaders["Content-Length"] = contentLength;
    }
    const contentRange = upstreamRes.headers.get("content-range");
    if (contentRange) {
      responseHeaders["Content-Range"] = contentRange;
    }
    if (typeof nodeRes.writeHead === "function") {
      nodeRes.writeHead(upstreamRes.status, responseHeaders);
    } else {
      nodeRes.statusCode = upstreamRes.status;
      for (const [k, v] of Object.entries(responseHeaders)) {
        nodeRes.setHeader?.(k, v);
      }
    }
    const readable = Readable.fromWeb(
      upstreamRes.body
    );
    readable.on("error", () => {
      try {
        nodeRes.end();
      } catch {
      }
    });
    readable.pipe(nodeRes);
  } catch (err) {
    if (err?.name === "AbortError") return;
    if (!res.headersSent) {
      sendJson(res, 502, { error: "Failed to stream Google Drive video." });
    }
  }
}
async function handleYouTube(req, res) {
  const method = (req.method || "GET").toUpperCase();
  if (method === "OPTIONS") {
    const anyRes2 = res;
    anyRes2.statusCode = 204;
    if (typeof anyRes2.status === "function") {
      anyRes2.status(204);
    }
    if (typeof anyRes2.end === "function") {
      anyRes2.end();
    }
    return;
  }
  if (method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed. Use GET." });
    return;
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || "/api/youtube", "https://localhost");
  } catch {
    sendJson(res, 400, { error: "Invalid request URL." });
    return;
  }
  const op = (parsedUrl.searchParams.get("op") || "").trim();
  const driveIdParam = (parsedUrl.searchParams.get("id") || "").trim();
  if (op === "drive-url") {
    await handleDriveVideoUrl(driveIdParam, res);
    return;
  }
  if (op === "drive-stream") {
    await handleDriveVideoStream(driveIdParam, req, res);
    return;
  }
  const rawChannelId = (parsedUrl.searchParams.get("channelId") || "").trim();
  const rawQuery = (parsedUrl.searchParams.get("q") || "").trim().slice(0, 120);
  if (rawChannelId && !YOUTUBE_CHANNEL_ID_RE.test(rawChannelId)) {
    sendJson(res, 400, {
      error: 'Invalid YouTube Channel ID format. Expected an ID starting with "UC".'
    });
    return;
  }
  if (rawQuery && !rawChannelId) {
    const apiKey = getServerYouTubeApiKey();
    if (!apiKey) {
      sendJson(res, 400, {
        error: "YouTube search requires YOUTUBE_API_KEY or VITE_YOUTUBE_API_KEY in Vercel Environment Variables."
      });
      return;
    }
    try {
      const searchUrl = `https://www.googleapis.com/youtube/v3/search?${new URLSearchParams({
        part: "snippet",
        type: "video",
        videoEmbeddable: "true",
        safeSearch: "moderate",
        maxResults: "12",
        q: rawQuery,
        key: apiKey
      }).toString()}`;
      const apiRes = await fetch(searchUrl, {
        method: "GET",
        signal: AbortSignal.timeout(9e3)
      });
      const apiData = await apiRes.json().catch(() => ({}));
      if (!apiRes.ok) {
        const shortErr = cleanYouTubeApiErrorMessage(apiData, apiRes.status);
        const safeStatus = apiRes.status === 403 ? 400 : toSafeApiErrorStatus(apiRes.status);
        sendJson(res, safeStatus, { error: shortErr });
        return;
      }
      const videos = [];
      for (const item of apiData.items || []) {
        const videoId = typeof item.id === "string" ? item.id : item.id?.videoId || "";
        const title = item.snippet?.title ? decodeXmlEntities(item.snippet.title) : "";
        if (!YOUTUBE_VIDEO_ID_RE.test(videoId) || !title) continue;
        const thumb = item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        videos.push({
          id: videoId,
          title,
          channelTitle: decodeXmlEntities(item.snippet?.channelTitle || "YouTube"),
          channelId: item.snippet?.channelId || "",
          publishedAt: item.snippet?.publishedAt || "",
          thumbnailUrl: thumb,
          description: decodeXmlEntities(item.snippet?.description || "").slice(0, 260),
          source: "api"
        });
      }
      const anyRes2 = res;
      if (typeof anyRes2.setHeader === "function") {
        anyRes2.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=300");
      }
      sendJson(res, 200, {
        videos,
        channels: DEFAULT_YOUTUBE_CHANNELS,
        source: "api"
      });
      return;
    } catch (err) {
      sendJson(res, 500, {
        error: cleanYouTubeApiErrorMessage(err, 500)
      });
      return;
    }
  }
  const targets = rawChannelId ? [{ id: rawChannelId, label: rawChannelId }] : DEFAULT_YOUTUBE_CHANNELS;
  const settled = await Promise.allSettled(
    targets.map((ch) => fetchSingleYouTubeRssChannel(ch.id, ch.label))
  );
  const seenIds = /* @__PURE__ */ new Set();
  const collected = [];
  for (const outcome of settled) {
    if (outcome.status !== "fulfilled") continue;
    for (const item of outcome.value) {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      collected.push(item);
    }
  }
  collected.sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) || 0 : 0;
    const tb = b.publishedAt ? Date.parse(b.publishedAt) || 0 : 0;
    return tb - ta;
  });
  const anyRes = res;
  if (typeof anyRes.setHeader === "function") {
    anyRes.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=300");
  }
  sendJson(res, 200, {
    videos: collected.slice(0, 24),
    channels: DEFAULT_YOUTUBE_CHANNELS,
    source: "rss"
  });
}
var PAYSTACK_REF_RE = /^[a-zA-Z0-9_-]{4,128}$/;
var cachedNigerianBanks = null;
function resolvePaystackSecretKey() {
  let secretKey = (process.env.PAYSTACK_SECRET_KEY || "").trim().replace(/^['"]+|['"]+$/g, "").trim();
  if (secretKey.startsWith("PAYSTACK_SECRET_KEY=")) {
    secretKey = secretKey.slice("PAYSTACK_SECRET_KEY=".length).trim().replace(/^['"]+|['"]+$/g, "").trim();
  }
  if (!secretKey) {
    return {
      secretKey: "",
      error: "Paystack secret key (PAYSTACK_SECRET_KEY) is not configured on the server yet."
    };
  }
  if (secretKey.startsWith("pk_")) {
    return {
      secretKey: "",
      error: "PAYSTACK_SECRET_KEY contains a Public Key (pk_...). Replace it with your Paystack Live Secret Key (sk_live_...)."
    };
  }
  return { secretKey };
}
async function handlePaystackSubaccount(req, res) {
  const method = (req.method || "GET").toUpperCase();
  if (method === "OPTIONS") {
    const anyRes = res;
    anyRes.statusCode = 204;
    if (typeof anyRes.status === "function") anyRes.status(204);
    if (typeof anyRes.end === "function") anyRes.end();
    return;
  }
  let body = {};
  if (method === "POST") {
    try {
      body = await readJsonBody(req);
    } catch (err) {
      const info = getUpstreamErrorInfo(err);
      sendJson(res, info.status, { error: info.rawMessage });
      return;
    }
  } else if (method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed. Use GET or POST." });
    return;
  }
  const parsedUrl = new URL(req.url || "/api/paystack-subaccount", "http://localhost");
  const action = typeof body.action === "string" && body.action.trim() ? body.action.trim() : parsedUrl.searchParams.get("action") || (method === "GET" ? "banks" : "");
  if (action === "public-config") {
    await handlePublicConfig(req, res);
    return;
  }
  const { secretKey, error: keyError } = resolvePaystackSecretKey();
  if (action === "status") {
    const publicCfg = resolvePublicFrontendConfig();
    const keyMode = secretKey.startsWith("sk_live_") ? "live" : secretKey.startsWith("sk_test_") ? "test" : "unconfigured";
    sendJson(res, 200, {
      secretKeyConfigured: Boolean(secretKey),
      publicKeyConfigured: Boolean(publicCfg.paystackPublicKey),
      secretKeyError: keyError || null,
      keyMode
    });
    return;
  }
  if (action === "banks") {
    if (cachedNigerianBanks && Date.now() - cachedNigerianBanks.fetchedAt < 60 * 60 * 1e3) {
      sendJson(res, 200, { banks: cachedNigerianBanks.banks, source: "cache" });
      return;
    }
    try {
      const headers = {
        "Content-Type": "application/json"
      };
      if (secretKey) {
        headers.Authorization = `Bearer ${secretKey}`;
      }
      const banksRes = await fetch(
        "https://api.paystack.co/bank?country=nigeria&perPage=200",
        {
          method: "GET",
          headers,
          signal: AbortSignal.timeout(1e4)
        }
      );
      const banksPayload = await banksRes.json().catch(() => ({}));
      if (banksRes.ok && banksPayload.status && Array.isArray(banksPayload.data)) {
        const seenCodes = /* @__PURE__ */ new Set();
        const banks = [];
        for (const item of banksPayload.data) {
          if (item.active === false) continue;
          const name = typeof item.name === "string" ? item.name.trim() : "";
          const code = typeof item.code === "string" ? item.code.trim() : "";
          if (!name || !code || seenCodes.has(code)) continue;
          seenCodes.add(code);
          banks.push({ name, code });
        }
        if (banks.length > 0) {
          banks.sort((a, b) => a.name.localeCompare(b.name));
          cachedNigerianBanks = { banks, fetchedAt: Date.now() };
          sendJson(res, 200, { banks, source: "paystack" });
          return;
        }
      }
    } catch {
    }
    sendJson(res, 502, {
      error: "Unable to fetch live Nigerian banks from Paystack right now.",
      banks: []
    });
    return;
  }
  if (!secretKey) {
    sendJson(res, 500, { error: keyError || "Missing PAYSTACK_SECRET_KEY." });
    return;
  }
  if (action === "resolve") {
    const accountNumber = typeof body.accountNumber === "string" ? body.accountNumber.replace(/\D/g, "").slice(0, 20) : "";
    const bankCode = typeof body.bankCode === "string" ? body.bankCode.trim().slice(0, 20) : "";
    if (accountNumber.length < 10 || !bankCode) {
      sendJson(res, 400, {
        error: "Enter a 10-digit account number and select a bank first."
      });
      return;
    }
    try {
      const resolveRes = await fetch(
        `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${secretKey}`,
            "Content-Type": "application/json"
          },
          signal: AbortSignal.timeout(1e4)
        }
      );
      const payload = await resolveRes.json().catch(() => ({}));
      if (!resolveRes.ok || !payload.status || !payload.data?.account_name) {
        sendJson(res, 400, {
          error: typeof payload.message === "string" && payload.message.trim() ? payload.message.trim() : "Could not verify bank account name with Paystack."
        });
        return;
      }
      sendJson(res, 200, {
        resolved: true,
        accountNumber: payload.data.account_number || accountNumber,
        accountName: payload.data.account_name,
        bankCode
      });
      return;
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error && err.message.trim() ? err.message.trim() : "Unable to reach Paystack bank verification."
      });
      return;
    }
  }
  if (action === "create_subaccount") {
    const businessName = typeof body.businessName === "string" ? body.businessName.trim().slice(0, 80) : "";
    const bankCode = typeof body.bankCode === "string" ? body.bankCode.trim().slice(0, 20) : "";
    const accountNumber = typeof body.accountNumber === "string" ? body.accountNumber.replace(/\D/g, "").slice(0, 20) : "";
    const existingSubaccountCode = typeof body.existingSubaccountCode === "string" ? body.existingSubaccountCode.trim().slice(0, 64) : "";
    if (!businessName || !bankCode || accountNumber.length < 10) {
      sendJson(res, 400, {
        error: "Creator name, bank selection, and a 10-digit account number are required to enable 90% automatic Paystack payouts."
      });
      return;
    }
    try {
      const canUpdateExisting = /^ACCT_[a-zA-Z0-9]+$/.test(existingSubaccountCode);
      const sendSubaccountRequest = async (endpoint, methodName) => {
        const res2 = await fetch(endpoint, {
          method: methodName,
          headers: {
            Authorization: `Bearer ${secretKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            business_name: businessName,
            settlement_bank: bankCode,
            account_number: accountNumber,
            percentage_charge: 10
          }),
          signal: AbortSignal.timeout(12e3)
        });
        const payload = await res2.json().catch(() => ({}));
        return { res: res2, payload };
      };
      let { res: subRes, payload: subPayload } = canUpdateExisting ? await sendSubaccountRequest(
        `https://api.paystack.co/subaccount/${encodeURIComponent(existingSubaccountCode)}`,
        "PUT"
      ) : await sendSubaccountRequest("https://api.paystack.co/subaccount", "POST");
      if (canUpdateExisting && (!subRes.ok || !subPayload.status || !subPayload.data?.subaccount_code)) {
        ({ res: subRes, payload: subPayload } = await sendSubaccountRequest(
          "https://api.paystack.co/subaccount",
          "POST"
        ));
      }
      if (!subRes.ok || !subPayload.status || !subPayload.data?.subaccount_code) {
        sendJson(res, 400, {
          error: typeof subPayload.message === "string" && subPayload.message.trim() ? subPayload.message.trim() : "Paystack could not create creator split subaccount."
        });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        subaccountCode: subPayload.data.subaccount_code,
        accountName: typeof subPayload.data.account_name === "string" ? subPayload.data.account_name : "",
        settlementBank: typeof subPayload.data.settlement_bank === "string" ? subPayload.data.settlement_bank : bankCode,
        percentageCharge: 10
      });
      return;
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error && err.message.trim() ? err.message.trim() : "Unable to reach Paystack subaccount service."
      });
      return;
    }
  }
  sendJson(res, 400, {
    error: "Unsupported action. Use banks, resolve, or create_subaccount."
  });
}
async function handlePaystackPayout(req, res) {
  if (!ensurePostMethod(req, res)) return;
  const { secretKey, error: keyError } = resolvePaystackSecretKey();
  if (!secretKey) {
    sendJson(res, 500, { error: keyError || "Missing PAYSTACK_SECRET_KEY." });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const amountNgn = Math.round(Number(body.amountNgn ?? 0));
  const bankCode = typeof body.bankCode === "string" ? body.bankCode.trim().slice(0, 20) : "";
  const accountNumber = typeof body.accountNumber === "string" ? body.accountNumber.replace(/\D/g, "").slice(0, 20) : "";
  const accountName = typeof body.accountName === "string" ? body.accountName.trim().slice(0, 100) : "";
  const creatorName = typeof body.creatorName === "string" ? body.creatorName.trim().slice(0, 80) : accountName;
  const rawReference = typeof body.reference === "string" && PAYSTACK_REF_RE.test(body.reference.trim()) ? body.reference.trim() : `WC_PAYOUT_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  if (!Number.isFinite(amountNgn) || amountNgn < 100) {
    sendJson(res, 400, { error: "Minimum payout transfer is \u20A6100 NGN." });
    return;
  }
  if (!bankCode || accountNumber.length < 10 || !accountName) {
    sendJson(res, 200, {
      transferred: false,
      status: "pending",
      error: "Bank code or 10-digit account number is missing; saved for manual review."
    });
    return;
  }
  try {
    const recRes = await fetch("https://api.paystack.co/transferrecipient", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        type: "nuban",
        name: accountName,
        account_number: accountNumber,
        bank_code: bankCode,
        currency: "NGN"
      }),
      signal: AbortSignal.timeout(1e4)
    });
    const recPayload = await recRes.json().catch(() => ({}));
    if (!recRes.ok || !recPayload.status || !recPayload.data?.recipient_code) {
      sendJson(res, 200, {
        transferred: false,
        status: "pending",
        error: typeof recPayload.message === "string" && recPayload.message.trim() ? recPayload.message.trim() : "Unable to register Paystack transfer recipient."
      });
      return;
    }
    const trRes = await fetch("https://api.paystack.co/transfer", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        source: "balance",
        amount: amountNgn * 100,
        recipient: recPayload.data.recipient_code,
        reference: rawReference,
        reason: `USY FX creator payout for ${creatorName}`.slice(0, 100)
      }),
      signal: AbortSignal.timeout(12e3)
    });
    const trPayload = await trRes.json().catch(() => ({}));
    if (!trRes.ok || !trPayload.status || !trPayload.data?.transfer_code) {
      sendJson(res, 200, {
        transferred: false,
        status: "pending",
        error: typeof trPayload.message === "string" && trPayload.message.trim() ? trPayload.message.trim() : "Paystack transfer could not be initiated automatically."
      });
      return;
    }
    const paystackTransferStatus = String(trPayload.data.status || "").toLowerCase();
    const mappedStatus = paystackTransferStatus === "success" ? "paid" : "processing";
    sendJson(res, 200, {
      transferred: true,
      status: mappedStatus,
      transferCode: trPayload.data.transfer_code,
      reference: trPayload.data.reference || rawReference,
      message: typeof trPayload.message === "string" ? trPayload.message : "Transfer initiated."
    });
  } catch (err) {
    sendJson(res, 200, {
      transferred: false,
      status: "pending",
      error: err instanceof Error && err.message.trim() ? err.message.trim() : "Unable to reach Paystack Transfers API."
    });
  }
}
async function handleVerifyPaystack(req, res) {
  const method = (req.method || "GET").toUpperCase();
  if (method === "OPTIONS") {
    const anyRes = res;
    anyRes.statusCode = 204;
    if (typeof anyRes.status === "function") anyRes.status(204);
    if (typeof anyRes.end === "function") anyRes.end();
    return;
  }
  if (method !== "POST" && method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed. Use POST." });
    return;
  }
  const { secretKey, error: keyError } = resolvePaystackSecretKey();
  if (!secretKey) {
    sendJson(res, 500, {
      error: keyError || "Paystack secret key (PAYSTACK_SECRET_KEY) is not configured on the server yet."
    });
    return;
  }
  let body = {};
  if (method === "POST") {
    body = await readJsonBody(req);
  }
  let queryParams = null;
  try {
    queryParams = new URL(req.url || "/api/verify-paystack", "http://localhost").searchParams;
  } catch {
    queryParams = null;
  }
  const reference = (typeof body.reference === "string" && body.reference.trim() ? body.reference : queryParams?.get("reference") || "").trim();
  const channelId = (typeof body.channelId === "string" && body.channelId.trim() ? body.channelId : queryParams?.get("channelId") || "").trim();
  const expectedSubaccountCode = (typeof body.expectedSubaccountCode === "string" && body.expectedSubaccountCode.trim() ? body.expectedSubaccountCode : queryParams?.get("expectedSubaccountCode") || "").trim();
  const rawCycle = typeof body.billingCycle === "string" ? body.billingCycle : queryParams?.get("billingCycle") || "";
  const billingCycle = rawCycle === "weekly" || rawCycle === "monthly" || rawCycle === "once" ? rawCycle : "monthly";
  const expectedAmountNgn = Math.round(
    Number(
      body.expectedAmountNgn ?? queryParams?.get("expectedAmountNgn") ?? 0
    )
  );
  if (method === "GET" && !reference) {
    sendJson(res, 400, {
      error: "Verification request lost its payload during a browser redirect. Please refresh the page and verify your Paystack reference."
    });
    return;
  }
  if (!PAYSTACK_REF_RE.test(reference)) {
    sendJson(res, 400, { error: "Invalid Paystack transaction reference." });
    return;
  }
  if (!PAYSTACK_REF_RE.test(channelId)) {
    sendJson(res, 400, { error: "Invalid channel identifier." });
    return;
  }
  if (!Number.isFinite(expectedAmountNgn) || expectedAmountNgn < 100) {
    sendJson(res, 400, {
      error: "Minimum channel price is \u20A6100 NGN."
    });
    return;
  }
  try {
    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json"
        },
        signal: AbortSignal.timeout(12e3)
      }
    );
    const payload = await verifyRes.json().catch(() => ({}));
    if (!verifyRes.ok || payload.status !== true || !payload.data) {
      sendJson(res, 400, {
        error: typeof payload.message === "string" && payload.message.trim() ? payload.message.trim() : "Unable to verify transaction with Paystack."
      });
      return;
    }
    const tx = payload.data;
    const txStatus = String(tx.status || "").toLowerCase();
    const currency = String(tx.currency || "").toUpperCase();
    const paidKobo = Number(tx.amount ?? 0);
    const expectedKobo = expectedAmountNgn * 100;
    if (txStatus !== "success") {
      sendJson(res, 400, {
        error: `Paystack payment was not successful (status: ${txStatus || "unknown"}).`
      });
      return;
    }
    if (currency !== "NGN") {
      sendJson(res, 400, {
        error: `Unsupported currency "${currency || "unknown"}". Expected NGN.`
      });
      return;
    }
    if (!Number.isFinite(paidKobo) || paidKobo < expectedKobo) {
      sendJson(res, 400, {
        error: `Amount paid (\u20A6${Math.floor(paidKobo / 100)}) is less than the required channel price (\u20A6${expectedAmountNgn}).`
      });
      return;
    }
    const grossAmountNgn = Math.round(paidKobo / 100);
    const platformFeeNgn = Math.round(grossAmountNgn * 0.1);
    const creatorShareNgn = grossAmountNgn - platformFeeNgn;
    const durationDays = billingCycle === "once" ? 0 : billingCycle === "weekly" ? 7 : 30;
    const txSubaccountCode = typeof tx.subaccount?.subaccount_code === "string" ? tx.subaccount.subaccount_code.trim() : "";
    const subaccountSettled = Boolean(
      txSubaccountCode && (!expectedSubaccountCode || txSubaccountCode === expectedSubaccountCode)
    );
    const verifiedRef = String(tx.reference || reference);
    const customerEmail = typeof tx.customer?.email === "string" ? tx.customer.email : "";
    const authUser = await verifyFirebaseBearerUserOptional(req);
    if (authUser?.uid) {
      const rawHint = typeof body.categoryHint === "string" ? body.categoryHint.trim() : "";
      const validHintCategories = /* @__PURE__ */ new Set([
        "VIP Class",
        "Course",
        "Airtime",
        "Data",
        "Electricity",
        "Exam Pin",
        "Services",
        "Wallet Top-up"
      ]);
      let category = validHintCategories.has(
        rawHint
      ) ? rawHint : "VIP Class";
      let defaultDetails = `Paystack payment (${channelId})`;
      let computedProfitNgn = platformFeeNgn;
      if (!validHintCategories.has(rawHint)) {
        if (channelId === "data_wallet_topup") {
          category = "Wallet Top-up";
          defaultDetails = "VTU Wallet Top-up via Paystack";
          computedProfitNgn = 0;
        } else if (channelId === "svc_bills") {
          category = "Electricity";
          defaultDetails = "Utility Bill Order via Paystack";
          computedProfitNgn = Math.min(grossAmountNgn, 100);
        } else if (channelId.startsWith("svc_course_")) {
          category = "Course";
          defaultDetails = "Paid Course Enrollment via Paystack";
          computedProfitNgn = platformFeeNgn;
        } else if (channelId.startsWith("svc_escrow_")) {
          category = "Services";
          defaultDetails = "Marketplace Escrow Order via Paystack";
          computedProfitNgn = Math.round(grossAmountNgn * 0.05);
        } else if (channelId.startsWith("svc_verified_") || channelId.startsWith("svc_pro_ai_")) {
          category = "Services";
          defaultDetails = channelId.startsWith("svc_verified_") ? "Verified Blue Badge Subscription" : "Pro AI Assistant Payment";
          computedProfitNgn = grossAmountNgn;
        } else if (channelId.startsWith("acad_") || channelId.startsWith("course_")) {
          category = "Course";
          defaultDetails = "Usy FX Academy Course Enrollment";
          computedProfitNgn = grossAmountNgn;
        } else {
          category = "VIP Class";
          defaultDetails = `VIP Channel Subscription (${channelId})`;
          computedProfitNgn = platformFeeNgn;
        }
      } else if (category === "Wallet Top-up") {
        computedProfitNgn = 0;
        defaultDetails = "VTU Wallet Top-up via Paystack";
      } else if (category === "Course" && !channelId.startsWith("svc_course_")) {
        computedProfitNgn = grossAmountNgn;
        defaultDetails = "Usy FX Academy Course Enrollment";
      } else if (category === "Services") {
        computedProfitNgn = channelId.startsWith("svc_escrow_") ? Math.round(grossAmountNgn * 0.05) : channelId === "svc_bills" ? Math.min(grossAmountNgn, 100) : grossAmountNgn;
      }
      const customProfitRaw = typeof body.profitNgn === "number" && Number.isFinite(body.profitNgn) ? Math.round(body.profitNgn) : null;
      if (customProfitRaw !== null && customProfitRaw >= 0 && customProfitRaw <= grossAmountNgn) {
        computedProfitNgn = customProfitRaw;
      }
      const bodyDetails = typeof body.details === "string" && body.details.trim() ? body.details.trim().slice(0, 300) : defaultDetails;
      const bodyCustomerName = typeof body.customerName === "string" && body.customerName.trim() ? body.customerName.trim().slice(0, 100) : authUser.displayName || (customerEmail ? customerEmail.split("@")[0] : "") || (authUser.email ? authUser.email.split("@")[0] : "") || "Member";
      await writeLedgerTransactionToFirestore({
        idToken: authUser.idToken,
        userId: authUser.uid,
        transactionId: `TX_PS_${verifiedRef}`,
        category,
        customerName: bodyCustomerName,
        customerEmail: customerEmail || authUser.email || "",
        details: bodyDetails,
        amountNgn: grossAmountNgn,
        profitNgn: computedProfitNgn,
        status: "success",
        reference: verifiedRef,
        paymentMethod: "paystack"
      });
    }
    sendJson(res, 200, {
      verified: true,
      reference: verifiedRef,
      channelId,
      billingCycle,
      durationDays,
      currency: "NGN",
      grossAmountNgn,
      platformFeeNgn,
      creatorShareNgn,
      subaccountCode: txSubaccountCode,
      subaccountSettled,
      paidAt: typeof tx.paid_at === "string" ? tx.paid_at : "",
      customerEmail
    });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error && err.message.trim() ? err.message.trim() : "Unable to reach Paystack verification servers."
    });
  }
}
var DATA_PROFIT_PER_GB_NGN = 100;
function computeDataProfitNgn(planLabel) {
  const match = planLabel.match(/([\d,]+(?:\.\d+)?)\s*(TB|GB|MB)/i);
  if (!match) {
    return 50;
  }
  const qty = Number(match[1].replace(/,/g, ""));
  const unit = match[2].toUpperCase();
  if (!Number.isFinite(qty) || qty <= 0) return 50;
  let gbEquivalent = 0;
  if (unit === "TB") {
    gbEquivalent = qty * 1e3;
  } else if (unit === "GB") {
    gbEquivalent = qty;
  } else {
    gbEquivalent = qty / 1e3;
  }
  return Math.max(10, Math.round(gbEquivalent * DATA_PROFIT_PER_GB_NGN));
}
function applyRetailMarkup(plan) {
  const wholesalePriceNgn = Math.ceil(plan.priceNgn);
  const profitNgn = computeDataProfitNgn(`${plan.dataSize} ${plan.name}`);
  return {
    ...plan,
    wholesalePriceNgn,
    profitNgn,
    priceNgn: wholesalePriceNgn + profitNgn
  };
}
var DEFAULT_SMEPLUG_NETWORKS = [
  { id: "1", name: "MTN" },
  { id: "2", name: "Airtel" },
  { id: "4", name: "Glo" },
  { id: "3", name: "9mobile" }
];
var DATA_PLAN_ID_RE = /^[a-zA-Z0-9_.-]{1,64}$/;
var NIGERIAN_PHONE_RE = /^0[789]\d{9}$/;
var cachedFirebaseConfig = null;
var consumedWalletTxRefs = /* @__PURE__ */ new Set();
var cachedSmePlugCatalog = null;
var cachedVtpassDataCatalog = null;
var inflightVtpassDataCatalog = null;
var cachedBilalsadasubCatalog = null;
var inflightBilalsadasubCatalog = null;
function getFirebaseAppletConfig() {
  if (cachedFirebaseConfig !== null) return cachedFirebaseConfig;
  const envApiKey = (process.env.FIREBASE_WEB_API_KEY || process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || "").trim().replace(/^['"]+|['"]+$/g, "").trim();
  const envProjectId = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "").trim().replace(/^['"]+|['"]+$/g, "").trim();
  const envDbId = (process.env.FIRESTORE_DATABASE_ID || process.env.VITE_FIRESTORE_DATABASE_ID || "").trim().replace(/^['"]+|['"]+$/g, "").trim();
  let fileApiKey = "";
  let fileProjectId = "";
  let fileDbId = "";
  const candidatePaths = [
    path.resolve(process.cwd(), "firebase-applet-config.json"),
    path.resolve(process.cwd(), "..", "firebase-applet-config.json")
  ];
  if (process.env.LAMBDA_TASK_ROOT) {
    candidatePaths.unshift(
      path.resolve(process.env.LAMBDA_TASK_ROOT, "firebase-applet-config.json")
    );
  }
  if (typeof __dirname === "string" && __dirname) {
    candidatePaths.unshift(
      path.resolve(__dirname, "firebase-applet-config.json"),
      path.resolve(__dirname, "..", "firebase-applet-config.json"),
      path.resolve(__dirname, "..", "..", "firebase-applet-config.json")
    );
  }
  for (const cfgPath of candidatePaths) {
    try {
      if (!fs.existsSync(cfgPath)) continue;
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      if (!fileApiKey && typeof parsed.apiKey === "string" && parsed.apiKey.trim()) {
        fileApiKey = parsed.apiKey.trim();
      }
      if (!fileProjectId && typeof parsed.projectId === "string" && parsed.projectId.trim()) {
        fileProjectId = parsed.projectId.trim();
      }
      if (!fileDbId && typeof parsed.firestoreDatabaseId === "string" && parsed.firestoreDatabaseId.trim()) {
        fileDbId = parsed.firestoreDatabaseId.trim();
      }
      if (fileApiKey && fileProjectId && fileDbId) break;
    } catch {
    }
  }
  cachedFirebaseConfig = {
    apiKey: envApiKey || fileApiKey,
    projectId: envProjectId || fileProjectId,
    firestoreDatabaseId: envDbId || fileDbId || "(default)"
  };
  return cachedFirebaseConfig;
}
async function verifyFirebaseBearerUser(req) {
  const rawAuth = req.headers.authorization || req.headers.Authorization;
  const headerVal = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  const idToken = typeof headerVal === "string" && /^Bearer\s+/i.test(headerVal) ? headerVal.replace(/^Bearer\s+/i, "").trim() : "";
  if (!idToken) {
    throw Object.assign(
      new Error("Authentication required. Please sign in to buy mobile data."),
      { status: 401 }
    );
  }
  const { apiKey: firebaseApiKey } = getFirebaseAppletConfig();
  if (!firebaseApiKey) {
    throw Object.assign(
      new Error("Firebase configuration missing on server."),
      { status: 500 }
    );
  }
  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(8e3)
    }
  );
  const lookupData = await lookupRes.json().catch(() => ({}));
  const account = lookupData.users?.[0];
  if (!lookupRes.ok || !account?.localId) {
    throw Object.assign(
      new Error("Invalid or expired session. Please sign in again."),
      { status: 401 }
    );
  }
  return {
    uid: account.localId,
    email: typeof account.email === "string" ? account.email : "",
    emailVerified: Boolean(account.emailVerified),
    displayName: typeof account.displayName === "string" ? account.displayName : "",
    phoneNumber: typeof account.phoneNumber === "string" ? account.phoneNumber : "",
    idToken
  };
}
async function verifyFirebaseBearerUserOptional(req) {
  try {
    return await verifyFirebaseBearerUser(req);
  } catch {
    return null;
  }
}
function sanitizeLedgerDocId(raw) {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 120);
  return cleaned.length >= 4 ? cleaned : `TX_${Date.now()}`;
}
async function writeLedgerTransactionToFirestore(params) {
  try {
    const { projectId, firestoreDatabaseId } = getFirebaseAppletConfig();
    if (!projectId || !params.idToken || !params.userId) return;
    const cleanTxId = sanitizeLedgerDocId(params.transactionId);
    const cleanCustomerName = params.customerName.trim().slice(0, 100) || params.customerEmail.split("@")[0] || "Customer";
    const cleanCustomerEmail = params.customerEmail.trim().slice(0, 254);
    const cleanDetails = params.details.trim().slice(0, 300) || params.category;
    const cleanReference = params.reference.trim().slice(0, 128) || cleanTxId;
    const safeAmount = Math.max(
      0,
      Math.min(1e8, Math.round(Number(params.amountNgn) || 0))
    );
    const safeProfit = Math.max(
      -1e8,
      Math.min(1e8, Math.round(Number(params.profitNgn) || 0))
    );
    const docName = `projects/${projectId}/databases/${firestoreDatabaseId}/documents/transactions/${cleanTxId}`;
    const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents:commit`;
    const fsRes = await fetch(commitUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.idToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields: {
                transactionId: { stringValue: cleanTxId },
                userId: { stringValue: params.userId },
                category: { stringValue: params.category },
                customerName: { stringValue: cleanCustomerName },
                customerEmail: { stringValue: cleanCustomerEmail },
                details: { stringValue: cleanDetails },
                amountNgn: { integerValue: String(safeAmount) },
                profitNgn: { integerValue: String(safeProfit) },
                status: { stringValue: params.status },
                reference: { stringValue: cleanReference },
                paymentMethod: { stringValue: params.paymentMethod },
                entrySource: { stringValue: "auto" },
                createdBy: { stringValue: params.userId }
              }
            },
            updateTransforms: [
              { fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" },
              { fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }
            ],
            currentDocument: { exists: false }
          }
        ]
      }),
      signal: AbortSignal.timeout(8e3)
    });
    if (!fsRes.ok && fsRes.status !== 409) {
      const errBody = await fsRes.text().catch(() => "");
      console.error("[Ledger] Failed to auto-log transaction:", {
        status: fsRes.status,
        txId: cleanTxId,
        detail: errBody.slice(0, 200)
      });
    }
  } catch (err) {
    console.error("[Ledger] Auto-log error:", err);
  }
}
async function verifyWalletDebitInFirestore(params) {
  const { projectId, firestoreDatabaseId } = getFirebaseAppletConfig();
  if (!projectId) {
    throw Object.assign(
      new Error("Firebase project configuration missing on server."),
      { status: 500 }
    );
  }
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(
    firestoreDatabaseId
  )}/documents/dataTransactions/${encodeURIComponent(params.reference)}`;
  let fsRes = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    fsRes = await fetch(docUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${params.idToken}`,
        "Content-Type": "application/json"
      },
      signal: AbortSignal.timeout(8e3)
    });
    if (fsRes.status !== 404 || attempt === 1) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!fsRes || !fsRes.ok) {
    throw Object.assign(
      new Error(
        "Wallet debit verification failed. Please fund your wallet first and buy from your wallet balance."
      ),
      { status: 400 }
    );
  }
  const docPayload = await fsRes.json().catch(() => ({}));
  const fields = docPayload.fields || {};
  const docUserId = fields.userId?.stringValue || "";
  const docType = fields.type?.stringValue || "";
  const docMethod = fields.paymentMethod?.stringValue || "";
  const docStatus = fields.status?.stringValue || "";
  const docPhone = fields.phone?.stringValue || "";
  const docNetworkId = fields.networkId?.stringValue || "";
  const docPlanId = fields.planId?.stringValue || "";
  const docAmountNgn = Math.round(
    Number(fields.amountNgn?.integerValue ?? fields.amountNgn?.doubleValue ?? 0)
  );
  if (docUserId !== params.uid || docType !== "purchase" || docMethod !== "wallet" || docStatus !== "processing" || docPhone !== params.phone || docNetworkId !== params.networkId || docPlanId !== params.planId || !Number.isFinite(docAmountNgn) || docAmountNgn < params.requiredAmountNgn) {
    throw Object.assign(
      new Error(
        "Invalid or already used wallet transaction. Please fund your wallet and try again."
      ),
      { status: 400 }
    );
  }
}
function sanitizeGatewayBranding(raw) {
  return raw.replace(/bilal\s*sada\s*sub(?:\.com)?/gi, "USY FX").replace(/bilal\s*sub/gi, "USY FX").replace(/sme\s*plug(?:\.ng)?/gi, "USY FX").replace(/vt\s*pass(?:\.com)?/gi, "USY FX");
}
function resolveSmePlugApiKey() {
  let apiKey = (process.env.SMEPLUG_API_KEY || "").trim().replace(/^['"]+|['"]+$/g, "").trim();
  if (apiKey.startsWith("SMEPLUG_API_KEY=")) {
    apiKey = apiKey.slice("SMEPLUG_API_KEY=".length).trim().replace(/^['"]+|['"]+$/g, "").trim();
  }
  if (!apiKey) {
    return {
      apiKey: "",
      error: "USY FX Plus data route is not configured on the server yet."
    };
  }
  return { apiKey };
}
function canonicalNetworkName(raw) {
  const lower = raw.trim().toLowerCase();
  if (lower.includes("mtn")) return "MTN";
  if (lower.includes("airtel")) return "Airtel";
  if (lower.includes("glo")) return "Glo";
  if (lower === "t2" || lower.includes("9mobile") || lower.includes("etisalat")) {
    return "9mobile";
  }
  return raw.trim() || "Network";
}
function extractPlanTypeFromName(name) {
  const lower = name.toLowerCase();
  if (lower.includes("corporate") || lower.includes("[cg]")) return "Corporate";
  if (lower.includes("awoof")) return "Awoof";
  if (lower.includes("gifting")) return "Gifting";
  if (lower.includes("sme")) return "SME";
  if (lower.includes("social")) return "Social";
  if (lower.includes("night")) return "Night";
  return "Data";
}
function extractValidityFromName(name) {
  const dayMatch = name.match(/\b(\d+\s*Days?|\d+\s*Months?|\d+\s*hrs?)\b/i);
  if (dayMatch) return dayMatch[1];
  const lower = name.toLowerCase();
  if (lower.includes("daily")) return "1 Day";
  if (lower.includes("weekly")) return "7 Days";
  if (lower.includes("monthly")) return "30 Days";
  if (lower.includes("night")) return "Night";
  return "30 Days";
}
function normalizeSmePlugNetworks(rawData) {
  const items = [];
  const seen = /* @__PURE__ */ new Set();
  if (Array.isArray(rawData)) {
    for (const row of rawData) {
      if (!row || typeof row !== "object") continue;
      const obj = row;
      const id = String(obj.id ?? obj.network_id ?? obj.telco_id ?? "").trim();
      const name = canonicalNetworkName(
        String(obj.name ?? obj.network ?? obj.title ?? "")
      );
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      items.push({ id, name });
    }
  } else if (rawData && typeof rawData === "object") {
    for (const [key, val] of Object.entries(rawData)) {
      if (key === "status" || key === "message" || key === "msg") continue;
      const id = key.trim();
      const name = typeof val === "string" ? canonicalNetworkName(val) : val && typeof val === "object" ? canonicalNetworkName(
        String(
          val.name ?? val.network ?? val.title ?? ""
        )
      ) : "";
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      items.push({ id, name });
    }
  }
  const order = {
    MTN: 1,
    Airtel: 2,
    Glo: 3,
    "9mobile": 4
  };
  items.sort((a, b) => (order[a.name] ?? 99) - (order[b.name] ?? 99));
  return items;
}
function resolveNetworkIdFromHint(hint, networkMap) {
  const cleanHint = hint.trim();
  if (!cleanHint) return "";
  if (networkMap.has(cleanHint)) return cleanHint;
  const canonicalHint = canonicalNetworkName(cleanHint).toLowerCase();
  for (const [id, name] of networkMap.entries()) {
    if (name.toLowerCase() === canonicalHint) {
      return id;
    }
  }
  return cleanHint;
}
function normalizeSmePlugPlans(rawData, networkMap) {
  const rows = [];
  const collect = (node, hintNetworkKey, hintPlanType, depth = 0) => {
    if (!node || depth > 4) return;
    if (Array.isArray(node)) {
      for (const item of node) {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          rows.push({
            obj: item,
            hintNetworkKey,
            hintPlanType
          });
        }
      }
      return;
    }
    if (typeof node === "object") {
      const record = node;
      if (Array.isArray(record.plans)) {
        collect(record.plans, hintNetworkKey, hintPlanType, depth + 1);
        return;
      }
      if (Array.isArray(record.data)) {
        collect(record.data, hintNetworkKey, hintPlanType, depth + 1);
        return;
      }
      for (const [key, val] of Object.entries(record)) {
        if (key === "status" || key === "message" || key === "msg") continue;
        if (Array.isArray(val) || val && typeof val === "object") {
          const isNetworkKey = networkMap.has(key) || /mtn|airtel|glo|9mobile|etisalat|\bt2\b|^[1-9]\d?$/i.test(key.trim());
          collect(
            val,
            hintNetworkKey || (isNetworkKey ? key.trim() : void 0),
            hintNetworkKey && !isNetworkKey ? key.trim() : hintPlanType,
            depth + 1
          );
        }
      }
    }
  };
  collect(rawData);
  const plans = [];
  const seen = /* @__PURE__ */ new Set();
  for (const { obj, hintNetworkKey, hintPlanType } of rows) {
    const planId = String(obj.plan_id ?? obj.planId ?? obj.id ?? "").trim();
    const rawNetworkField = String(
      obj.network_id ?? obj.networkId ?? obj.telco_id ?? hintNetworkKey ?? obj.network ?? ""
    ).trim();
    const networkId = resolveNetworkIdFromHint(rawNetworkField, networkMap);
    if (!planId || !networkId) continue;
    const rawPriceStr = String(
      obj.amount ?? obj.price ?? obj.selling_price ?? obj.user_price ?? obj.cost ?? 0
    ).replace(/[^0-9.]/g, "");
    const rawPrice = Number(rawPriceStr);
    const priceNgn = Math.ceil(rawPrice);
    if (!Number.isFinite(priceNgn) || priceNgn <= 0) continue;
    const rawNetName = typeof obj.network === "string" && obj.network.trim() ? obj.network : networkMap.get(networkId) || (hintNetworkKey ? canonicalNetworkName(hintNetworkKey) : `Network ${networkId}`);
    const networkName = canonicalNetworkName(rawNetName);
    const rawName = String(
      obj.name ?? obj.plan_name ?? obj.data_size ?? obj.plan_size ?? obj.size ?? planId
    ).trim();
    if (/whatsapp|facebook|tiktok|ayoba|ig\/tt\/yt|instagram|opera|\bsocial\b/i.test(
      rawName
    )) {
      continue;
    }
    const explicitType = String(
      obj.plan_type ?? obj.planType ?? obj.type ?? hintPlanType ?? ""
    ).trim();
    const planType = explicitType || extractPlanTypeFromName(rawName);
    const dataSize = String(
      obj.data_size ?? obj.plan_size ?? obj.size ?? obj.plan ?? rawName
    ).trim();
    const explicitValidity = String(
      obj.duration ?? obj.validity ?? obj.month_validate ?? obj.days ?? ""
    ).trim();
    const validity = explicitValidity || extractValidityFromName(rawName);
    const name = rawName || `${networkName} ${dataSize} ${planType}`;
    const dedupeKey = `${networkId}:${planId}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    plans.push(
      applyRetailMarkup({
        planId,
        networkId,
        networkName,
        planType,
        dataSize,
        name,
        priceNgn,
        validity
      })
    );
  }
  plans.sort((a, b) => a.priceNgn - b.priceNgn);
  return plans;
}
var inflightSmePlugCatalog = null;
async function fetchLiveSmePlugCatalog(apiKey, forceRefresh = false, timeoutMs = 25e3) {
  if (!forceRefresh && cachedSmePlugCatalog && Date.now() - cachedSmePlugCatalog.fetchedAt < 15 * 60 * 1e3) {
    return {
      networks: cachedSmePlugCatalog.networks,
      plans: cachedSmePlugCatalog.plans
    };
  }
  if (inflightSmePlugCatalog) {
    return inflightSmePlugCatalog;
  }
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json"
  };
  inflightSmePlugCatalog = (async () => {
    try {
      const [networksRes, plansRes] = await Promise.all([
        fetch("https://smeplug.ng/api/v1/networks", {
          method: "GET",
          headers,
          signal: AbortSignal.timeout(Math.min(8e3, timeoutMs))
        }).catch(() => null),
        fetch("https://smeplug.ng/api/v1/data/plans", {
          method: "GET",
          headers,
          signal: AbortSignal.timeout(timeoutMs)
        })
      ]);
      const networksPayload = networksRes ? await networksRes.json().catch(() => ({})) : {};
      const plansPayload = await plansRes.json().catch(() => ({}));
      if (!plansRes.ok || plansPayload.status === false) {
        const errDetail = typeof plansPayload.message === "string" && plansPayload.message.trim() || typeof plansPayload.msg === "string" && plansPayload.msg.trim() || `USY FX returned HTTP ${plansRes.status} while loading data plans.`;
        throw new Error(sanitizeGatewayBranding(errDetail));
      }
      let networks = networksRes && networksRes.ok && networksPayload.status !== false ? normalizeSmePlugNetworks(
        networksPayload.data ?? networksPayload.networks ?? networksPayload
      ) : [];
      if (networks.length === 0) {
        networks = [...DEFAULT_SMEPLUG_NETWORKS];
      }
      const networkMap = new Map(networks.map((n) => [n.id, n.name]));
      const plans = normalizeSmePlugPlans(
        plansPayload.data ?? plansPayload.plans ?? plansPayload,
        networkMap
      );
      if (plans.length === 0) {
        const shapeHint = plansPayload.data && typeof plansPayload.data === "object" ? Object.keys(plansPayload.data).slice(0, 6).join(", ") : Object.keys(plansPayload).slice(0, 6).join(", ");
        throw new Error(
          shapeHint ? `No active USY FX data plans were returned (keys: ${shapeHint}).` : "No active USY FX data plans were returned."
        );
      }
      for (const plan of plans) {
        if (!networkMap.has(plan.networkId)) {
          networkMap.set(plan.networkId, plan.networkName);
          networks.push({ id: plan.networkId, name: plan.networkName });
        }
      }
      cachedSmePlugCatalog = {
        networks,
        plans,
        fetchedAt: Date.now()
      };
      return { networks, plans };
    } catch (err) {
      if (!forceRefresh && cachedSmePlugCatalog) {
        return {
          networks: cachedSmePlugCatalog.networks,
          plans: cachedSmePlugCatalog.plans
        };
      }
      throw err;
    } finally {
      inflightSmePlugCatalog = null;
    }
  })();
  return inflightSmePlugCatalog;
}
var VTPASS_DATA_SERVICES = [
  { networkId: "1", networkName: "MTN", dataServiceId: "mtn-data", airtimeServiceId: "mtn" },
  { networkId: "2", networkName: "Airtel", dataServiceId: "airtel-data", airtimeServiceId: "airtel" },
  { networkId: "4", networkName: "Glo", dataServiceId: "glo-data", airtimeServiceId: "glo" },
  { networkId: "3", networkName: "9mobile", dataServiceId: "etisalat-data", airtimeServiceId: "etisalat" }
];
function generateVtpassRequestId(seed = "") {
  const lagos = new Date(Date.now() + 60 * 60 * 1e3);
  const pad2 = (n) => String(n).padStart(2, "0");
  const prefix = `${lagos.getUTCFullYear()}${pad2(lagos.getUTCMonth() + 1)}${pad2(lagos.getUTCDate())}${pad2(lagos.getUTCHours())}${pad2(lagos.getUTCMinutes())}`;
  const cleanSeed = seed.replace(/[^a-zA-Z0-9]/g, "").slice(-10);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}${cleanSeed}${rand}`;
}
function extractVtpassPlanType(name) {
  const lower = name.toLowerCase();
  if (lower.includes("night") || lower.includes("12 - 5")) return "Night";
  if (lower.includes("social") || lower.includes("opera") || lower.includes("youtube")) {
    return "Social";
  }
  if (lower.includes("daily") || /\b1\s*day\b|\b2\s*days?\b/i.test(lower)) {
    return "Daily";
  }
  if (lower.includes("weekly") || /\b7\s*days?\b/i.test(lower)) {
    return "Weekly";
  }
  if (lower.includes("monthly") || /\b30\s*days?\b|\bmonth\b/i.test(lower)) {
    return "Monthly";
  }
  return "Data";
}
async function fetchVtpassDataCatalog(forceRefresh = false, timeoutMs = 1e4, vtpassKeys) {
  if (!forceRefresh && cachedVtpassDataCatalog && Date.now() - cachedVtpassDataCatalog.fetchedAt < 15 * 60 * 1e3) {
    return {
      networks: cachedVtpassDataCatalog.networks,
      plans: cachedVtpassDataCatalog.plans
    };
  }
  if (inflightVtpassDataCatalog) {
    return inflightVtpassDataCatalog;
  }
  inflightVtpassDataCatalog = (async () => {
    try {
      const headers = {
        Accept: "application/json",
        "User-Agent": "USYFX/1.0"
      };
      if (vtpassKeys?.apiKey) headers["api-key"] = vtpassKeys.apiKey;
      if (vtpassKeys?.secretKey) headers["secret-key"] = vtpassKeys.secretKey;
      const settled = await Promise.allSettled(
        VTPASS_DATA_SERVICES.map(async (svc) => {
          const res = await fetch(
            `https://vtpass.com/api/service-variations?serviceID=${encodeURIComponent(
              svc.dataServiceId
            )}`,
            {
              method: "GET",
              headers,
              signal: AbortSignal.timeout(timeoutMs)
            }
          );
          if (!res.ok) {
            throw new Error(`HTTP ${res.status} for ${svc.networkName}`);
          }
          const payload = await res.json().catch(() => ({}));
          const rawList = payload.content?.varations ?? payload.content?.variations ?? [];
          return { svc, rawList };
        })
      );
      const results = settled.filter(
        (r) => r.status === "fulfilled"
      ).map((r) => r.value);
      if (results.length === 0) {
        const firstErr = settled.find((r) => r.status === "rejected");
        throw new Error(
          firstErr?.reason instanceof Error && firstErr.reason.message ? sanitizeGatewayBranding(firstErr.reason.message) : "Unable to reach USY FX catalog endpoints."
        );
      }
      const plans = [];
      const seen = /* @__PURE__ */ new Set();
      for (const { svc, rawList } of results) {
        if (!Array.isArray(rawList)) continue;
        for (const row of rawList) {
          const variationCode = String(row?.variation_code || "").trim();
          const rawName = String(row?.name || "").trim();
          const amountNum = Math.ceil(Number(row?.variation_amount ?? 0));
          if (!variationCode || !rawName || !Number.isFinite(amountNum) || amountNum <= 0) {
            continue;
          }
          const planId = `vt_${svc.networkId}_${variationCode}`.slice(0, 64);
          if (!DATA_PLAN_ID_RE.test(planId)) continue;
          const dedupeKey = `${svc.networkId}:${planId}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          const cleanName = rawName.replace(/\s+/g, " ").trim().slice(0, 95);
          const validity = extractValidityFromName(cleanName).slice(0, 55);
          const planType = extractVtpassPlanType(cleanName);
          plans.push(
            applyRetailMarkup({
              planId,
              networkId: svc.networkId,
              networkName: svc.networkName,
              planType,
              dataSize: cleanName,
              name: cleanName,
              priceNgn: amountNum,
              validity,
              provider: "vtpass",
              serviceId: svc.dataServiceId,
              variationCode
            })
          );
        }
      }
      if (plans.length === 0) {
        throw new Error("No active USY FX data bundles returned.");
      }
      plans.sort((a, b) => a.priceNgn - b.priceNgn);
      cachedVtpassDataCatalog = {
        networks: [...DEFAULT_SMEPLUG_NETWORKS],
        plans,
        fetchedAt: Date.now()
      };
      return {
        networks: [...DEFAULT_SMEPLUG_NETWORKS],
        plans
      };
    } catch (err) {
      if (!forceRefresh && cachedVtpassDataCatalog) {
        return {
          networks: cachedVtpassDataCatalog.networks,
          plans: cachedVtpassDataCatalog.plans
        };
      }
      throw err;
    } finally {
      inflightVtpassDataCatalog = null;
    }
  })();
  return inflightVtpassDataCatalog;
}
function signSmePlugPlanToken(plan, signingKey) {
  const payload = Buffer.from(
    JSON.stringify({
      p: plan.planId,
      n: plan.networkId,
      nn: plan.networkName,
      pt: plan.planType,
      ds: plan.dataSize,
      nm: plan.name,
      pr: Math.round(plan.priceNgn),
      wp: Math.round(plan.wholesalePriceNgn ?? plan.priceNgn),
      v: plan.validity,
      pv: plan.provider === "vtpass" ? "vtpass" : plan.provider === "bilalsadasub" ? "bilalsadasub" : "smeplug",
      sid: plan.serviceId || "",
      vc: plan.variationCode || "",
      exp: Date.now() + 24 * 60 * 60 * 1e3
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", signingKey).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
function attachSmePlugPlanTokens(plans, signingKey) {
  return plans.map((plan) => ({
    ...plan,
    planToken: signSmePlugPlanToken(plan, signingKey)
  }));
}
function verifySmePlugPlanToken(token, expectedPlanId, expectedNetworkId, signingKeys) {
  const parts = token.trim().split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return void 0;
  const [payloadB64, sigB64] = parts;
  const sigBuf = Buffer.from(sigB64, "utf8");
  const validSig = signingKeys.some((key) => {
    if (!key) return false;
    const expectedSig = crypto.createHmac("sha256", key).update(payloadB64).digest("base64url");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
  });
  if (!validSig) {
    return void 0;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    );
    if (parsed.p !== expectedPlanId || parsed.n !== expectedNetworkId || !Number.isFinite(parsed.pr) || Number(parsed.pr) <= 0 || !Number.isFinite(parsed.exp) || Date.now() > Number(parsed.exp)) {
      return void 0;
    }
    return {
      planId: parsed.p,
      networkId: parsed.n,
      networkName: parsed.nn || `Network ${parsed.n}`,
      planType: parsed.pt || "Data",
      dataSize: parsed.ds || parsed.nm || parsed.p,
      name: parsed.nm || parsed.ds || parsed.p,
      priceNgn: Math.round(Number(parsed.pr)),
      wholesalePriceNgn: Number.isFinite(parsed.wp) ? Math.round(Number(parsed.wp)) : Math.round(Number(parsed.pr)),
      validity: parsed.v || "30 Days",
      provider: parsed.pv === "vtpass" ? "vtpass" : parsed.pv === "bilalsadasub" ? "bilalsadasub" : "smeplug",
      serviceId: parsed.sid || void 0,
      variationCode: parsed.vc || void 0
    };
  } catch {
    return void 0;
  }
}
function resolveBilalsadasubApiKey() {
  const raw = (process.env.BILALSADASUB_API_KEY || process.env.BILALSADASUB_API_TOKEN || "").trim().replace(/^['"]+|['"]+$/g, "").trim();
  const strippedPrefix = raw.startsWith("BILALSADASUB_API_KEY=") ? raw.slice("BILALSADASUB_API_KEY=".length).trim() : raw.startsWith("BILALSADASUB_API_TOKEN=") ? raw.slice("BILALSADASUB_API_TOKEN=".length).trim() : raw;
  return strippedPrefix.replace(/^Token\s+/i, "").replace(/^Bearer\s+/i, "").replace(/^['"]+|['"]+$/g, "").trim();
}
function toBilalsadasubNetworkId(appNetworkId) {
  if (appNetworkId === "1") return 1;
  if (appNetworkId === "2") return 2;
  if (appNetworkId === "4") return 3;
  if (appNetworkId === "3") return 4;
  return Number(appNetworkId) || 1;
}
function fromBilalsadasubNetworkName(rawNetwork) {
  const upper = String(rawNetwork || "").trim().toUpperCase();
  if (upper === "MTN" || upper === "1") {
    return { appNetworkId: "1", networkName: "MTN", bilalNetworkId: 1 };
  }
  if (upper === "AIRTEL" || upper === "2") {
    return { appNetworkId: "2", networkName: "Airtel", bilalNetworkId: 2 };
  }
  if (upper === "GLO" || upper === "3") {
    return { appNetworkId: "4", networkName: "Glo", bilalNetworkId: 3 };
  }
  if (upper === "9MOBILE" || upper === "ETISALAT" || upper === "T2" || upper === "4") {
    return { appNetworkId: "3", networkName: "9mobile", bilalNetworkId: 4 };
  }
  return null;
}
function toBilalsadasubPhone(phone) {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("234") && digits.length === 13) {
    return `0${digits.slice(3)}`;
  }
  return digits;
}
function normalizeBilalPlanType(rawType) {
  const upper = rawType.trim().toUpperCase();
  if (upper.includes("SME")) return "SME";
  if (upper.includes("COOPERATE") || upper.includes("CORPORATE")) return "Corporate";
  if (upper.includes("GIFTING")) return "Gifting";
  if (upper.includes("AWOOF")) return "Awoof";
  if (upper.includes("NIGHT")) return "Night";
  return rawType.trim() || "Data";
}
async function fetchBilalsadasubDataCatalog(apiKey, forceRefresh = false, timeoutMs = 1e4) {
  if (!forceRefresh && cachedBilalsadasubCatalog && Date.now() - cachedBilalsadasubCatalog.fetchedAt < 15 * 60 * 1e3) {
    return {
      networks: cachedBilalsadasubCatalog.networks,
      plans: cachedBilalsadasubCatalog.plans
    };
  }
  if (inflightBilalsadasubCatalog) {
    return inflightBilalsadasubCatalog;
  }
  inflightBilalsadasubCatalog = (async () => {
    try {
      const res = await fetch("https://bilalsadasub.com/api/v1/plans/data", {
        method: "GET",
        headers: {
          Authorization: `Token ${apiKey}`,
          Accept: "application/json",
          "User-Agent": "USYFX/1.0"
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || payload.status === "fail" || !Array.isArray(payload.data)) {
        throw new Error(
          sanitizeGatewayBranding(
            payload.message || `USY FX catalog returned HTTP ${res.status}.`
          )
        );
      }
      const plans = [];
      const seen = /* @__PURE__ */ new Set();
      for (const row of payload.data) {
        const net = fromBilalsadasubNetworkName(row?.network);
        const rawPlanId = String(row?.plan_id ?? "").trim();
        const planNameRaw = String(row?.plan_name || "").replace(
          /(\d+(?:\.\d+)?)\s*(tb|gb|mb)(?:\s*(?:tb|gb|mb))+/gi,
          (_m, qty, unit) => `${qty}${unit.toUpperCase()}`
        ).replace(/\s+/g, " ").trim();
        const planTypeRaw = String(row?.plan_type || "Data").trim();
        const planDayRaw = String(row?.plan_day || "30 Days").trim();
        const amountNum = Math.ceil(Number(row?.amount ?? 0));
        if (!net || !rawPlanId || !planNameRaw || !Number.isFinite(amountNum) || amountNum <= 0) {
          continue;
        }
        const planId = `bs_${net.appNetworkId}_${rawPlanId}`.slice(0, 64);
        if (!DATA_PLAN_ID_RE.test(planId)) continue;
        const dedupeKey = `${net.appNetworkId}:${planId}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        const cleanType = normalizeBilalPlanType(planTypeRaw);
        const validity = (planDayRaw || extractValidityFromName(planNameRaw)).slice(0, 55);
        const displayName = `${planNameRaw} [${cleanType}] - ${validity}`.replace(/\s+/g, " ").trim().slice(0, 95);
        plans.push(
          applyRetailMarkup({
            planId,
            networkId: net.appNetworkId,
            networkName: net.networkName,
            planType: cleanType,
            dataSize: planNameRaw.slice(0, 60),
            name: displayName,
            priceNgn: amountNum,
            validity,
            provider: "bilalsadasub",
            serviceId: String(net.bilalNetworkId),
            variationCode: rawPlanId
          })
        );
      }
      if (plans.length === 0) {
        throw new Error("No active USY FX data plans returned.");
      }
      plans.sort((a, b) => a.priceNgn - b.priceNgn);
      cachedBilalsadasubCatalog = {
        networks: [...DEFAULT_SMEPLUG_NETWORKS],
        plans,
        fetchedAt: Date.now()
      };
      return {
        networks: [...DEFAULT_SMEPLUG_NETWORKS],
        plans
      };
    } catch (err) {
      if (!forceRefresh && cachedBilalsadasubCatalog) {
        return {
          networks: cachedBilalsadasubCatalog.networks,
          plans: cachedBilalsadasubCatalog.plans
        };
      }
      throw err;
    } finally {
      inflightBilalsadasubCatalog = null;
    }
  })();
  return inflightBilalsadasubCatalog;
}
async function handleDataPlans(req, res) {
  const method = (req.method || "GET").toUpperCase();
  if (method === "OPTIONS") {
    const anyRes = res;
    anyRes.statusCode = 204;
    if (typeof anyRes.status === "function") anyRes.status(204);
    if (typeof anyRes.end === "function") anyRes.end();
    return;
  }
  if (method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed. Use GET." });
    return;
  }
  let forceRefresh = false;
  let requestedProvider = "";
  try {
    const parsedUrl = new URL(req.url || "/api/data-plans", "http://localhost");
    forceRefresh = parsedUrl.searchParams.get("refresh") === "1";
    requestedProvider = (parsedUrl.searchParams.get("provider") || "").trim().toLowerCase();
  } catch {
    forceRefresh = false;
  }
  const { apiKey: smePlugKey, error: keyError } = resolveSmePlugApiKey();
  const vtpass = resolveVtpassKeys();
  const bilalKey = resolveBilalsadasubApiKey();
  const bilalsadasubConfigured = Boolean(bilalKey);
  const vtpassConfigured = Boolean(vtpass.apiKey && vtpass.secretKey);
  const smeplugConfigured = Boolean(smePlugKey);
  const signingKey = bilalKey || vtpass.secretKey || smePlugKey;
  const activeProvider = requestedProvider === "bilalsadasub" && bilalsadasubConfigured ? "bilalsadasub" : requestedProvider === "vtpass" && vtpassConfigured ? "vtpass" : requestedProvider === "smeplug" && smeplugConfigured ? "smeplug" : bilalsadasubConfigured ? "bilalsadasub" : vtpassConfigured ? "vtpass" : "smeplug";
  if (activeProvider === "bilalsadasub" && bilalKey) {
    const bsTimeoutMs = isServerlessRuntime() ? 8e3 : 12e3;
    try {
      const { networks, plans } = await fetchBilalsadasubDataCatalog(
        bilalKey,
        forceRefresh,
        bsTimeoutMs
      );
      sendJson(res, 200, {
        configured: true,
        bilalsadasubConfigured,
        vtpassConfigured,
        smeplugConfigured,
        provider: "bilalsadasub",
        source: "bilalsadasub",
        networks,
        plans: signingKey ? attachSmePlugPlanTokens(plans, signingKey) : plans
      });
      return;
    } catch (err) {
      sendJson(res, 200, {
        configured: true,
        bilalsadasubConfigured,
        vtpassConfigured,
        smeplugConfigured,
        provider: "bilalsadasub",
        source: "error",
        warning: err instanceof Error && err.message.trim() ? `Could not fetch live USY FX Fast plans (${sanitizeGatewayBranding(err.message.trim())}). Tap Refresh Plans or switch route.` : "Could not reach USY FX Fast plans right now. Tap Refresh Plans or switch route.",
        networks: [],
        plans: []
      });
      return;
    }
  }
  if (activeProvider === "vtpass" && vtpassConfigured) {
    const vtTimeoutMs = isServerlessRuntime() ? 7500 : 11e3;
    try {
      const { networks, plans } = await fetchVtpassDataCatalog(
        forceRefresh,
        vtTimeoutMs,
        vtpass
      );
      sendJson(res, 200, {
        configured: true,
        bilalsadasubConfigured,
        vtpassConfigured,
        smeplugConfigured,
        provider: "vtpass",
        source: "vtpass",
        networks,
        plans: signingKey ? attachSmePlugPlanTokens(plans, signingKey) : plans
      });
      return;
    } catch (err) {
      sendJson(res, 200, {
        configured: true,
        bilalsadasubConfigured,
        vtpassConfigured,
        smeplugConfigured,
        provider: "vtpass",
        source: "error",
        warning: err instanceof Error && err.message.trim() ? `Could not fetch live USY FX Direct plans (${sanitizeGatewayBranding(err.message.trim())}). Tap Refresh Plans or switch route.` : "Could not reach USY FX Direct plans right now. Tap Refresh Plans or switch route.",
        networks: [],
        plans: []
      });
      return;
    }
  }
  if (!smePlugKey) {
    sendJson(res, 200, {
      configured: false,
      bilalsadasubConfigured,
      vtpassConfigured,
      smeplugConfigured: false,
      provider: "smeplug",
      source: "unconfigured",
      warning: keyError || "No live VTU gateway API key is configured on the server yet (BILALSADASUB_API_KEY, VTPASS_API_KEY + VTPASS_SECRET_KEY, or SMEPLUG_API_KEY).",
      networks: [],
      plans: []
    });
    return;
  }
  const catalogTimeoutMs = isServerlessRuntime() ? 8500 : 25e3;
  try {
    const { networks, plans } = await fetchLiveSmePlugCatalog(
      smePlugKey,
      forceRefresh,
      catalogTimeoutMs
    );
    const taggedPlans = plans.map((p) => ({
      ...p,
      provider: "smeplug"
    }));
    sendJson(res, 200, {
      configured: true,
      bilalsadasubConfigured,
      vtpassConfigured,
      smeplugConfigured,
      provider: "smeplug",
      source: "smeplug",
      networks,
      plans: attachSmePlugPlanTokens(taggedPlans, signingKey || smePlugKey)
    });
  } catch (err) {
    sendJson(res, 200, {
      configured: true,
      bilalsadasubConfigured,
      vtpassConfigured,
      smeplugConfigured,
      provider: "smeplug",
      source: "error",
      warning: err instanceof Error && err.message.trim() ? `Could not fetch live USY FX Plus plans: ${sanitizeGatewayBranding(err.message.trim())}` : "Could not reach USY FX Plus plans right now. Tap Refresh Plans to retry.",
      networks: [],
      plans: []
    });
  }
}
async function handleBuyData(req, res) {
  if (!ensurePostMethod(req, res)) return;
  let authUser;
  try {
    authUser = await verifyFirebaseBearerUser(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const { apiKey: smePlugKey, error: keyError } = resolveSmePlugApiKey();
  const vtpass = resolveVtpassKeys();
  const bilalKey = resolveBilalsadasubApiKey();
  const bilalsadasubConfigured = Boolean(bilalKey);
  const vtpassConfigured = Boolean(vtpass.apiKey && vtpass.secretKey);
  if (!bilalsadasubConfigured && !smePlugKey && !vtpassConfigured) {
    sendJson(res, 500, {
      error: keyError || "USY FX data gateways are not configured on the server yet."
    });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const purchaseKind = body.kind === "airtime" ? "airtime" : "data";
  const networkId = typeof body.networkId === "string" || typeof body.networkId === "number" ? String(body.networkId).trim() : "";
  const planId = typeof body.planId === "string" || typeof body.planId === "number" ? String(body.planId).trim() : "";
  const requestedProvider = body.provider === "bilalsadasub" ? "bilalsadasub" : body.provider === "vtpass" ? "vtpass" : body.provider === "smeplug" ? "smeplug" : bilalsadasubConfigured ? "bilalsadasub" : vtpassConfigured ? "vtpass" : "smeplug";
  const airtimeAmountNgn = Math.round(
    Number(body.amountNgn ?? body.amount ?? 0)
  );
  const phone = typeof body.phone === "string" ? body.phone.replace(/\D/g, "").trim() : "";
  const paystackReference = typeof body.paystackReference === "string" ? body.paystackReference.trim() : "";
  const requestedPaymentMethod = typeof body.paymentMethod === "string" ? body.paymentMethod.trim() : "";
  const isVerifiedAdmin = authUser.email.trim().toLowerCase() === "usmanwadaalamin@gmail.com" && authUser.emailVerified;
  const effectivePaymentMethod = requestedPaymentMethod === "smeplug_direct" && isVerifiedAdmin ? "smeplug_direct" : "wallet";
  if (paystackReference) {
    sendJson(res, 400, {
      error: "Direct card/Paystack purchase is disabled. Please fund your wallet first and buy from your wallet balance."
    });
    return;
  }
  const customerRefInput = typeof body.customerReference === "string" ? body.customerReference.trim() : "";
  if (effectivePaymentMethod === "wallet" && !PAYSTACK_REF_RE.test(customerRefInput)) {
    sendJson(res, 400, {
      error: "Wallet debit reference is required. Please fund your wallet first before buying data or airtime."
    });
    return;
  }
  const rawCustomerRef = PAYSTACK_REF_RE.test(customerRefInput) ? customerRefInput : `WC_${purchaseKind === "airtime" ? "AIRTIME" : "DATA"}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  if (!networkId || !DATA_PLAN_ID_RE.test(networkId)) {
    sendJson(res, 400, { error: "Please select a valid mobile network." });
    return;
  }
  if (!NIGERIAN_PHONE_RE.test(phone)) {
    sendJson(res, 400, {
      error: "Enter a valid 11-digit Nigerian phone number (e.g., 08012345678)."
    });
    return;
  }
  let selectedPlan;
  let resolvedNetworkName = DEFAULT_SMEPLUG_NETWORKS.find((n) => n.id === networkId)?.name || `Network ${networkId}`;
  if (purchaseKind === "airtime") {
    if (!Number.isFinite(airtimeAmountNgn) || airtimeAmountNgn < 50 || airtimeAmountNgn > 5e4) {
      sendJson(res, 400, {
        error: "Enter an airtime amount between \u20A650 and \u20A650,000."
      });
      return;
    }
    if (smePlugKey && requestedProvider === "smeplug") {
      try {
        const catalog = await fetchLiveSmePlugCatalog(smePlugKey, false, 6e3);
        const foundNet = catalog.networks.find((n) => n.id === networkId);
        if (foundNet?.name) resolvedNetworkName = foundNet.name;
      } catch {
      }
    }
  } else {
    if (!planId || !DATA_PLAN_ID_RE.test(planId)) {
      sendJson(res, 400, { error: "Please select a valid data plan." });
      return;
    }
    const planTokenInput = typeof body.planToken === "string" ? body.planToken.trim() : "";
    if ((requestedProvider === "bilalsadasub" || planId.startsWith("bs_")) && cachedBilalsadasubCatalog && Date.now() - cachedBilalsadasubCatalog.fetchedAt < 15 * 60 * 1e3) {
      selectedPlan = cachedBilalsadasubCatalog.plans.find(
        (p) => p.planId === planId && p.networkId === networkId
      );
    }
    if (!selectedPlan && (requestedProvider === "vtpass" || planId.startsWith("vt_")) && cachedVtpassDataCatalog && Date.now() - cachedVtpassDataCatalog.fetchedAt < 15 * 60 * 1e3) {
      selectedPlan = cachedVtpassDataCatalog.plans.find(
        (p) => p.planId === planId && p.networkId === networkId
      );
    }
    if (!selectedPlan && cachedSmePlugCatalog && Date.now() - cachedSmePlugCatalog.fetchedAt < 15 * 60 * 1e3) {
      selectedPlan = cachedSmePlugCatalog.plans.find(
        (p) => p.planId === planId && p.networkId === networkId
      );
    }
    if (!selectedPlan && planTokenInput) {
      selectedPlan = verifySmePlugPlanToken(
        planTokenInput,
        planId,
        networkId,
        [bilalKey, vtpass.secretKey, smePlugKey]
      );
    }
    if (!selectedPlan && bilalsadasubConfigured && (requestedProvider === "bilalsadasub" || planId.startsWith("bs_"))) {
      try {
        const bsCatalog = await fetchBilalsadasubDataCatalog(
          bilalKey,
          false,
          isServerlessRuntime() ? 8e3 : 1e4
        );
        selectedPlan = bsCatalog.plans.find(
          (p) => p.planId === planId && p.networkId === networkId
        );
      } catch {
      }
    }
    if (!selectedPlan && vtpassConfigured && (requestedProvider === "vtpass" || planId.startsWith("vt_"))) {
      try {
        const vtCatalog = await fetchVtpassDataCatalog(
          false,
          isServerlessRuntime() ? 7500 : 9e3,
          vtpass
        );
        selectedPlan = vtCatalog.plans.find(
          (p) => p.planId === planId && p.networkId === networkId
        );
      } catch {
      }
    }
    if (!selectedPlan && smePlugKey && !planId.startsWith("vt_") && !planId.startsWith("bs_")) {
      const lookupTimeoutMs = isServerlessRuntime() ? 7e3 : 22e3;
      try {
        const catalog = await fetchLiveSmePlugCatalog(
          smePlugKey,
          false,
          lookupTimeoutMs
        );
        selectedPlan = catalog.plans.find(
          (p) => p.planId === planId && p.networkId === networkId
        );
      } catch {
      }
    }
    if (!selectedPlan) {
      sendJson(res, 400, {
        error: "Selected data plan is unavailable or outdated. Please refresh plans and select again."
      });
      return;
    }
  }
  const effectiveProvider = purchaseKind === "airtime" ? requestedProvider === "bilalsadasub" && bilalsadasubConfigured ? "bilalsadasub" : requestedProvider === "vtpass" && vtpassConfigured ? "vtpass" : "smeplug" : selectedPlan?.provider === "bilalsadasub" || planId.startsWith("bs_") ? "bilalsadasub" : selectedPlan?.provider === "vtpass" || planId.startsWith("vt_") ? "vtpass" : "smeplug";
  if (effectiveProvider === "bilalsadasub" && !bilalsadasubConfigured) {
    sendJson(res, 500, {
      error: "USY FX Fast route is not configured on the server yet."
    });
    return;
  }
  if (effectiveProvider === "vtpass" && !vtpassConfigured) {
    sendJson(res, 500, {
      error: "USY FX Direct route is not configured on the server yet."
    });
    return;
  }
  if (effectiveProvider === "smeplug" && !smePlugKey) {
    sendJson(res, 500, {
      error: keyError || "USY FX Plus route is not configured on the server yet."
    });
    return;
  }
  const requiredPriceNgn = purchaseKind === "airtime" ? airtimeAmountNgn : selectedPlan.priceNgn;
  if (effectivePaymentMethod === "wallet") {
    if (consumedWalletTxRefs.has(rawCustomerRef)) {
      sendJson(res, 400, {
        error: "This wallet purchase reference has already been processed."
      });
      return;
    }
    try {
      await verifyWalletDebitInFirestore({
        idToken: authUser.idToken,
        uid: authUser.uid,
        reference: rawCustomerRef,
        requiredAmountNgn: requiredPriceNgn,
        phone,
        networkId,
        planId: purchaseKind === "airtime" ? "airtime" : planId
      });
      if (consumedWalletTxRefs.size > 5e3) {
        consumedWalletTxRefs.clear();
      }
      consumedWalletTxRefs.add(rawCustomerRef);
    } catch (err) {
      const info = getUpstreamErrorInfo(err);
      sendJson(res, info.status, { error: info.rawMessage });
      return;
    }
  }
  if (effectiveProvider === "bilalsadasub") {
    const bilalNetworkId = purchaseKind === "data" && selectedPlan?.serviceId ? Number(selectedPlan.serviceId) || toBilalsadasubNetworkId(networkId) : toBilalsadasubNetworkId(networkId);
    const bilalPhone = toBilalsadasubPhone(phone);
    const bilalEndpoint = purchaseKind === "airtime" ? "https://bilalsadasub.com/api/topup" : "https://bilalsadasub.com/api/data";
    const bilalDataPlanId = purchaseKind === "data" ? Number(
      selectedPlan.variationCode || planId.replace(new RegExp(`^bs_${networkId}_`), "")
    ) : 0;
    if (purchaseKind === "data" && (!Number.isFinite(bilalDataPlanId) || bilalDataPlanId <= 0)) {
      sendJson(res, 400, { error: "Invalid USY FX data plan ID selected." });
      return;
    }
    const bilalBody = purchaseKind === "airtime" ? {
      network: bilalNetworkId,
      phone: bilalPhone,
      plan_type: "VTU",
      amount: airtimeAmountNgn,
      bypass: true,
      "request-id": rawCustomerRef
    } : {
      network: bilalNetworkId,
      phone: bilalPhone,
      data_plan: bilalDataPlanId,
      bypass: true,
      "request-id": rawCustomerRef
    };
    try {
      const bsRes = await fetch(bilalEndpoint, {
        method: "POST",
        headers: {
          Authorization: `Token ${bilalKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "USYFX/1.0"
        },
        body: JSON.stringify(bilalBody),
        signal: AbortSignal.timeout(22e3)
      });
      const rawText = await bsRes.text().catch(() => "");
      let bsPayload = {};
      if (rawText.trim()) {
        try {
          bsPayload = JSON.parse(rawText);
        } catch {
          bsPayload = {};
        }
      }
      const bsStatus = String(bsPayload.status ?? "").trim().toLowerCase();
      const isOk = bsRes.ok && (bsStatus === "success" || bsStatus === "successful" || bsStatus === "true" || bsStatus === "pending");
      if (!isOk) {
        const rawUpstreamErr = typeof bsPayload.message === "string" && bsPayload.message.trim() || typeof bsPayload.msg === "string" && bsPayload.msg.trim() || typeof bsPayload.error === "string" && bsPayload.error.trim() || typeof bsPayload.detail === "string" && bsPayload.detail.trim() || !rawText.trim().startsWith("<") && rawText.trim().slice(0, 180) || `Gateway returned HTTP ${bsRes.status}.`;
        console.error("[FastRoute] Purchase failed:", {
          httpStatus: bsRes.status,
          kind: purchaseKind,
          network: bilalNetworkId,
          plan: bilalDataPlanId,
          detail: rawUpstreamErr
        });
        let clientErrMsg = sanitizeGatewayBranding(rawUpstreamErr);
        if (/insufficient|balance/i.test(rawUpstreamErr)) {
          clientErrMsg = isVerifiedAdmin ? `Merchant balance on your Fast route dashboard is too low (${sanitizeGatewayBranding(rawUpstreamErr)}). Fund your merchant dashboard wallet and try again.` : "Data delivery service is temporarily busy. Please try again shortly.";
        } else if (bsRes.status === 401 || bsRes.status === 403) {
          clientErrMsg = isVerifiedAdmin ? `Fast route API authentication failed (HTTP ${bsRes.status}: ${sanitizeGatewayBranding(rawUpstreamErr)}). Check your API token in server settings.` : "Data delivery service is temporarily unavailable. Please try again shortly.";
        }
        sendJson(res, 400, { error: clientErrMsg });
        return;
      }
      const txStatus = bsStatus === "pending" ? "processing" : "success";
      const providerRef = typeof bsPayload["request-id"] === "string" && bsPayload["request-id"].trim() || rawCustomerRef;
      const customerLabel = authUser.displayName || (authUser.email ? authUser.email.split("@")[0] : "") || phone;
      const vtuPaymentMethod = effectivePaymentMethod === "wallet" ? "wallet" : "gateway";
      if (purchaseKind === "airtime") {
        await writeLedgerTransactionToFirestore({
          idToken: authUser.idToken,
          userId: authUser.uid,
          transactionId: `TX_VTU_${rawCustomerRef}`,
          category: "Airtime",
          customerName: customerLabel,
          customerEmail: authUser.email || "",
          details: `${resolvedNetworkName} \u20A6${airtimeAmountNgn.toLocaleString("en-NG")} Airtime to ${phone}`,
          amountNgn: airtimeAmountNgn,
          profitNgn: Math.round(airtimeAmountNgn * 0.02),
          status: txStatus === "processing" ? "pending" : "success",
          reference: rawCustomerRef,
          paymentMethod: vtuPaymentMethod
        });
        sendJson(res, 200, {
          ok: true,
          kind: "airtime",
          provider: "bilalsadasub",
          reference: rawCustomerRef,
          providerReference: providerRef,
          status: txStatus,
          providerStatus: bsStatus || "success",
          networkId,
          networkName: resolvedNetworkName,
          planId: "airtime",
          planName: `${resolvedNetworkName} \u20A6${airtimeAmountNgn.toLocaleString("en-NG")} Airtime`,
          validity: "Instant Airtime",
          phone,
          amountNgn: airtimeAmountNgn,
          message: sanitizeGatewayBranding(
            typeof bsPayload.message === "string" && bsPayload.message.trim() || `\u20A6${airtimeAmountNgn.toLocaleString("en-NG")} ${resolvedNetworkName} airtime sent to ${phone}.`
          ),
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        return;
      }
      const dataProfit = Math.max(
        0,
        Math.round(
          selectedPlan.profitNgn ?? selectedPlan.priceNgn - (selectedPlan.wholesalePriceNgn ?? selectedPlan.priceNgn)
        )
      );
      await writeLedgerTransactionToFirestore({
        idToken: authUser.idToken,
        userId: authUser.uid,
        transactionId: `TX_VTU_${rawCustomerRef}`,
        category: "Data",
        customerName: customerLabel,
        customerEmail: authUser.email || "",
        details: `${selectedPlan.name} (${selectedPlan.networkName}) to ${phone}`,
        amountNgn: selectedPlan.priceNgn,
        profitNgn: dataProfit,
        status: txStatus === "processing" ? "pending" : "success",
        reference: rawCustomerRef,
        paymentMethod: vtuPaymentMethod
      });
      sendJson(res, 200, {
        ok: true,
        kind: "data",
        provider: "bilalsadasub",
        reference: rawCustomerRef,
        providerReference: providerRef,
        status: txStatus,
        providerStatus: bsStatus || "success",
        networkId: selectedPlan.networkId,
        networkName: selectedPlan.networkName,
        planId: selectedPlan.planId,
        planName: selectedPlan.name,
        validity: selectedPlan.validity,
        phone,
        amountNgn: selectedPlan.priceNgn,
        message: sanitizeGatewayBranding(
          typeof bsPayload.message === "string" && bsPayload.message.trim() || `${selectedPlan.dataSize} (${selectedPlan.networkName}) sent to ${phone}.`
        ),
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      return;
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error && err.message.trim() ? sanitizeGatewayBranding(err.message.trim()) : "Unable to reach USY FX data servers right now."
      });
      return;
    }
  }
  if (effectiveProvider === "vtpass") {
    const svcConfig = VTPASS_DATA_SERVICES.find((s) => s.networkId === networkId);
    if (!svcConfig) {
      sendJson(res, 400, { error: "Unsupported network selected." });
      return;
    }
    const vtpassRequestId = generateVtpassRequestId(rawCustomerRef);
    const vtpassServiceId = purchaseKind === "airtime" ? svcConfig.airtimeServiceId : selectedPlan.serviceId || svcConfig.dataServiceId;
    const vtpassVariationCode = purchaseKind === "data" ? selectedPlan.variationCode || planId.replace(new RegExp(`^vt_${networkId}_`), "") : void 0;
    const vtpassPayAmount = purchaseKind === "airtime" ? airtimeAmountNgn : Math.max(10, selectedPlan.wholesalePriceNgn ?? selectedPlan.priceNgn);
    try {
      const vtRes = await fetch("https://vtpass.com/api/pay", {
        method: "POST",
        headers: {
          "api-key": vtpass.apiKey,
          "secret-key": vtpass.secretKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          request_id: vtpassRequestId,
          serviceID: vtpassServiceId,
          billersCode: phone,
          ...vtpassVariationCode ? { variation_code: vtpassVariationCode } : {},
          amount: vtpassPayAmount,
          phone
        }),
        signal: AbortSignal.timeout(22e3)
      });
      const vtPayload = await vtRes.json().catch(() => ({}));
      const vtCode = String(vtPayload.code || "").trim();
      const vtTxStatus = String(
        vtPayload.content?.transactions?.status || ""
      ).toLowerCase();
      const isOk = vtRes.ok && (vtCode === "000" || vtCode === "099");
      if (!isOk) {
        const errMsg = sanitizeGatewayBranding(
          vtPayload.response_description || "USY FX could not process this transaction."
        );
        sendJson(res, 400, { error: errMsg });
        return;
      }
      const providerRef = vtPayload.content?.transactions?.transactionId || vtPayload.requestId || vtpassRequestId;
      const txStatus = vtCode === "099" || vtTxStatus.includes("pending") ? "processing" : "success";
      const customerLabel = authUser.displayName || (authUser.email ? authUser.email.split("@")[0] : "") || phone;
      const vtuPaymentMethod = effectivePaymentMethod === "wallet" ? "wallet" : "gateway";
      if (purchaseKind === "airtime") {
        await writeLedgerTransactionToFirestore({
          idToken: authUser.idToken,
          userId: authUser.uid,
          transactionId: `TX_VTU_${rawCustomerRef}`,
          category: "Airtime",
          customerName: customerLabel,
          customerEmail: authUser.email || "",
          details: `${svcConfig.networkName} \u20A6${airtimeAmountNgn.toLocaleString("en-NG")} Airtime to ${phone}`,
          amountNgn: airtimeAmountNgn,
          profitNgn: Math.round(airtimeAmountNgn * 0.02),
          status: txStatus === "processing" ? "pending" : "success",
          reference: rawCustomerRef,
          paymentMethod: vtuPaymentMethod
        });
        sendJson(res, 200, {
          ok: true,
          kind: "airtime",
          provider: "vtpass",
          reference: rawCustomerRef,
          providerReference: providerRef,
          status: txStatus,
          providerStatus: vtPayload.content?.transactions?.status || "delivered",
          networkId,
          networkName: svcConfig.networkName,
          planId: "airtime",
          planName: `${svcConfig.networkName} \u20A6${airtimeAmountNgn.toLocaleString("en-NG")} Airtime`,
          validity: "Instant Airtime",
          phone,
          amountNgn: airtimeAmountNgn,
          message: `\u20A6${airtimeAmountNgn.toLocaleString("en-NG")} ${svcConfig.networkName} airtime sent to ${phone}.`,
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        return;
      }
      const dataProfit = Math.max(
        0,
        Math.round(
          selectedPlan.profitNgn ?? selectedPlan.priceNgn - (selectedPlan.wholesalePriceNgn ?? selectedPlan.priceNgn)
        )
      );
      await writeLedgerTransactionToFirestore({
        idToken: authUser.idToken,
        userId: authUser.uid,
        transactionId: `TX_VTU_${rawCustomerRef}`,
        category: "Data",
        customerName: customerLabel,
        customerEmail: authUser.email || "",
        details: `${selectedPlan.name} (${selectedPlan.networkName}) to ${phone}`,
        amountNgn: selectedPlan.priceNgn,
        profitNgn: dataProfit,
        status: txStatus === "processing" ? "pending" : "success",
        reference: rawCustomerRef,
        paymentMethod: vtuPaymentMethod
      });
      sendJson(res, 200, {
        ok: true,
        kind: "data",
        provider: "vtpass",
        reference: rawCustomerRef,
        providerReference: providerRef,
        status: txStatus,
        providerStatus: vtPayload.content?.transactions?.status || "delivered",
        networkId: selectedPlan.networkId,
        networkName: selectedPlan.networkName,
        planId: selectedPlan.planId,
        planName: selectedPlan.name,
        validity: selectedPlan.validity,
        phone,
        amountNgn: selectedPlan.priceNgn,
        message: `${selectedPlan.dataSize} (${selectedPlan.networkName}) sent to ${phone}.`,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      return;
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error && err.message.trim() ? sanitizeGatewayBranding(err.message.trim()) : "Unable to reach USY FX delivery servers right now."
      });
      return;
    }
  }
  const normalizedNetworkId = /^\d+$/.test(networkId) ? Number(networkId) : networkId;
  const normalizedPlanId = /^\d+$/.test(planId) ? Number(planId) : planId;
  const smePlugUrl = purchaseKind === "airtime" ? "https://smeplug.ng/api/v1/airtime/purchase" : "https://smeplug.ng/api/v1/data/purchase";
  const smePlugPayload = purchaseKind === "airtime" ? {
    network_id: normalizedNetworkId,
    phone_number: phone,
    amount: airtimeAmountNgn,
    customer_reference: rawCustomerRef
  } : {
    network_id: normalizedNetworkId,
    plan_id: normalizedPlanId,
    phone,
    customer_reference: rawCustomerRef
  };
  try {
    const purchaseRes = await fetch(smePlugUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${smePlugKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(smePlugPayload),
      signal: AbortSignal.timeout(2e4)
    });
    const purchasePayload = await purchaseRes.json().catch(() => ({}));
    if (!purchaseRes.ok || purchasePayload.status !== true) {
      const upstreamMsg = sanitizeGatewayBranding(
        typeof purchasePayload.data?.msg === "string" && purchasePayload.data.msg.trim() || typeof purchasePayload.message === "string" && purchasePayload.message.trim() || `USY FX could not process this ${purchaseKind === "airtime" ? "airtime" : "data"} purchase.`
      );
      sendJson(res, 400, { error: upstreamMsg });
      return;
    }
    const providerRef = typeof purchasePayload.data?.reference === "string" ? purchasePayload.data.reference.trim() : "";
    const rawProviderStatus = String(
      purchasePayload.data?.current_status || "success"
    ).toLowerCase();
    const txStatus = rawProviderStatus.includes("pending") || rawProviderStatus.includes("process") ? "processing" : "success";
    const customerLabel = authUser.displayName || (authUser.email ? authUser.email.split("@")[0] : "") || phone;
    const vtuPaymentMethod = effectivePaymentMethod === "wallet" ? "wallet" : "gateway";
    if (purchaseKind === "airtime") {
      await writeLedgerTransactionToFirestore({
        idToken: authUser.idToken,
        userId: authUser.uid,
        transactionId: `TX_VTU_${rawCustomerRef}`,
        category: "Airtime",
        customerName: customerLabel,
        customerEmail: authUser.email || "",
        details: `${resolvedNetworkName} \u20A6${airtimeAmountNgn.toLocaleString("en-NG")} Airtime to ${phone}`,
        amountNgn: airtimeAmountNgn,
        profitNgn: Math.round(airtimeAmountNgn * 0.02),
        status: txStatus === "processing" ? "pending" : "success",
        reference: rawCustomerRef,
        paymentMethod: vtuPaymentMethod
      });
      sendJson(res, 200, {
        ok: true,
        kind: "airtime",
        provider: "smeplug",
        reference: rawCustomerRef,
        providerReference: providerRef || rawCustomerRef,
        status: txStatus,
        providerStatus: purchasePayload.data?.current_status || "success",
        networkId,
        networkName: resolvedNetworkName,
        planId: "airtime",
        planName: `${resolvedNetworkName} \u20A6${airtimeAmountNgn.toLocaleString("en-NG")} Airtime`,
        validity: "Instant Airtime",
        phone,
        amountNgn: airtimeAmountNgn,
        message: sanitizeGatewayBranding(
          purchasePayload.data?.msg || purchasePayload.message || `\u20A6${airtimeAmountNgn.toLocaleString("en-NG")} ${resolvedNetworkName} airtime sent to ${phone}.`
        ),
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      return;
    }
    const dataProfit = Math.max(
      0,
      Math.round(
        selectedPlan.profitNgn ?? selectedPlan.priceNgn - (selectedPlan.wholesalePriceNgn ?? selectedPlan.priceNgn)
      )
    );
    await writeLedgerTransactionToFirestore({
      idToken: authUser.idToken,
      userId: authUser.uid,
      transactionId: `TX_VTU_${rawCustomerRef}`,
      category: "Data",
      customerName: customerLabel,
      customerEmail: authUser.email || "",
      details: `${selectedPlan.name} (${selectedPlan.networkName}) to ${phone}`,
      amountNgn: selectedPlan.priceNgn,
      profitNgn: dataProfit,
      status: txStatus === "processing" ? "pending" : "success",
      reference: rawCustomerRef,
      paymentMethod: vtuPaymentMethod
    });
    sendJson(res, 200, {
      ok: true,
      kind: "data",
      provider: "smeplug",
      reference: rawCustomerRef,
      providerReference: providerRef || rawCustomerRef,
      status: txStatus,
      providerStatus: purchasePayload.data?.current_status || "success",
      networkId: selectedPlan.networkId,
      networkName: selectedPlan.networkName,
      planId: selectedPlan.planId,
      planName: selectedPlan.name,
      validity: selectedPlan.validity,
      phone,
      amountNgn: selectedPlan.priceNgn,
      message: sanitizeGatewayBranding(
        purchasePayload.data?.msg || purchasePayload.message || `${selectedPlan.dataSize} ${selectedPlan.networkName} data sent to ${phone}.`
      ),
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error && err.message.trim() ? sanitizeGatewayBranding(err.message.trim()) : `Unable to reach USY FX ${purchaseKind === "airtime" ? "airtime" : "data"} servers right now.`
    });
  }
}
var DEFAULT_BILAL_DISCO_IDS = {
  "ikeja-electric": "1",
  "eko-electric": "2",
  "kano-electric": "3",
  "portharcourt-electric": "4",
  "jos-electric": "5",
  "ibadan-electric": "6",
  "kaduna-electric": "7",
  "abuja-electric": "8",
  "benin-electric": "9",
  "enugu-electric": "10",
  "yola-electric": "11",
  "aba-electric": "12"
};
var DEFAULT_BILAL_CABLE_IDS = {
  gotv: "1",
  dstv: "2",
  startimes: "3"
};
var DEFAULT_BILAL_EXAM_IDS = {
  waec: "1",
  neco: "2"
};
var cachedLiveBillsCatalog = null;
var vtpassRejectedCredentialsCache = null;
function mapDiscoNameToProviderId(rawName) {
  const lower = rawName.toLowerCase();
  if (lower.includes("kano") || lower.includes("kedco")) return "kano-electric";
  if (lower.includes("kaduna") || lower.includes("kaedco")) return "kaduna-electric";
  if (lower.includes("abuja") || lower.includes("aedc")) return "abuja-electric";
  if (lower.includes("ikeja") || lower.includes("ikedc")) return "ikeja-electric";
  if (lower.includes("eko") || lower.includes("ekedc")) return "eko-electric";
  if (lower.includes("jos") || lower.includes("jedc")) return "jos-electric";
  if (lower.includes("port") || lower.includes("phed")) return "portharcourt-electric";
  if (lower.includes("ibadan") || lower.includes("ibedc")) return "ibadan-electric";
  if (lower.includes("enugu") || lower.includes("eedc")) return "enugu-electric";
  if (lower.includes("benin") || lower.includes("bedc")) return "benin-electric";
  if (lower.includes("yola") || lower.includes("yedc")) return "yola-electric";
  if (lower.includes("aba") || lower.includes("aple")) return "aba-electric";
  return "";
}
function mapCableNameToProviderId(rawName) {
  const lower = rawName.toLowerCase();
  if (lower.includes("dstv")) return "dstv";
  if (lower.includes("gotv")) return "gotv";
  if (lower.includes("startime") || lower.includes("star time")) return "startimes";
  return "";
}
function mapExamNameToProviderId(rawName) {
  const lower = rawName.toLowerCase();
  if (lower.includes("waec")) return "waec";
  if (lower.includes("neco")) return "neco";
  if (lower.includes("jamb")) return "jamb";
  return "";
}
async function fetchBilalBillsMeta(bilalKey) {
  const meta = { discos: {}, cables: {}, exams: {} };
  if (!bilalKey) return meta;
  const headers = {
    Authorization: `Token ${bilalKey}`,
    Accept: "application/json",
    "User-Agent": "USYFX/1.0"
  };
  const [discosJson, cableJson, examsJson] = await Promise.all([
    fetch("https://bilalsadasub.com/api/v1/plans/discos", {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(7e3)
    }).then((r) => r.ok ? r.json() : null).catch(() => null),
    fetch("https://bilalsadasub.com/api/v1/plans/cable", {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(7e3)
    }).then((r) => r.ok ? r.json() : null).catch(() => null),
    fetch("https://bilalsadasub.com/api/v1/plans/exams", {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(7e3)
    }).then((r) => r.ok ? r.json() : null).catch(() => null)
  ]);
  const extractList = (payload) => {
    if (Array.isArray(payload)) return payload;
    if (payload && typeof payload === "object") {
      const obj = payload;
      if (Array.isArray(obj.data)) return obj.data;
      if (Array.isArray(obj.results)) return obj.results;
      if (Array.isArray(obj.plans)) return obj.plans;
      if (Array.isArray(obj.discos)) return obj.discos;
    }
    return [];
  };
  for (const row of extractList(discosJson)) {
    const rawId = String(row.id ?? row.disco_id ?? row.plan_id ?? row.disco ?? "").trim();
    const rawName = String(row.name ?? row.disco_name ?? row.title ?? row.disco ?? "").trim();
    const providerId = mapDiscoNameToProviderId(rawName || rawId);
    if (providerId && rawId) {
      meta.discos[providerId] = { id: rawId, name: rawName || providerId };
    }
  }
  for (const row of extractList(cableJson)) {
    const cableNameRaw = String(row.cable_name ?? row.cable ?? row.provider ?? row.name ?? "").trim();
    const providerId = mapCableNameToProviderId(cableNameRaw);
    const cableId = String(row.cable_id ?? row.cable ?? row.provider_id ?? "").trim();
    const planId = String(row.plan_id ?? row.id ?? row.cable_plan ?? "").trim();
    const planName = String(row.plan_name ?? row.package ?? row.name ?? "").trim();
    const amountNgn = Math.ceil(Number(row.amount ?? row.price ?? row.plan_amount ?? 0));
    if (!providerId) continue;
    if (!meta.cables[providerId]) {
      meta.cables[providerId] = {
        id: /^\d+$/.test(cableId) ? cableId : DEFAULT_BILAL_CABLE_IDS[providerId] || "1",
        name: providerId.toUpperCase(),
        plans: []
      };
    } else if (/^\d+$/.test(cableId) && meta.cables[providerId].id !== cableId) {
      meta.cables[providerId].id = cableId;
    }
    if (planId && planName && Number.isFinite(amountNgn) && amountNgn >= 100) {
      meta.cables[providerId].plans.push({ id: planId, name: planName, amountNgn });
    }
  }
  for (const row of extractList(examsJson)) {
    const rawId = String(row.id ?? row.exam_id ?? row.plan_id ?? "").trim();
    const rawName = String(row.name ?? row.exam_name ?? row.exam ?? row.title ?? "").trim();
    const amountNgn = Math.ceil(Number(row.amount ?? row.price ?? 0));
    const providerId = mapExamNameToProviderId(rawName || rawId);
    if (providerId && rawId) {
      meta.exams[providerId] = {
        id: rawId,
        name: rawName || providerId.toUpperCase(),
        amountNgn: Number.isFinite(amountNgn) && amountNgn >= 100 ? amountNgn : 0
      };
    }
  }
  return meta;
}
async function fetchVtpassServiceVariations(serviceId) {
  try {
    const res = await fetch(
      `https://vtpass.com/api/service-variations?serviceID=${encodeURIComponent(serviceId)}`,
      {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(7e3)
      }
    );
    if (!res.ok) return [];
    const payload = await res.json().catch(() => ({}));
    const rawList = Array.isArray(payload.content?.variations) ? payload.content.variations : Array.isArray(payload.content?.varations) ? payload.content.varations : [];
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const item of rawList) {
      const code = typeof item.variation_code === "string" ? item.variation_code.trim() : "";
      const name = typeof item.name === "string" ? item.name.trim() : "";
      const amountNgn = Math.round(Number(item.variation_amount ?? 0));
      if (!code || !name || !Number.isFinite(amountNgn) || amountNgn < 100) {
        continue;
      }
      if (seen.has(code)) continue;
      seen.add(code);
      out.push({ code, name, amountNgn });
    }
    return out;
  } catch {
    return [];
  }
}
async function getLiveBillsCatalog(bilalKey = "") {
  if (cachedLiveBillsCatalog && Date.now() - cachedLiveBillsCatalog.fetchedAt < 15 * 60 * 1e3) {
    return {
      providers: cachedLiveBillsCatalog.providers,
      source: cachedLiveBillsCatalog.source,
      bilalMeta: cachedLiveBillsCatalog.bilalMeta
    };
  }
  try {
    const [elecServicesRes, dstvVars, gotvVars, startimesVars, waecVars, jambVars, bilalMeta] = await Promise.all([
      fetch("https://vtpass.com/api/services?identifier=electricity-bill", {
        method: "GET",
        signal: AbortSignal.timeout(7e3)
      }).then((r) => r.ok ? r.json() : null).catch(() => null),
      fetchVtpassServiceVariations("dstv"),
      fetchVtpassServiceVariations("gotv"),
      fetchVtpassServiceVariations("startimes"),
      fetchVtpassServiceVariations("waec"),
      fetchVtpassServiceVariations("jamb"),
      fetchBilalBillsMeta(bilalKey)
    ]);
    const providers = [];
    const seenElecIds = /* @__PURE__ */ new Set();
    if (Array.isArray(elecServicesRes?.content)) {
      for (const svc of elecServicesRes.content) {
        const sid = typeof svc.serviceID === "string" ? svc.serviceID.trim() : "";
        const name = typeof svc.name === "string" ? svc.name.trim() : "";
        if (!sid || !name || seenElecIds.has(sid)) continue;
        seenElecIds.add(sid);
        providers.push({
          providerId: sid,
          providerName: sanitizeGatewayBranding(name),
          category: "electricity",
          feeNgn: 100,
          packages: [
            { code: "prepaid", name: "Prepaid Meter Token", amountNgn: 0 },
            { code: "postpaid", name: "Postpaid Bill", amountNgn: 0 }
          ]
        });
      }
    }
    for (const [discoProviderId, discoMeta] of Object.entries(bilalMeta.discos)) {
      if (seenElecIds.has(discoProviderId)) continue;
      seenElecIds.add(discoProviderId);
      providers.push({
        providerId: discoProviderId,
        providerName: sanitizeGatewayBranding(discoMeta.name),
        category: "electricity",
        feeNgn: 100,
        packages: [
          { code: "prepaid", name: "Prepaid Meter Token", amountNgn: 0 },
          { code: "postpaid", name: "Postpaid Bill", amountNgn: 0 }
        ]
      });
    }
    const cableDefs = [
      { id: "dstv", name: "DStv", liveVars: dstvVars },
      { id: "gotv", name: "GOtv", liveVars: gotvVars },
      { id: "startimes", name: "StarTimes", liveVars: startimesVars }
    ];
    for (const cable of cableDefs) {
      const bilalCable = bilalMeta.cables[cable.id];
      const packages = cable.liveVars.length > 0 ? cable.liveVars : bilalCable && bilalCable.plans.length > 0 ? bilalCable.plans.map((p) => ({
        code: `bs_${p.id}`,
        name: p.name,
        amountNgn: p.amountNgn
      })) : [];
      if (packages.length > 0) {
        providers.push({
          providerId: cable.id,
          providerName: cable.name,
          category: "tv",
          feeNgn: 100,
          packages
        });
      }
    }
    const waecPackages = waecVars.length > 0 ? waecVars : bilalMeta.exams.waec && bilalMeta.exams.waec.amountNgn >= 100 ? [
      {
        code: "waecdirect",
        name: bilalMeta.exams.waec.name,
        amountNgn: bilalMeta.exams.waec.amountNgn
      }
    ] : [];
    if (waecPackages.length > 0) {
      providers.push({
        providerId: "waec",
        providerName: "WAEC Result Checker PIN",
        category: "exam",
        feeNgn: 200,
        packages: waecPackages
      });
    }
    const jambPackages = jambVars.length > 0 ? jambVars : bilalMeta.exams.jamb && bilalMeta.exams.jamb.amountNgn >= 100 ? [
      {
        code: "jamb-pin",
        name: bilalMeta.exams.jamb.name,
        amountNgn: bilalMeta.exams.jamb.amountNgn
      }
    ] : [];
    if (jambPackages.length > 0) {
      providers.push({
        providerId: "jamb",
        providerName: "JAMB e-PIN (UTME / DE)",
        category: "exam",
        feeNgn: 200,
        packages: jambPackages
      });
    }
    if (bilalMeta.exams.neco && bilalMeta.exams.neco.amountNgn >= 100) {
      providers.push({
        providerId: "neco",
        providerName: "NECO Result Token",
        category: "exam",
        feeNgn: 200,
        packages: [
          {
            code: "neco-token",
            name: bilalMeta.exams.neco.name,
            amountNgn: bilalMeta.exams.neco.amountNgn
          }
        ]
      });
    }
    const source = providers.length > 0 ? "live" : "error";
    if (source === "live") {
      cachedLiveBillsCatalog = {
        providers,
        source,
        bilalMeta,
        fetchedAt: Date.now()
      };
    }
    return { providers, source, bilalMeta };
  } catch {
    return {
      providers: [],
      source: "error",
      bilalMeta: { discos: {}, cables: {}, exams: {} }
    };
  }
}
function resolveVtpassKeys() {
  const clean = (raw, prefix) => {
    let val = String(raw || "").trim().replace(/^['"]+|['"]+$/g, "").trim();
    if (val.startsWith(prefix)) {
      val = val.slice(prefix.length).trim().replace(/^['"]+|['"]+$/g, "").trim();
    }
    return val;
  };
  let apiKey = clean(process.env.VTPASS_API_KEY, "VTPASS_API_KEY=");
  let secretKey = clean(process.env.VTPASS_SECRET_KEY, "VTPASS_SECRET_KEY=");
  if (apiKey.toUpperCase().startsWith("SK_") && secretKey && !secretKey.toUpperCase().startsWith("SK_")) {
    const tmp = apiKey;
    apiKey = secretKey;
    secretKey = tmp;
  }
  const keyFingerprint = apiKey && secretKey ? crypto.createHash("sha256").update(`${apiKey}:${secretKey}`).digest("hex").slice(0, 16) : "";
  return {
    apiKey,
    secretKey,
    keyFingerprint,
    secretLooksLikePublicKey: secretKey.toUpperCase().startsWith("PK_")
  };
}
function buildVtpassPostHeaders(vtpass) {
  if (vtpass.apiKey.includes("@")) {
    const basic = Buffer.from(`${vtpass.apiKey}:${vtpass.secretKey}`, "utf8").toString(
      "base64"
    );
    return {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/json"
    };
  }
  return {
    "api-key": vtpass.apiKey,
    "secret-key": vtpass.secretKey,
    "Content-Type": "application/json"
  };
}
async function verifyServicePaymentInFirestore(params) {
  const { projectId, firestoreDatabaseId } = getFirebaseAppletConfig();
  if (!projectId) {
    throw Object.assign(
      new Error("Firebase project configuration missing on server."),
      { status: 500 }
    );
  }
  const collectionName = params.paymentMethod === "paystack" ? "servicePayments" : "dataTransactions";
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(
    firestoreDatabaseId
  )}/documents/${collectionName}/${encodeURIComponent(params.paymentRef)}`;
  let fsRes = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    fsRes = await fetch(docUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${params.idToken}`,
        "Content-Type": "application/json"
      },
      signal: AbortSignal.timeout(8e3)
    });
    if (fsRes.status !== 404 || attempt === 2) break;
    await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
  }
  if (!fsRes || !fsRes.ok) {
    throw Object.assign(
      new Error("Payment record could not be verified. Please pay first and retry."),
      { status: 400 }
    );
  }
  const docPayload = await fsRes.json().catch(() => ({}));
  const fields = docPayload.fields || {};
  const docUserId = fields.userId?.stringValue || "";
  const docAmount = Math.round(
    Number(fields.amountNgn?.integerValue ?? fields.amountNgn?.doubleValue ?? 0)
  );
  if (params.paymentMethod === "paystack") {
    const docService = fields.serviceType?.stringValue || "";
    const docStatus2 = fields.status?.stringValue || "";
    if (docUserId !== params.uid || docService !== params.serviceKey || docStatus2 !== "success" || docAmount < params.minAmountNgn) {
      throw Object.assign(
        new Error("Invalid Paystack payment record for this service."),
        { status: 400 }
      );
    }
    return;
  }
  const docType = fields.type?.stringValue || "";
  const docNetwork = fields.networkId?.stringValue || "";
  const docStatus = fields.status?.stringValue || "";
  if (docUserId !== params.uid || docType !== "purchase" || docNetwork !== params.serviceKey || !(docStatus === "processing" || docStatus === "success") || docAmount < params.minAmountNgn) {
    throw Object.assign(
      new Error("Invalid wallet debit record for this service."),
      { status: 400 }
    );
  }
}
async function fetchBilalValidationJson(url, bilalKey) {
  const authFormats = [`Token ${bilalKey}`, `Bearer ${bilalKey}`, bilalKey];
  let lastResult = null;
  for (const authHeader of authFormats) {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: authHeader,
        Accept: "application/json",
        "User-Agent": "USYFX/1.0"
      },
      signal: AbortSignal.timeout(12e3)
    }).catch(() => null);
    if (!res) continue;
    const rawText = await res.text().catch(() => "");
    let payload = {};
    if (rawText.trim()) {
      try {
        const parsed = JSON.parse(rawText);
        if (parsed && typeof parsed === "object") {
          payload = parsed;
        }
      } catch {
        payload = {};
      }
    }
    lastResult = { res, payload };
    if (res.status !== 401 && res.status !== 403) {
      return lastResult;
    }
    const msg = String(
      payload.message ?? payload.msg ?? payload.error ?? payload.detail ?? ""
    ).trim();
    if (!/token not found|unauthorized|invalid token/i.test(msg)) {
      return lastResult;
    }
  }
  return lastResult;
}
async function verifyBillWithBilalsadasub(params) {
  const pickErrMsg = (payload, fallback) => {
    const raw = String(
      payload.message ?? payload.msg ?? payload.error ?? payload.detail ?? ""
    ).trim();
    return raw ? sanitizeGatewayBranding(raw) : fallback;
  };
  if (params.provider.category === "tv") {
    const cableId = params.bilalMeta.cables[params.provider.providerId]?.id || DEFAULT_BILAL_CABLE_IDS[params.provider.providerId] || "1";
    const urls = [
      `https://bilalsadasub.com/api/cable/cable-validation?cable=${encodeURIComponent(
        cableId
      )}&iuc=${encodeURIComponent(params.accountRef)}&smartcard_number=${encodeURIComponent(
        params.accountRef
      )}`
    ];
    let lastMsg = "Could not verify smartcard / IUC number.";
    for (const url of urls) {
      const result = await fetchBilalValidationJson(url, params.bilalKey);
      if (!result) continue;
      const { res, payload } = result;
      if (res.status === 404 || res.status === 405) continue;
      const dataObj = payload.data && typeof payload.data === "object" ? payload.data : {};
      const rawName = String(
        payload.name ?? payload.customer_name ?? payload.Customer_Name ?? dataObj.name ?? dataObj.customer_name ?? dataObj.Customer_Name ?? ""
      ).trim();
      if (res.ok && payload.status !== "fail" && rawName && !/invalid|not found|failed/i.test(rawName)) {
        return {
          ok: true,
          customerName: rawName,
          address: "",
          currentBouquet: String(
            payload.current_bouquet ?? dataObj.current_bouquet ?? ""
          ).trim(),
          accountStatus: String(
            payload.account_status ?? dataObj.status ?? ""
          ).trim(),
          meterType: ""
        };
      }
      const upstreamMsg = pickErrMsg(payload, "");
      if (upstreamMsg) lastMsg = upstreamMsg;
      if (res.status === 401 || res.status === 403) {
        console.error("[BillsVerify][BilalCable]", {
          status: res.status,
          providerId: params.provider.providerId,
          message: upstreamMsg
        });
        return {
          ok: false,
          status: 400,
          isAuthError: /token|unauthorized|forbidden/i.test(upstreamMsg),
          error: upstreamMsg || "Could not verify this smartcard / IUC number right now."
        };
      }
      if (res.ok && payload.status === "fail") {
        return { ok: false, status: 400, error: lastMsg };
      }
    }
    return { ok: false, status: 400, error: lastMsg };
  }
  if (params.provider.category === "electricity") {
    const discoId = params.bilalMeta.discos[params.provider.providerId]?.id || DEFAULT_BILAL_DISCO_IDS[params.provider.providerId] || "1";
    const meterType = params.packageCode === "postpaid" ? "postpaid" : "prepaid";
    const urls = [
      `https://bilalsadasub.com/api/bill/bill-validation?disco=${encodeURIComponent(
        discoId
      )}&meter_type=${encodeURIComponent(meterType)}&meter=${encodeURIComponent(
        params.accountRef
      )}&meter_number=${encodeURIComponent(params.accountRef)}`,
      `https://bilalsadasub.com/api/verify-meter?disco=${encodeURIComponent(
        discoId
      )}&meter_type=${encodeURIComponent(meterType)}&meter=${encodeURIComponent(
        params.accountRef
      )}&meter_number=${encodeURIComponent(params.accountRef)}`
    ];
    let lastMsg = "Could not verify this meter number. Check the digits and selected DisCo.";
    for (const url of urls) {
      const result = await fetchBilalValidationJson(url, params.bilalKey);
      if (!result) continue;
      const { res, payload } = result;
      if (res.status === 404 || res.status === 405) continue;
      const dataObj = payload.data && typeof payload.data === "object" ? payload.data : {};
      const rawName = String(
        payload.name ?? payload.customer_name ?? payload.Customer_Name ?? dataObj.name ?? dataObj.customer_name ?? dataObj.Customer_Name ?? ""
      ).trim();
      if (res.ok && payload.status !== "fail" && rawName && !/invalid|not found|failed/i.test(rawName)) {
        const minAmount = Math.round(
          Number(payload.min_amount ?? dataObj.min_amount ?? 0)
        );
        return {
          ok: true,
          customerName: rawName,
          address: String(
            payload.address ?? payload.Address ?? dataObj.address ?? dataObj.Address ?? ""
          ).trim(),
          currentBouquet: "",
          accountStatus: "",
          meterType: String(
            payload.meter_type ?? dataObj.meter_type ?? meterType.toUpperCase()
          ).trim(),
          minAmount: Number.isFinite(minAmount) && minAmount > 0 ? minAmount : void 0
        };
      }
      const upstreamMsg = pickErrMsg(payload, "");
      if (upstreamMsg) lastMsg = upstreamMsg;
      if (res.status === 401 || res.status === 403) {
        console.error("[BillsVerify][BilalMeter]", {
          status: res.status,
          providerId: params.provider.providerId,
          message: upstreamMsg
        });
        return {
          ok: false,
          status: 400,
          isAuthError: /token|unauthorized|forbidden/i.test(upstreamMsg),
          error: upstreamMsg || "Could not verify this meter number. Check the digits and selected DisCo."
        };
      }
      if (res.ok && payload.status === "fail") {
        return { ok: false, status: 400, error: lastMsg };
      }
    }
    return { ok: false, status: 400, error: lastMsg };
  }
  return {
    ok: false,
    status: 400,
    error: "Automatic verification is not supported for this exam provider."
  };
}
function resolveBilalCablePlanId(params) {
  if (params.pkg.code.startsWith("bs_")) {
    return params.pkg.code.slice(3);
  }
  const plans = params.bilalMeta.cables[params.providerId]?.plans || [];
  if (!plans.length) return "";
  const pkgLower = params.pkg.name.toLowerCase();
  const byName = plans.find((p) => {
    const pLower = p.name.toLowerCase();
    return pLower === pkgLower || pkgLower.includes(pLower) || pLower.includes(pkgLower.replace(/\s*-\s*n[\d,]+/gi, "").trim());
  });
  if (byName) return byName.id;
  const byExactAmount = plans.find((p) => p.amountNgn === params.pkg.amountNgn);
  if (byExactAmount) return byExactAmount.id;
  return "";
}
async function payBillWithBilalsadasub(params) {
  const headers = {
    Authorization: `Token ${params.bilalKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
    "User-Agent": "USYFX/1.0"
  };
  const requestId = `BILL_${params.paymentRef.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24)}_${Date.now().toString(36)}`;
  let endpoint = "";
  let body = {};
  if (params.provider.category === "electricity") {
    const discoId = params.bilalMeta.discos[params.provider.providerId]?.id || DEFAULT_BILAL_DISCO_IDS[params.provider.providerId] || "1";
    const numericDisco = /^\d+$/.test(discoId) ? Number(discoId) : discoId;
    endpoint = "https://bilalsadasub.com/api/bill";
    body = {
      disco: numericDisco,
      meter_type: params.pkg.code === "postpaid" ? "postpaid" : "prepaid",
      meter: params.accountRef,
      meter_number: params.accountRef,
      amount: params.amountNgn,
      phone: NIGERIAN_PHONE_RE.test(params.phone) ? params.phone : "08000000000",
      bypass: true,
      "request-id": requestId
    };
  } else if (params.provider.category === "tv") {
    const cableIdRaw = params.bilalMeta.cables[params.provider.providerId]?.id || DEFAULT_BILAL_CABLE_IDS[params.provider.providerId] || "";
    const cablePlanId = resolveBilalCablePlanId({
      providerId: params.provider.providerId,
      pkg: params.pkg,
      bilalMeta: params.bilalMeta
    });
    if (!cableIdRaw || !cablePlanId) {
      return {
        ok: false,
        status: 400,
        error: "This TV package could not be matched to the live cable gateway."
      };
    }
    endpoint = "https://bilalsadasub.com/api/cable";
    body = {
      cable: /^\d+$/.test(cableIdRaw) ? Number(cableIdRaw) : cableIdRaw,
      cable_plan: /^\d+$/.test(cablePlanId) ? Number(cablePlanId) : cablePlanId,
      iuc: params.accountRef,
      smartcard_number: params.accountRef,
      bypass: 1,
      "request-id": requestId
    };
  } else {
    const examIdRaw = params.bilalMeta.exams[params.provider.providerId]?.id || DEFAULT_BILAL_EXAM_IDS[params.provider.providerId] || "";
    if (!examIdRaw) {
      return {
        ok: false,
        status: 400,
        error: "This exam PIN type requires live VTpass API credentials or Admin fulfillment."
      };
    }
    endpoint = "https://bilalsadasub.com/api/exam";
    body = {
      exam: /^\d+$/.test(examIdRaw) ? Number(examIdRaw) : examIdRaw,
      quantity: 1,
      "request-id": requestId
    };
  }
  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25e3)
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload.status === "fail") {
    return {
      ok: false,
      status: res.status === 401 ? 401 : 400,
      error: sanitizeGatewayBranding(
        payload.message || "USY FX could not complete this bill order."
      )
    };
  }
  const firstPinEntry = Array.isArray(payload.pins) && payload.pins.length > 0 ? payload.pins[0] : void 0;
  const pinFromArray = typeof firstPinEntry === "string" ? firstPinEntry : firstPinEntry && typeof firstPinEntry === "object" && firstPinEntry.pin ? `PIN: ${firstPinEntry.pin}${firstPinEntry.serial ? ` (S/N: ${firstPinEntry.serial})` : ""}` : "";
  const deliveredCode = typeof payload.token === "string" && payload.token.trim() || typeof payload.Token === "string" && payload.Token.trim() || typeof payload.purchased_code === "string" && payload.purchased_code.trim() || typeof payload.pin === "string" && payload.pin.trim() || pinFromArray || "";
  const tokenWithUnits = deliveredCode && payload.units ? `${deliveredCode} (${String(payload.units).trim()})` : deliveredCode;
  return {
    ok: true,
    status: tokenWithUnits ? "delivered" : "pending",
    tokenOrPin: tokenWithUnits || "",
    message: sanitizeGatewayBranding(payload.message || "Bill payment delivered!")
  };
}
async function handleBills(req, res) {
  const method = (req.method || "GET").toUpperCase();
  if (method === "OPTIONS") {
    const anyRes = res;
    anyRes.statusCode = 204;
    if (typeof anyRes.status === "function") anyRes.status(204);
    if (typeof anyRes.end === "function") anyRes.end();
    return;
  }
  const vtpass = resolveVtpassKeys();
  const bilalKey = resolveBilalsadasubApiKey();
  const vtpassReadyForPost = Boolean(
    vtpass.apiKey && vtpass.secretKey && !vtpass.secretLooksLikePublicKey
  );
  const vtpassRecentlyRejected = Boolean(
    vtpassRejectedCredentialsCache && vtpass.keyFingerprint && vtpassRejectedCredentialsCache.keyFingerprint === vtpass.keyFingerprint && Date.now() - vtpassRejectedCredentialsCache.rejectedAt < 5 * 60 * 1e3
  );
  const vtpassActive = vtpassReadyForPost && !vtpassRecentlyRejected;
  const bilalsadasubConfigured = Boolean(bilalKey);
  const liveBillingConfigured = Boolean(bilalsadasubConfigured || vtpassActive);
  const catalogResult = await getLiveBillsCatalog(bilalKey);
  if (method === "GET") {
    sendJson(res, 200, {
      vtpassConfigured: Boolean(vtpass.apiKey && vtpass.secretKey),
      bilalsadasubConfigured,
      liveBillingConfigured,
      catalogSource: catalogResult.source,
      bilalCounts: {
        discos: Object.keys(catalogResult.bilalMeta.discos).length,
        cables: Object.keys(catalogResult.bilalMeta.cables).length,
        exams: Object.keys(catalogResult.bilalMeta.exams).length
      },
      providers: catalogResult.providers,
      fees: {
        electricity: 100,
        tv: 100,
        exam: 200
      }
    });
    return;
  }
  if (method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed. Use GET or POST." });
    return;
  }
  let authUser;
  try {
    authUser = await verifyFirebaseBearerUser(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const action = typeof body.action === "string" ? body.action.trim() : "";
  const providerId = typeof body.providerId === "string" ? body.providerId.trim() : "";
  const packageCode = typeof body.packageCode === "string" ? body.packageCode.trim() : "";
  const accountRef = typeof body.accountRef === "string" ? body.accountRef.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.replace(/\D/g, "").trim() : "";
  const provider = catalogResult.providers.find((p) => p.providerId === providerId);
  if (!provider) {
    sendJson(res, 400, { error: "Please select a valid bill provider." });
    return;
  }
  if (action === "verify") {
    if (!accountRef || accountRef.length < 6 || accountRef.length > 40) {
      sendJson(res, 400, { error: "Enter a valid meter, smartcard, or profile number." });
      return;
    }
    if (provider.providerId === "waec" || provider.providerId === "neco") {
      const digitsOnly = accountRef.replace(/\D/g, "");
      if (digitsOnly.length < 10) {
        sendJson(res, 400, {
          error: "Enter a valid 11-digit recipient phone number for Exam PIN delivery."
        });
        return;
      }
      sendJson(res, 200, {
        verified: true,
        vtpassConfigured: liveBillingConfigured,
        liveBillingConfigured,
        noLookupNeeded: true,
        customerName: digitsOnly,
        message: "Recipient phone number is valid for instant Exam PIN delivery."
      });
      return;
    }
    if (!liveBillingConfigured) {
      sendJson(res, 200, {
        verified: false,
        vtpassConfigured: false,
        liveBillingConfigured: false,
        accountRef,
        message: "Automatic verification requires live billing API credentials; paid orders route to Admin."
      });
      return;
    }
    let vtpassRejectedThisCall = vtpassRecentlyRejected || vtpass.secretLooksLikePublicKey;
    if (vtpassActive) {
      try {
        const verifyBody = {
          serviceID: provider.providerId,
          billersCode: accountRef
        };
        if (provider.category === "electricity") {
          verifyBody.type = packageCode === "postpaid" ? "postpaid" : "prepaid";
        } else if (provider.providerId === "jamb" && packageCode) {
          verifyBody.type = packageCode;
        }
        const verifyRes = await fetch("https://vtpass.com/api/merchant-verify", {
          method: "POST",
          headers: buildVtpassPostHeaders(vtpass),
          body: JSON.stringify(verifyBody),
          signal: AbortSignal.timeout(1e4)
        });
        const rawText = await verifyRes.text().catch(() => "");
        let vData = {};
        if (rawText) {
          try {
            vData = JSON.parse(rawText);
          } catch {
            vData = {};
          }
        }
        if (verifyRes.status === 401 || /invalid credentials/i.test(rawText)) {
          vtpassRejectedThisCall = true;
          if (vtpass.keyFingerprint) {
            vtpassRejectedCredentialsCache = {
              keyFingerprint: vtpass.keyFingerprint,
              rejectedAt: Date.now()
            };
          }
        } else if (!verifyRes.ok || vData.content?.WrongBillersCode === true || vData.content?.error || !vData.content?.Customer_Name) {
          const providerErr = sanitizeGatewayBranding(
            vData.content?.error || vData.response_description || "Could not verify this meter, smartcard IUC, or JAMB Profile ID. Check the digits and selected provider."
          );
          if (!bilalsadasubConfigured || provider.providerId === "jamb") {
            sendJson(res, 400, { error: providerErr });
            return;
          }
        } else {
          const customerName = String(vData.content.Customer_Name).trim();
          const address = typeof vData.content.Address === "string" ? vData.content.Address.trim() : "";
          const currentBouquet = typeof vData.content.Current_Bouquet === "string" ? vData.content.Current_Bouquet.trim() : "";
          const accountStatus = typeof vData.content.Status === "string" ? vData.content.Status.trim() : "";
          const meterType = typeof vData.content.Meter_Type === "string" ? vData.content.Meter_Type.trim() : "";
          const minAmount = Math.round(Number(vData.content.Min_Purchase_Amount ?? 0));
          sendJson(res, 200, {
            verified: true,
            vtpassConfigured: true,
            liveBillingConfigured: true,
            customerName,
            address,
            currentBouquet,
            accountStatus,
            meterType,
            minAmount: Number.isFinite(minAmount) && minAmount > 0 ? minAmount : void 0
          });
          return;
        }
      } catch {
      }
    }
    if (bilalsadasubConfigured && provider.providerId !== "jamb") {
      try {
        const bsVerify = await verifyBillWithBilalsadasub({
          bilalKey,
          provider,
          packageCode,
          accountRef,
          bilalMeta: catalogResult.bilalMeta
        });
        if (bsVerify.ok) {
          sendJson(res, 200, {
            verified: true,
            vtpassConfigured: liveBillingConfigured,
            liveBillingConfigured: true,
            customerName: bsVerify.customerName,
            address: bsVerify.address,
            currentBouquet: bsVerify.currentBouquet,
            accountStatus: bsVerify.accountStatus,
            meterType: bsVerify.meterType,
            minAmount: bsVerify.minAmount
          });
          return;
        }
        sendJson(res, bsVerify.status, { error: bsVerify.error });
        return;
      } catch {
        sendJson(res, 500, {
          error: "Unable to reach live bill verification servers right now."
        });
        return;
      }
    }
    if (vtpassRejectedThisCall) {
      sendJson(res, 401, {
        error: provider.providerId === "jamb" ? "JAMB Profile ID verification requires valid live VTpass API Keys (with API Key Auth enabled in VTpass Profile -> API Settings)." : "Live billing credentials were rejected. Ensure your live VTPASS_SECRET_KEY (starting with SK_) and VTPASS_API_KEY are set in Secrets."
      });
      return;
    }
    sendJson(res, 500, {
      error: "Unable to reach live bill verification servers right now."
    });
    return;
  }
  if (action !== "pay") {
    sendJson(res, 400, { error: "Unsupported bills action. Use verify or pay." });
    return;
  }
  const paymentMethod = body.paymentMethod === "paystack" ? "paystack" : "wallet";
  const paymentRef = typeof body.paymentRef === "string" ? body.paymentRef.trim() : "";
  const pkg = provider.packages.find((p) => p.code === packageCode);
  const amountNgn = provider.category === "electricity" ? Math.round(Number(body.amountNgn ?? 0)) : pkg?.amountNgn ?? 0;
  if (!pkg || !Number.isFinite(amountNgn) || amountNgn < 100 || amountNgn > 5e5) {
    sendJson(res, 400, { error: "Select a valid package or amount (\u20A6100 minimum)." });
    return;
  }
  if (!accountRef || accountRef.length < 6 || accountRef.length > 40) {
    sendJson(res, 400, { error: "Enter a valid meter, smartcard, or phone/registration ID." });
    return;
  }
  if (!PAYSTACK_REF_RE.test(paymentRef)) {
    sendJson(res, 400, { error: "Valid payment reference is required." });
    return;
  }
  const totalNgn = amountNgn + provider.feeNgn;
  if (consumedWalletTxRefs.has(`BILL_${paymentRef}`)) {
    sendJson(res, 400, { error: "This bill payment reference has already been processed." });
    return;
  }
  try {
    await verifyServicePaymentInFirestore({
      idToken: authUser.idToken,
      uid: authUser.uid,
      paymentMethod,
      paymentRef,
      serviceKey: "bills",
      minAmountNgn: totalNgn
    });
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const billLedgerCategory = provider.category === "electricity" ? "Electricity" : provider.category === "exam" ? "Exam Pin" : "Services";
  const billTxId = paymentMethod === "paystack" ? `TX_PS_${paymentRef}` : `TX_BILL_${paymentRef}`;
  const billCustomerName = authUser.displayName || (authUser.email ? authUser.email.split("@")[0] : "") || phone || accountRef;
  const billDetails = `${provider.providerName} ${pkg.name} (${accountRef})`;
  if (!liveBillingConfigured) {
    if (consumedWalletTxRefs.size > 5e3) consumedWalletTxRefs.clear();
    consumedWalletTxRefs.add(`BILL_${paymentRef}`);
    await writeLedgerTransactionToFirestore({
      idToken: authUser.idToken,
      userId: authUser.uid,
      transactionId: billTxId,
      category: billLedgerCategory,
      customerName: billCustomerName,
      customerEmail: authUser.email || "",
      details: billDetails,
      amountNgn: totalNgn,
      profitNgn: provider.feeNgn,
      status: "pending",
      reference: paymentRef,
      paymentMethod
    });
    sendJson(res, 200, {
      ok: true,
      mode: "admin_queue",
      status: "pending",
      vtpassConfigured: false,
      liveBillingConfigured: false,
      totalNgn,
      message: "Payment confirmed. Queued for immediate Admin token/PIN fulfillment."
    });
    return;
  }
  if (vtpassActive) {
    try {
      const vtRes = await fetch("https://vtpass.com/api/pay", {
        method: "POST",
        headers: buildVtpassPostHeaders(vtpass),
        body: JSON.stringify({
          request_id: generateVtpassRequestId(paymentRef),
          serviceID: provider.providerId,
          billersCode: accountRef,
          variation_code: pkg.code,
          amount: amountNgn,
          phone: NIGERIAN_PHONE_RE.test(phone) ? phone : "08000000000"
        }),
        signal: AbortSignal.timeout(25e3)
      });
      const vtRawText = await vtRes.text().catch(() => "");
      let vtPayload = {};
      if (vtRawText) {
        try {
          vtPayload = JSON.parse(vtRawText);
        } catch {
          vtPayload = {};
        }
      }
      if (vtRes.status === 401 || /invalid credentials/i.test(vtRawText)) {
        if (vtpass.keyFingerprint) {
          vtpassRejectedCredentialsCache = {
            keyFingerprint: vtpass.keyFingerprint,
            rejectedAt: Date.now()
          };
        }
      } else {
        const deliveredCode = typeof vtPayload.purchased_code === "string" && vtPayload.purchased_code.trim() || typeof vtPayload.mainToken === "string" && vtPayload.mainToken.trim() || typeof vtPayload.token === "string" && vtPayload.token.trim() || typeof vtPayload.pin === "string" && vtPayload.pin.trim() || (Array.isArray(vtPayload.cards) && vtPayload.cards[0]?.pin ? `PIN: ${vtPayload.cards[0].pin}${vtPayload.cards[0].serial ? ` (S/N: ${vtPayload.cards[0].serial})` : ""}` : "");
        if (!vtRes.ok || vtPayload.code && vtPayload.code !== "000") {
          sendJson(res, 400, {
            error: sanitizeGatewayBranding(
              vtPayload.response_description || "USY FX could not complete this bill order."
            )
          });
          return;
        }
        if (consumedWalletTxRefs.size > 5e3) consumedWalletTxRefs.clear();
        consumedWalletTxRefs.add(`BILL_${paymentRef}`);
        await writeLedgerTransactionToFirestore({
          idToken: authUser.idToken,
          userId: authUser.uid,
          transactionId: billTxId,
          category: billLedgerCategory,
          customerName: billCustomerName,
          customerEmail: authUser.email || "",
          details: billDetails,
          amountNgn: totalNgn,
          profitNgn: provider.feeNgn,
          status: deliveredCode ? "success" : "pending",
          reference: paymentRef,
          paymentMethod
        });
        sendJson(res, 200, {
          ok: true,
          mode: "vtpass",
          status: deliveredCode ? "delivered" : "pending",
          vtpassConfigured: true,
          liveBillingConfigured: true,
          tokenOrPin: deliveredCode || "",
          totalNgn,
          message: sanitizeGatewayBranding(
            vtPayload.response_description || "Bill payment delivered!"
          )
        });
        return;
      }
    } catch {
      if (!bilalsadasubConfigured) {
        sendJson(res, 500, {
          error: "Unable to reach USY FX payment endpoint right now."
        });
        return;
      }
    }
  }
  if (bilalsadasubConfigured) {
    try {
      const bsPay = await payBillWithBilalsadasub({
        bilalKey,
        provider,
        pkg,
        accountRef,
        amountNgn,
        phone,
        paymentRef,
        bilalMeta: catalogResult.bilalMeta
      });
      if (!bsPay.ok) {
        sendJson(res, bsPay.status, { error: bsPay.error });
        return;
      }
      if (consumedWalletTxRefs.size > 5e3) consumedWalletTxRefs.clear();
      consumedWalletTxRefs.add(`BILL_${paymentRef}`);
      await writeLedgerTransactionToFirestore({
        idToken: authUser.idToken,
        userId: authUser.uid,
        transactionId: billTxId,
        category: billLedgerCategory,
        customerName: billCustomerName,
        customerEmail: authUser.email || "",
        details: billDetails,
        amountNgn: totalNgn,
        profitNgn: provider.feeNgn,
        status: bsPay.status === "delivered" ? "success" : "pending",
        reference: paymentRef,
        paymentMethod
      });
      sendJson(res, 200, {
        ok: true,
        mode: "bilalsadasub",
        status: bsPay.status,
        vtpassConfigured: liveBillingConfigured,
        liveBillingConfigured: true,
        tokenOrPin: bsPay.tokenOrPin,
        totalNgn,
        message: bsPay.message
      });
      return;
    } catch {
      sendJson(res, 500, {
        error: "Unable to reach USY FX payment endpoint right now."
      });
      return;
    }
  }
  sendJson(res, 401, {
    error: "Live billing credentials were rejected. Check your live billing API keys in Secrets."
  });
}
var PRO_AI_TASK_PRICES = {
  cv: 200,
  ad_copy: 150,
  translate_pro: 100,
  exam_tutor: 150
};
async function hasActiveProAiPassInFirestore(params) {
  const { projectId, firestoreDatabaseId } = getFirebaseAppletConfig();
  if (!projectId) return false;
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(
    firestoreDatabaseId
  )}/documents/proAiPasses/${encodeURIComponent(params.uid)}`;
  try {
    const res = await fetch(docUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${params.idToken}`,
        "Content-Type": "application/json"
      },
      signal: AbortSignal.timeout(8e3)
    });
    if (!res.ok) return false;
    const payload = await res.json().catch(() => ({}));
    const expiresIso = payload.fields?.expiresAt?.timestampValue || "";
    if (!expiresIso) return false;
    const expMs = Date.parse(expiresIso);
    return Number.isFinite(expMs) && expMs > Date.now();
  } catch {
    return false;
  }
}
async function handleProAi(req, res) {
  try {
    const parsedUrl = new URL(req.url || "/api/pro-ai", "http://localhost");
    const op = parsedUrl.searchParams.get("op") || "";
    if (op === "v1") {
      return handleDeveloperApi(req, res);
    }
    if (op === "issue-dev-key") {
      return handleIssueDeveloperKey(req, res);
    }
  } catch {
  }
  if (!ensurePostMethod(req, res)) return;
  let authUser;
  try {
    authUser = await verifyFirebaseBearerUser(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const task = typeof body.task === "string" ? body.task.trim() : "";
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 4e3) : "";
  const language = body.language === "en" ? "en" : "ha";
  const paymentMethod = body.paymentMethod === "paystack" ? "paystack" : "wallet";
  const paymentRef = typeof body.paymentRef === "string" ? body.paymentRef.trim() : "";
  const requiredPrice = PRO_AI_TASK_PRICES[task];
  if (!requiredPrice) {
    sendJson(res, 400, { error: "Select a valid Pro AI service tool." });
    return;
  }
  if (!prompt || prompt.length < 2) {
    sendJson(res, 400, { error: "Please enter at least 2 characters for Pro AI to process." });
    return;
  }
  const isVerifiedAdmin = authUser.email.trim().toLowerCase() === "usmanwadaalamin@gmail.com" && authUser.emailVerified;
  let authorizedBy = isVerifiedAdmin ? "admin" : null;
  if (!authorizedBy) {
    const hasPass = await hasActiveProAiPassInFirestore({
      idToken: authUser.idToken,
      uid: authUser.uid
    });
    if (hasPass) {
      authorizedBy = "pass";
    }
  }
  if (!authorizedBy) {
    if (!PAYSTACK_REF_RE.test(paymentRef)) {
      sendJson(res, 400, {
        error: `Please pay \u20A6${requiredPrice} from your wallet or Paystack, or activate a 30-day Pro AI Pass first.`
      });
      return;
    }
    if (consumedWalletTxRefs.has(`PROAI_${paymentRef}`)) {
      sendJson(res, 400, {
        error: "This Pro AI payment reference has already been used."
      });
      return;
    }
    try {
      await verifyServicePaymentInFirestore({
        idToken: authUser.idToken,
        uid: authUser.uid,
        paymentMethod,
        paymentRef,
        serviceKey: "pro_ai",
        minAmountNgn: requiredPrice
      });
      authorizedBy = "payment";
    } catch (err) {
      const info = getUpstreamErrorInfo(err);
      sendJson(res, info.status, { error: info.rawMessage });
      return;
    }
  }
  const ai = createAiClient();
  if (!ai) {
    sendJson(res, 500, {
      error: "GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets or Vercel Environment Variables and redeploy."
    });
    return;
  }
  const systemPrompts = {
    cv: "You are an expert Nigerian & international career coach and CV writer. Craft a crisp, ATS-friendly, high-impact CV + Cover Letter from the user details. Format cleanly with headings and bullet points. Match the requested language or default to polished English with Hausa summary tips if helpful.",
    ad_copy: "You are a top Nigerian digital marketing copywriter. Write 3 persuasive sales ad variations (WhatsApp status broadcast, short community post, and direct buyer pitch) with clear pricing hooks and strong calls to action. Write in natural Hausa and/or English as appropriate.",
    translate_pro: "You are a certified bilingual Hausa \u2194 English translator for business, legal, and academic documents. Provide an accurate, natural, culturally respectful translation preserving tone and formatting.",
    exam_tutor: "You are an expert WAEC, NECO, and JAMB tutor. Break down the student question step-by-step with clear formulas, examples, common exam pitfalls, and a quick 2-question practice check at the end."
  };
  const systemInstruction = `${systemPrompts[task]} Preferred UI language: ${language === "ha" ? "Hausa (include clear English terms where standard)" : "English"}. Never mention Gemini or underlying model names.`;
  const candidateModels = [
    "gemini-2.5-flash",
    "gemini-4-hydrogen",
    "gemini-3.1-flash-lite"
  ];
  try {
    let response;
    let lastErr;
    for (let attempt = 0; attempt < candidateModels.length; attempt += 1) {
      const currentModel = candidateModels[attempt];
      const attemptTimeoutMs = currentModel === "gemini-4-hydrogen" ? 1e4 : 15e3;
      try {
        response = await ai.models.generateContent({
          model: currentModel,
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }]
            }
          ],
          config: currentModel === "gemini-4-hydrogen" ? {
            systemInstruction,
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
          } : {
            systemInstruction,
            abortSignal: AbortSignal.timeout(attemptTimeoutMs)
          }
        });
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < candidateModels.length - 1 && shouldRetryCandidate(err)) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        throw err;
      }
    }
    if (!response) {
      throw lastErr ?? new Error("Unable to reach AI service.");
    }
    const resultText = (response.text || "").trim();
    if (!resultText) {
      sendJson(res, 500, { error: "AI returned an empty response. Please try again." });
      return;
    }
    if (authorizedBy === "payment" && paymentRef) {
      if (consumedWalletTxRefs.size > 5e3) consumedWalletTxRefs.clear();
      consumedWalletTxRefs.add(`PROAI_${paymentRef}`);
    }
    sendJson(res, 200, {
      ok: true,
      task,
      authorizedBy,
      result: resultText
    });
  } catch (err) {
    const { status, error } = formatFriendlyAiError(
      err,
      "Ba a iya samun amsa daga Pro AI a halin yanzu ba. Sake gwadawa."
    );
    sendJson(res, status, { error });
  }
}
async function handleAnalyzeChart(req, res) {
  if (!ensurePostMethod(req, res)) return;
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const imageData = typeof body.imageData === "string" ? body.imageData.trim() : "";
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 1500) : "";
  const language = body.language === "ha" ? "ha" : "en";
  const pairHint = typeof body.pairHint === "string" ? body.pairHint.trim().slice(0, 60) : "";
  if (!imageData) {
    sendJson(res, 400, {
      error: language === "ha" ? "Da fatan za a loda hoton Forex chart (MT4/MT5/TradingView) kafin a bincika." : "Please upload a Forex chart screenshot (MT4/MT5/TradingView) first."
    });
    return;
  }
  if (imageData.length > 35e5) {
    sendJson(res, 413, {
      error: language === "ha" ? "Hoton chart ya yi girma sosai. Da fatan a yi amfani da karamin hoto (kasa da 2.5 MB)." : "Chart screenshot is too large. Please upload a smaller image (under 2.5 MB)."
    });
    return;
  }
  const match = imageData.match(
    /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i
  );
  if (!match) {
    sendJson(res, 400, {
      error: language === "ha" ? "Nau\u2019in hoton bai dace ba. Yi amfani da PNG, JPEG, ko WebP." : "Unsupported chart image format. Please use PNG, JPEG, or WebP."
    });
    return;
  }
  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const base64Data = match[2].replace(/\s+/g, "");
  const ai = createAiClient();
  if (!ai) {
    sendJson(res, 500, { error: MISSING_KEY_MESSAGE });
    return;
  }
  const defaultQuestion = language === "ha" ? "Yi min bayanin yanayin kasuwa (trend), wuraren support da resistance, da sifofin kyandir (candlestick patterns) a kan wannan chart don koyo." : "Explain the market trend, key support/resistance zones, and notable candlestick patterns on this chart for educational study.";
  const userQuestion = question || defaultQuestion;
  const systemInstruction = [
    "You are the USY FX Academy Chart Educator helping Forex students learn technical analysis from MT4, MT5, and TradingView screenshots.",
    "Language rule: Answer clearly and naturally in the same language as the user question (Hausa or English). If the question is in Hausa, reply in clear, modern Hausa (keeping standard Forex terms like Support, Resistance, Trend, Pin Bar, Engulfing where helpful). If the question is unclear or empty, use the requested preferred language: " + (language === "ha" ? "Hausa" : "English") + ".",
    "Never claim certainty about future price direction, never issue buy/sell trade signals or financial advice, and never mention Gemini or underlying AI model names.",
    "Always organize your educational breakdown clearly with short headings or bullet points covering:",
    "1. Market Trend & Structure (uptrend, downtrend, or consolidation/range, plus swing highs/lows or break of structure visible on the screenshot).",
    "2. Key Support & Resistance Zones (major price levels, supply/demand or liquidity areas visible on the chart).",
    "3. Candlestick Patterns & Price Action Clues (rejection wicks, pin bars, engulfing candles, momentum shifts, or indicator context if present).",
    "4. Educational Risk & Study Note (what price behavior students should observe next to confirm or invalidate a structure idea).",
    "If the image is NOT a trading/financial chart or is too blurry to read, politely explain what is missing and ask the student for a clearer MT4/MT5/TradingView screenshot.",
    'Mandatory ending: Always end your response with this exact sentence on its own line: "Educational purposes only, not financial advice."'
  ].join("\n");
  const promptText = [
    pairHint ? `Pair / Timeframe note from student: ${pairHint}` : "",
    `Student question: ${userQuestion}`
  ].filter(Boolean).join("\n");
  const contents = [
    {
      role: "user",
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Data
          }
        },
        { text: promptText }
      ]
    }
  ];
  try {
    let response;
    let usedModel = "gemini-4-hydrogen";
    let lastErr;
    const candidateModels = [
      "gemini-4-hydrogen",
      "gemini-2.5-flash"
    ];
    for (let attempt = 0; attempt < candidateModels.length; attempt += 1) {
      const currentModel = candidateModels[attempt];
      const attemptTimeoutMs = currentModel === "gemini-4-hydrogen" ? 2e4 : 18e3;
      try {
        response = await ai.models.generateContent({
          model: currentModel,
          contents,
          config: currentModel === "gemini-4-hydrogen" ? {
            systemInstruction,
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW
            }
          } : {
            systemInstruction,
            abortSignal: AbortSignal.timeout(attemptTimeoutMs)
          }
        });
        usedModel = currentModel;
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < candidateModels.length - 1 && shouldRetryCandidate(err)) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        throw err;
      }
    }
    if (!response) {
      throw lastErr ?? new Error("Unable to reach AI chart analysis service.");
    }
    let analysis = response.text?.trim() || "";
    if (!analysis) {
      sendJson(res, 500, {
        error: language === "ha" ? "USY FX Chart Educator bai dawo da bayani ba. Da fatan a sake gwadawa." : "Chart analysis returned empty output. Please try again."
      });
      return;
    }
    const requiredDisclaimer = "Educational purposes only, not financial advice.";
    if (!analysis.toLowerCase().includes("educational purposes only, not financial advice")) {
      analysis = `${analysis}

${requiredDisclaimer}`;
    }
    sendJson(res, 200, {
      analysis,
      model: usedModel,
      disclaimer: requiredDisclaimer
    });
  } catch (err) {
    const { status, error } = formatFriendlyAiError(
      err,
      language === "ha" ? "Ba a iya nazarin wannan chart a yanzu ba. Da fatan a sake gwadawa." : "Unable to analyze this chart right now. Please try again."
    );
    sendJson(res, status, { error });
  }
}
var DEV_KEY_RE = /^usyfx_live_[a-f0-9]{48}$/;
var DEV_ALLOWED_SCOPES = /* @__PURE__ */ new Set(["data:read", "fx:tools", "ai:read"]);
var DEV_EDUCATIONAL_DISCLAIMER = "Usy FX Academy provides Forex education and learning tools only, not financial advice or guaranteed returns. / Usy FX Academy yana koyar da ilimi ne kawai, ba shawarar zuba jari ko garantin riba ba.";
var developerKeyCache = /* @__PURE__ */ new Map();
var developerKeyRateBuckets = /* @__PURE__ */ new Map();
function setDeveloperApiCorsHeaders(res) {
  const anyRes = res;
  if (typeof anyRes.setHeader !== "function") return;
  anyRes.setHeader("Access-Control-Allow-Origin", "*");
  anyRes.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  anyRes.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Api-Key"
  );
}
function extractDeveloperApiKey(req) {
  const headers = req.headers || {};
  const rawXApiKey = headers["x-api-key"] ?? headers["X-Api-Key"];
  const headerKey = Array.isArray(rawXApiKey) ? rawXApiKey[0] : rawXApiKey;
  if (typeof headerKey === "string" && headerKey.trim()) {
    return headerKey.trim();
  }
  const rawAuth = headers.authorization ?? headers.Authorization;
  const authStr = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  if (typeof authStr === "string" && /^Bearer\s+/i.test(authStr)) {
    const token = authStr.replace(/^Bearer\s+/i, "").trim();
    if (token.startsWith("usyfx_live_")) return token;
  }
  return "";
}
function checkDeveloperKeyRateLimit(keyHash, limitPerMin) {
  const now = Date.now();
  const windowStart = now - 6e4;
  if (developerKeyRateBuckets.size > 2e3) {
    for (const [k, stamps] of developerKeyRateBuckets.entries()) {
      if (stamps.length === 0 || stamps[stamps.length - 1] < windowStart) {
        developerKeyRateBuckets.delete(k);
      }
    }
  }
  const recent = (developerKeyRateBuckets.get(keyHash) || []).filter(
    (ts) => ts >= windowStart
  );
  if (recent.length >= limitPerMin) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + 6e4 - now) / 1e3));
    developerKeyRateBuckets.set(keyHash, recent);
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  recent.push(now);
  developerKeyRateBuckets.set(keyHash, recent);
  return {
    allowed: true,
    remaining: Math.max(0, limitPerMin - recent.length),
    retryAfterSec: 0
  };
}
async function resolveDeveloperApiKeyRecord(rawKey) {
  if (!DEV_KEY_RE.test(rawKey)) return null;
  const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");
  const cached = developerKeyCache.get(keyHash);
  if (cached && Date.now() - cached.cachedAt < 5e3) {
    return cached;
  }
  const { apiKey: firebaseApiKey, projectId, firestoreDatabaseId } = getFirebaseAppletConfig();
  if (!projectId || !firebaseApiKey) {
    throw Object.assign(
      new Error("Firebase configuration missing on server."),
      { status: 500 }
    );
  }
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(
    firestoreDatabaseId
  )}/documents/developerApiKeys/${encodeURIComponent(keyHash)}?key=${encodeURIComponent(
    firebaseApiKey
  )}`;
  const fsRes = await fetch(docUrl, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(8e3)
  });
  if (fsRes.status === 404 || fsRes.status === 403) {
    developerKeyCache.delete(keyHash);
    return null;
  }
  if (!fsRes.ok) {
    throw Object.assign(
      new Error("Unable to verify API key right now."),
      { status: 502 }
    );
  }
  const payload = await fsRes.json().catch(() => ({}));
  const fields = payload.fields;
  if (!fields) return null;
  const status = fields.status?.stringValue === "active" ? "active" : "revoked";
  const scopes = (fields.scopes?.arrayValue?.values || []).map((v) => v.stringValue || "").filter((s) => DEV_ALLOWED_SCOPES.has(s));
  const rateLimitRaw = Number(fields.rateLimitPerMin?.integerValue ?? 60);
  const rateLimitPerMin = Number.isFinite(rateLimitRaw) && rateLimitRaw >= 1 && rateLimitRaw <= 300 ? Math.round(rateLimitRaw) : 60;
  const record = {
    keyHash,
    keyPrefix: fields.keyPrefix?.stringValue || rawKey.slice(0, 19),
    label: fields.label?.stringValue || "API Key",
    scopes,
    status,
    rateLimitPerMin,
    cachedAt: Date.now()
  };
  if (developerKeyCache.size > 1e3) developerKeyCache.clear();
  developerKeyCache.set(keyHash, record);
  return record;
}
async function handleIssueDeveloperKey(req, res) {
  if (!ensurePostMethod(req, res)) return;
  let authUser;
  try {
    authUser = await verifyFirebaseBearerUser(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, {
      error: info.status === 401 ? "Admin authentication required. Please sign in." : info.rawMessage
    });
    return;
  }
  if (!authUser.emailVerified && !authUser.phoneNumber) {
    sendJson(res, 403, { error: "Verified admin account required." });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
    return;
  }
  const label = typeof body.label === "string" ? body.label.trim().slice(0, 80) : "";
  if (label.length < 2) {
    sendJson(res, 400, {
      error: "Please enter a key label (at least 2 characters)."
    });
    return;
  }
  const rawScopes = Array.isArray(body.scopes) ? body.scopes : [];
  const scopes = Array.from(
    new Set(
      rawScopes.filter((s) => typeof s === "string").map((s) => s.trim()).filter((s) => DEV_ALLOWED_SCOPES.has(s))
    )
  ).slice(0, 3);
  if (scopes.length === 0) {
    sendJson(res, 400, { error: "Select at least one valid API scope." });
    return;
  }
  const rateRaw = Number(body.rateLimitPerMin ?? 60);
  const rateLimitPerMin = Number.isFinite(rateRaw) ? Math.max(1, Math.min(300, Math.round(rateRaw))) : 60;
  const ownerName = (typeof body.ownerName === "string" && body.ownerName.trim() || authUser.displayName || authUser.email.split("@")[0] || "USY FX Admin").slice(0, 80);
  const rawSecret = crypto.randomBytes(24).toString("hex");
  const apiKey = `usyfx_live_${rawSecret}`;
  const keyHash = crypto.createHash("sha256").update(apiKey).digest("hex");
  const keyPrefix = apiKey.slice(0, 19);
  const { projectId, firestoreDatabaseId } = getFirebaseAppletConfig();
  if (!projectId) {
    sendJson(res, 500, { error: "Firebase configuration missing on server." });
    return;
  }
  const docName = `projects/${projectId}/databases/${firestoreDatabaseId}/documents/developerApiKeys/${keyHash}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents:commit`;
  try {
    const fsRes = await fetch(commitUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${authUser.idToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields: {
                keyHash: { stringValue: keyHash },
                keyPrefix: { stringValue: keyPrefix },
                ownerId: { stringValue: authUser.uid },
                ownerName: { stringValue: ownerName },
                label: { stringValue: label },
                scopes: {
                  arrayValue: {
                    values: scopes.map((s) => ({ stringValue: s }))
                  }
                },
                status: { stringValue: "active" },
                rateLimitPerMin: { integerValue: String(rateLimitPerMin) }
              }
            },
            updateTransforms: [
              { fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" },
              { fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }
            ],
            currentDocument: { exists: false }
          }
        ]
      }),
      signal: AbortSignal.timeout(8e3)
    });
    if (!fsRes.ok) {
      const errText = await fsRes.text().catch(() => "");
      const status = fsRes.status === 403 ? 403 : 500;
      sendJson(res, status, {
        error: status === 403 ? "Only verified admins can create USY FX Developer API keys." : `Unable to save API key (${fsRes.status}). ${errText.slice(0, 140)}`
      });
      return;
    }
    sendJson(res, 201, {
      ok: true,
      apiKey,
      record: {
        keyHash,
        keyPrefix,
        ownerId: authUser.uid,
        ownerName,
        label,
        scopes,
        status: "active",
        rateLimitPerMin
      }
    });
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { error: info.rawMessage });
  }
}
async function handleDeveloperApi(req, res) {
  setDeveloperApiCorsHeaders(res);
  const method = (req.method || "GET").toUpperCase();
  if (method === "OPTIONS") {
    const anyRes2 = res;
    anyRes2.statusCode = 204;
    if (typeof anyRes2.status === "function") anyRes2.status(204);
    if (typeof anyRes2.end === "function") anyRes2.end();
    return;
  }
  const parsedUrl = new URL(req.url || "/api/v1/health", "http://localhost");
  const endpointParam = (parsedUrl.searchParams.get("endpoint") || "").trim();
  const rawSubpath = endpointParam ? endpointParam.replace(/^\/+|\/+$/g, "") : parsedUrl.pathname.replace(/^\/api\/v1\/?/i, "").replace(/^\/+|\/+$/g, "");
  const endpoint = rawSubpath.toLowerCase() || "health";
  const rawKey = extractDeveloperApiKey(req);
  if (!rawKey) {
    sendJson(res, 401, {
      ok: false,
      error: "Missing USY FX API key. Pass x-api-key: usyfx_live_... or Authorization: Bearer usyfx_live_..."
    });
    return;
  }
  let keyRecord = null;
  try {
    keyRecord = await resolveDeveloperApiKeyRecord(rawKey);
  } catch (err) {
    const info = getUpstreamErrorInfo(err);
    sendJson(res, info.status, { ok: false, error: info.rawMessage });
    return;
  }
  if (!keyRecord) {
    sendJson(res, 401, {
      ok: false,
      error: "Invalid USY FX API key."
    });
    return;
  }
  if (keyRecord.status !== "active") {
    sendJson(res, 403, {
      ok: false,
      error: "This USY FX API key has been revoked."
    });
    return;
  }
  const rate = checkDeveloperKeyRateLimit(
    keyRecord.keyHash,
    keyRecord.rateLimitPerMin
  );
  const anyRes = res;
  if (typeof anyRes.setHeader === "function") {
    anyRes.setHeader("X-RateLimit-Limit", String(keyRecord.rateLimitPerMin));
    anyRes.setHeader("X-RateLimit-Remaining", String(rate.remaining));
  }
  if (!rate.allowed) {
    if (typeof anyRes.setHeader === "function") {
      anyRes.setHeader("Retry-After", String(rate.retryAfterSec));
    }
    sendJson(res, 429, {
      ok: false,
      error: `Rate limit exceeded (${keyRecord.rateLimitPerMin} requests/min). Retry in ${rate.retryAfterSec}s.`
    });
    return;
  }
  if (endpoint === "health") {
    if (method !== "GET") {
      sendJson(res, 405, { ok: false, error: "Use GET for /api/v1/health." });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      service: "USY FX Developer API",
      version: "v1",
      keyPrefix: keyRecord.keyPrefix,
      label: keyRecord.label,
      scopes: keyRecord.scopes,
      rateLimitPerMin: keyRecord.rateLimitPerMin,
      remainingThisMinute: rate.remaining,
      endpoints: [
        "GET /api/v1/health",
        "GET /api/v1/data-plans",
        "POST /api/v1/fx/lot-size",
        "POST /api/v1/ai/ask"
      ],
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
    return;
  }
  if (endpoint === "data-plans") {
    if (method !== "GET") {
      sendJson(res, 405, {
        ok: false,
        error: "Use GET for /api/v1/data-plans."
      });
      return;
    }
    if (!keyRecord.scopes.includes("data:read")) {
      sendJson(res, 403, {
        ok: false,
        error: "This API key does not have the data:read scope."
      });
      return;
    }
    const networkFilter = (parsedUrl.searchParams.get("network") || "").trim().toLowerCase();
    const bilalKey = resolveBilalsadasubApiKey();
    const vtpass = resolveVtpassKeys();
    const { apiKey: smePlugKey } = resolveSmePlugApiKey();
    const timeoutMs = isServerlessRuntime() ? 8e3 : 12e3;
    try {
      let catalog;
      let provider = "none";
      if (bilalKey) {
        provider = "usyfx-fast";
        catalog = await fetchBilalsadasubDataCatalog(bilalKey, false, timeoutMs);
      } else if (vtpass.apiKey && vtpass.secretKey) {
        provider = "usyfx-direct";
        catalog = await fetchVtpassDataCatalog(false, timeoutMs, vtpass);
      } else if (smePlugKey) {
        provider = "usyfx-plus";
        catalog = await fetchLiveSmePlugCatalog(smePlugKey, false, timeoutMs);
      } else {
        sendJson(res, 200, {
          ok: true,
          configured: false,
          provider: "none",
          networks: DEFAULT_SMEPLUG_NETWORKS,
          plans: []
        });
        return;
      }
      const filteredPlans = catalog.plans.filter((p) => {
        if (!networkFilter) return true;
        return p.networkName.toLowerCase() === networkFilter || p.networkId.toLowerCase() === networkFilter;
      }).map((p) => ({
        planId: p.planId,
        networkId: p.networkId,
        networkName: p.networkName,
        planType: p.planType,
        dataSize: p.dataSize,
        name: p.name,
        priceNgn: p.priceNgn,
        validity: p.validity
      }));
      sendJson(res, 200, {
        ok: true,
        configured: true,
        provider,
        count: filteredPlans.length,
        networks: catalog.networks,
        plans: filteredPlans
      });
      return;
    } catch (err) {
      const info = getUpstreamErrorInfo(err);
      sendJson(res, 502, {
        ok: false,
        error: `Unable to fetch live data plans (${info.rawMessage}).`
      });
      return;
    }
  }
  if (endpoint === "fx/lot-size") {
    if (method !== "POST") {
      sendJson(res, 405, {
        ok: false,
        error: "Use POST for /api/v1/fx/lot-size."
      });
      return;
    }
    if (!keyRecord.scopes.includes("fx:tools")) {
      sendJson(res, 403, {
        ok: false,
        error: "This API key does not have the fx:tools scope."
      });
      return;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      const info = getUpstreamErrorInfo(err);
      sendJson(res, info.status, { ok: false, error: info.rawMessage });
      return;
    }
    const accountBalance = Number(body.accountBalance);
    const riskPercent = Number(body.riskPercent);
    const stopLossPips = Number(body.stopLossPips);
    const takeProfitPipsRaw = body.takeProfitPips !== void 0 ? Number(body.takeProfitPips) : NaN;
    const pipValueInput = body.pipValuePerStandardLot !== void 0 ? Number(body.pipValuePerStandardLot) : 10;
    const pair = typeof body.pair === "string" && body.pair.trim() ? body.pair.trim().toUpperCase().slice(0, 20) : "EURUSD";
    if (!Number.isFinite(accountBalance) || accountBalance <= 0 || accountBalance > 1e8) {
      sendJson(res, 400, {
        ok: false,
        error: "accountBalance must be a positive number."
      });
      return;
    }
    if (!Number.isFinite(riskPercent) || riskPercent <= 0 || riskPercent > 100) {
      sendJson(res, 400, {
        ok: false,
        error: "riskPercent must be between 0.01 and 100."
      });
      return;
    }
    if (!Number.isFinite(stopLossPips) || stopLossPips <= 0 || stopLossPips > 5e4) {
      sendJson(res, 400, {
        ok: false,
        error: "stopLossPips must be a positive number."
      });
      return;
    }
    if (!Number.isFinite(pipValueInput) || pipValueInput <= 0 || pipValueInput > 1e4) {
      sendJson(res, 400, {
        ok: false,
        error: "pipValuePerStandardLot must be a positive number."
      });
      return;
    }
    const riskAmount = Number((accountBalance * riskPercent / 100).toFixed(2));
    const exactStandardLots = riskAmount / (stopLossPips * pipValueInput);
    const standardLots = Number(exactStandardLots.toFixed(2));
    const miniLots = Number((exactStandardLots * 10).toFixed(2));
    const microLots = Number((exactStandardLots * 100).toFixed(2));
    const hasTp = Number.isFinite(takeProfitPipsRaw) && takeProfitPipsRaw > 0 && takeProfitPipsRaw <= 1e5;
    const riskRewardRatio = hasTp ? Number((takeProfitPipsRaw / stopLossPips).toFixed(2)) : null;
    const potentialProfit = hasTp ? Number((riskAmount * (takeProfitPipsRaw / stopLossPips)).toFixed(2)) : null;
    sendJson(res, 200, {
      ok: true,
      pair,
      accountBalance,
      riskPercent,
      riskAmount,
      stopLossPips,
      pipValuePerStandardLot: pipValueInput,
      standardLots,
      miniLots,
      microLots,
      riskRewardRatio,
      potentialProfit,
      disclaimer: DEV_EDUCATIONAL_DISCLAIMER
    });
    return;
  }
  if (endpoint === "ai/ask") {
    if (method !== "POST") {
      sendJson(res, 405, { ok: false, error: "Use POST for /api/v1/ai/ask." });
      return;
    }
    if (!keyRecord.scopes.includes("ai:read")) {
      sendJson(res, 403, {
        ok: false,
        error: "This API key does not have the ai:read scope."
      });
      return;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      const info = getUpstreamErrorInfo(err);
      sendJson(res, info.status, { ok: false, error: info.rawMessage });
      return;
    }
    const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2e3) : "";
    const language = body.language === "ha" ? "ha" : "en";
    if (prompt.length < 2) {
      sendJson(res, 400, {
        ok: false,
        error: "prompt must contain at least 2 characters."
      });
      return;
    }
    const ai = createAiClient();
    if (!ai) {
      sendJson(res, 500, { ok: false, error: MISSING_KEY_MESSAGE });
      return;
    }
    const systemInstruction = [
      "You are the USY FX Academy Educational API Assistant.",
      `Reply clearly in ${language === "ha" ? "natural Hausa" : "clear English"}.`,
      "Explain Forex concepts, risk management, chart structures, and financial literacy strictly for education.",
      "Never provide financial advice, guaranteed returns, or buy/sell trade signals, and never mention Gemini or underlying AI model names."
    ].join(" ");
    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          systemInstruction,
          abortSignal: AbortSignal.timeout(15e3)
        }
      });
      const answer = (response.text || "").trim();
      if (!answer) {
        sendJson(res, 500, {
          ok: false,
          error: "AI returned an empty answer. Please try again."
        });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        language,
        answer,
        disclaimer: DEV_EDUCATIONAL_DISCLAIMER
      });
      return;
    } catch (err) {
      const { status, error } = formatFriendlyAiError(
        err,
        "Unable to generate educational answer right now."
      );
      sendJson(res, status, { ok: false, error });
      return;
    }
  }
  sendJson(res, 404, {
    ok: false,
    error: `Unknown USY FX API v1 endpoint: ${endpoint}`,
    availableEndpoints: [
      "GET /api/v1/health",
      "GET /api/v1/data-plans",
      "POST /api/v1/fx/lot-size",
      "POST /api/v1/ai/ask"
    ]
  });
}
function cleanPublicEnvValue(rawValue, stripPrefixes) {
  if (typeof rawValue !== "string") return "";
  let val = rawValue.trim().replace(/^['"]+|['"]+$/g, "").trim();
  for (const prefix of stripPrefixes) {
    if (val.startsWith(prefix)) {
      val = val.slice(prefix.length).trim().replace(/^['"]+|['"]+$/g, "").trim();
      break;
    }
  }
  return val;
}
function resolvePublicFrontendConfig() {
  const rawPaystackPublic = cleanPublicEnvValue(
    process.env.VITE_PAYSTACK_PUBLIC_KEY || process.env.PAYSTACK_PUBLIC_KEY || "",
    ["VITE_PAYSTACK_PUBLIC_KEY=", "PAYSTACK_PUBLIC_KEY="]
  );
  let paystackPublicKey = "";
  let paystackPublicKeyMode = "unconfigured";
  let paystackPublicKeyError = null;
  if (rawPaystackPublic) {
    if (rawPaystackPublic.startsWith("sk_")) {
      paystackPublicKeyError = "Secret key detected in VITE_PAYSTACK_PUBLIC_KEY. Use your Paystack Public Key (pk_live_... or pk_test_...).";
    } else if (rawPaystackPublic.startsWith("pk_live_") || rawPaystackPublic.startsWith("pk_test_")) {
      paystackPublicKey = rawPaystackPublic;
      paystackPublicKeyMode = rawPaystackPublic.startsWith("pk_live_") ? "live" : "test";
    } else {
      paystackPublicKeyError = "VITE_PAYSTACK_PUBLIC_KEY must start with pk_live_ or pk_test_.";
    }
  }
  const rawCloudName = cleanPublicEnvValue(
    process.env.VITE_CLOUDINARY_CLOUD_NAME || process.env.CLOUDINARY_CLOUD_NAME || "",
    ["VITE_CLOUDINARY_CLOUD_NAME=", "CLOUDINARY_CLOUD_NAME="]
  );
  const rawUploadPreset = cleanPublicEnvValue(
    process.env.VITE_CLOUDINARY_UPLOAD_PRESET || process.env.CLOUDINARY_UPLOAD_PRESET || "",
    ["VITE_CLOUDINARY_UPLOAD_PRESET=", "CLOUDINARY_UPLOAD_PRESET="]
  );
  const cloudNameLooksLikeApiKey = /^\d{8,}$/.test(rawCloudName);
  const cloudNameIsValid = Boolean(rawCloudName) && !cloudNameLooksLikeApiKey && /^[a-z0-9][a-z0-9_-]{1,63}$/.test(rawCloudName);
  const presetLooksLikeSecret = rawUploadPreset.length >= 20 && /[A-Z]/.test(rawUploadPreset) && /[a-z]/.test(rawUploadPreset) && /\d/.test(rawUploadPreset);
  const presetIsValid = Boolean(rawUploadPreset) && !cloudNameLooksLikeApiKey && !presetLooksLikeSecret && /^[A-Za-z0-9_-]{2,64}$/.test(rawUploadPreset);
  const cloudinaryCloudName = cloudNameIsValid ? rawCloudName : "arv5g9vg";
  const cloudinaryUploadPreset = presetIsValid ? rawUploadPreset : "world_connection";
  return {
    paystackPublicKey,
    paystackPublicKeyMode,
    paystackPublicKeyError,
    cloudinaryCloudName,
    cloudinaryUploadPreset
  };
}
async function handlePublicConfig(req, res) {
  const method = (req.method || "GET").toUpperCase();
  if (method === "OPTIONS") {
    const anyRes2 = res;
    anyRes2.statusCode = 204;
    if (typeof anyRes2.status === "function") anyRes2.status(204);
    if (typeof anyRes2.end === "function") anyRes2.end();
    return;
  }
  if (method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed. Use GET." });
    return;
  }
  const anyRes = res;
  if (typeof anyRes.setHeader === "function") {
    anyRes.setHeader("Cache-Control", "no-store, max-age=0");
  }
  sendJson(res, 200, resolvePublicFrontendConfig());
}

// server/growthHandlers.ts
import fs2 from "fs";
import os from "os";
import path2 from "path";
var OWNER_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "usmanwadaalamin@gmail.com").toLowerCase();
async function verifyOwnerAdminCaller(req) {
  try {
    const user = await verifyFirebaseBearerUser(req);
    if (!user.emailVerified || user.email.toLowerCase() !== OWNER_ADMIN_EMAIL) {
      return null;
    }
    return { uid: user.uid, email: user.email };
  } catch {
    return null;
  }
}
var GROWTH_STORE_PATH = path2.join(os.tmpdir(), "usyfx-growth-hub-v1.json");
var DEFAULT_DATA_PROMO = {
  enabled: true,
  mode: "smart_low_data",
  headlineHa: "Datarka ta kusa \u0199arewa ko network ya yi nauyi? Sayi Data mai sau\u0199i nan take!",
  headlineEn: "Mobile data running low or slow? Top up fast & affordable bundles right here!",
  promoOfferHa: "MTN \xB7 Airtel \xB7 Glo \xB7 9mobile \u2014 Sau\u0199in farashi, tura kai tsaye cikin da\u0199i\u0199a!",
  promoOfferEn: "MTN \xB7 Airtel \xB7 Glo \xB7 9mobile \u2014 Instant delivery inside USY FX Data Hub.",
  ctaHa: "Sayi Data Yanzu",
  ctaEn: "Buy Data Now",
  updatedAtMs: 0
};
function createEmptyStore() {
  return {
    leaderboard: {},
    referralClaims: [],
    referralRedemptions: [],
    spaces: [],
    journalByUid: {},
    dataPromo: { ...DEFAULT_DATA_PROMO }
  };
}
var memoryStore = null;
function loadGrowthStore() {
  if (memoryStore) return memoryStore;
  try {
    if (fs2.existsSync(GROWTH_STORE_PATH)) {
      const raw = fs2.readFileSync(GROWTH_STORE_PATH, "utf8");
      const parsed = JSON.parse(raw);
      memoryStore = {
        leaderboard: parsed.leaderboard && typeof parsed.leaderboard === "object" ? parsed.leaderboard : {},
        referralClaims: Array.isArray(parsed.referralClaims) ? parsed.referralClaims : [],
        referralRedemptions: Array.isArray(parsed.referralRedemptions) ? parsed.referralRedemptions : [],
        spaces: Array.isArray(parsed.spaces) ? parsed.spaces : [],
        journalByUid: parsed.journalByUid && typeof parsed.journalByUid === "object" ? parsed.journalByUid : {},
        dataPromo: parsed.dataPromo && typeof parsed.dataPromo === "object" ? { ...DEFAULT_DATA_PROMO, ...parsed.dataPromo } : { ...DEFAULT_DATA_PROMO }
      };
      return memoryStore;
    }
  } catch {
  }
  memoryStore = createEmptyStore();
  return memoryStore;
}
function saveGrowthStore(store) {
  memoryStore = store;
  try {
    fs2.writeFileSync(GROWTH_STORE_PATH, JSON.stringify(store), "utf8");
  } catch {
  }
}
function sanitizeUid(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_-]{3,128}$/.test(trimmed) ? trimmed : "";
}
function sanitizeString(raw, maxLen) {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, maxLen);
}
var marketCache = null;
function decodeXmlEntities2(text) {
  return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}
function formatWatLabel(isoDate) {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return isoDate;
  try {
    const formatted = new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true
    }).format(new Date(ts));
    return `${formatted} WAT`;
  } catch {
    return new Date(ts).toUTCString();
  }
}
function describeCalendarEvent(title, currency) {
  const lower = title.toLowerCase();
  if (lower.includes("cpi") || lower.includes("inflation")) {
    return {
      titleHa: `${currency}: Rahoton Hauhawar Farashi (${title})`,
      meaningHa: `Yana auna yadda farashin kaya ke \u0199aruwa ko raguwa a \u0199asar ${currency}. Babban banki yana amfani da shi wajen yanke shawarar interest rate.`,
      meaningEn: `Measures consumer inflation for ${currency}, directly guiding central bank interest rate expectations.`,
      learningTipHa: `Kula: Idan ya fito sama da hasashe, ku\u0257in ${currency} yakan \u0199aru da sauri; ka kula da fa\u0257a\u0257ar spread.`,
      learningTipEn: `Note: Higher-than-forecast readings often strengthen ${currency}; watch volatility at release.`
    };
  }
  if (lower.includes("non-farm") || lower.includes("nfp") || lower.includes("employment") || lower.includes("unemployment") || lower.includes("jobless") || lower.includes("payroll")) {
    return {
      titleHa: `${currency}: Labarin Aikin Yi (${title})`,
      meaningHa: `Yana nuna \u0199arfin kasuwar aikin yi ta ${currency}. Labarin aiki mai \u0199arfi yakan \u0199ara wa ku\u0257in \u0199asa daraja.`,
      meaningEn: `Tracks labor-market strength and job growth for ${currency}, a primary driver of central bank policy.`,
      learningTipHa: `Kula: Yana kawo motsi mai zafi a pairs na ${currency} da Zinariya (XAU/USD).`,
      learningTipEn: `Note: Strong labor surprises frequently spark sharp directional swings across ${currency} pairs.`
    };
  }
  if (lower.includes("rate") || lower.includes("fomc") || lower.includes("monetary") || lower.includes("boj") || lower.includes("boe") || lower.includes("ecb") || lower.includes("press conference") || lower.includes("policy")) {
    return {
      titleHa: `${currency}: Shawarar Babban Banki (${title})`,
      meaningHa: `Matakin ku\u0257in ruwa ko jawabin Babban Bankin ${currency}. Yana sa kasuwa ta juya sosai a cikin mintuna ka\u0257an.`,
      meaningEn: `Central bank interest rate decision or policy statement for ${currency}.`,
      learningTipHa: `Kula: Karanta jawabin da ke biye da sanarwar (forward guidance) don ganin alkiblar mako.`,
      learningTipEn: `Note: Policy guidance and tone often drive multi-session ${currency} trends.`
    };
  }
  if (lower.includes("gdp")) {
    return {
      titleHa: `${currency}: Ci Gaban Tattalin Arzi\u0199i \u2014 GDP (${title})`,
      meaningHa: `Yana auna jimlar \u0199arfin tattalin arzi\u0199in \u0199asar ${currency} a cikin zango.`,
      meaningEn: `Measures broad economic growth and output for ${currency}.`,
      learningTipHa: `Kula: GDP mai kyau yana nuna lafiyar tattalin arzi\u0199in ${currency}.`,
      learningTipEn: `Note: Stronger GDP growth typically supports ${currency} sentiment.`
    };
  }
  if (lower.includes("pmi") || lower.includes("manufacturing") || lower.includes("services") || lower.includes("retail") || lower.includes("sales") || lower.includes("ppi")) {
    return {
      titleHa: `${currency}: Rahoton Ciniki da Masana'antu (${title})`,
      meaningHa: `Yana nuna yadda masana'antu ko cinikin yau da kullum ke gudana a \u0199asar ${currency}.`,
      meaningEn: `Tracks business activity, producer prices, or consumer spending momentum for ${currency}.`,
      learningTipHa: `Kula: Lambobin da suka fi hasashe suna nuna \u0199arfin kasuwanci a ${currency}.`,
      learningTipEn: `Note: Above-forecast readings point to healthier domestic demand in ${currency}.`
    };
  }
  return {
    titleHa: `${currency}: ${title}`,
    meaningHa: `Sabon rahoton tattalin arzi\u0199i na ${currency} wanda ke taimaka wa nazarin kasuwar Forex.`,
    meaningEn: `Scheduled ${currency} economic data release tracked by Forex traders.`,
    learningTipHa: `Kula da lokacin fitowarsa don tsara risk management da kyau.`,
    learningTipEn: `Compare actual outcome against forecast and previous figures at release time.`
  };
}
function buildFallbackEvents() {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  return [
    {
      id: "fallback-cbn",
      currency: "NGN",
      titleEn: "CBN Nigeria FX & Monetary Watch",
      titleHa: "NGN: Kula da Farashin Dala da Manufar CBN",
      impact: "High",
      scheduledAtIso: nowIso,
      timeWindowLabel: formatWatLabel(nowIso),
      forecastLabel: "-",
      previousLabel: "-",
      meaningHa: "Yana bin diddigin motsin Naira a kan Dala da matakan Babban Bankin Najeriya.",
      meaningEn: "Tracks Nigerian Naira FX liquidity and CBN monetary updates.",
      learningTipHa: "Kula da sanarwar CBN da farashin USD/NGN a kullum.",
      learningTipEn: "Monitor CBN circulars alongside daily USD/NGN rates."
    }
  ];
}
async function fetchLiveEconomicCalendar() {
  try {
    const res = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
      signal: AbortSignal.timeout(7e3),
      headers: { Accept: "application/json", "User-Agent": "USYFX-App/1.0" }
    });
    if (!res.ok) return buildFallbackEvents();
    const raw = await res.json();
    if (!Array.isArray(raw) || raw.length === 0) return buildFallbackEvents();
    const events = raw.filter((item) => item && typeof item.title === "string" && typeof item.date === "string").map((item, idx) => {
      const titleEn = item.title.trim();
      const currency = (item.country || "USD").toUpperCase();
      const impact = item.impact === "High" ? "High" : item.impact === "Medium" ? "Medium" : "Low";
      const iso = item.date;
      const desc = describeCalendarEvent(titleEn, currency);
      return {
        id: `ff_${idx}_${currency}_${Date.parse(iso) || idx}`,
        currency,
        titleEn,
        titleHa: desc.titleHa,
        impact,
        scheduledAtIso: iso,
        timeWindowLabel: formatWatLabel(iso),
        forecastLabel: item.forecast && item.forecast.trim() ? item.forecast.trim() : "-",
        previousLabel: item.previous && item.previous.trim() ? item.previous.trim() : "-",
        meaningHa: desc.meaningHa,
        meaningEn: desc.meaningEn,
        learningTipHa: desc.learningTipHa,
        learningTipEn: desc.learningTipEn
      };
    }).sort((a, b) => (Date.parse(a.scheduledAtIso) || 0) - (Date.parse(b.scheduledAtIso) || 0));
    return events;
  } catch {
    return buildFallbackEvents();
  }
}
function classifyNewsCategory(title) {
  const lower = title.toLowerCase();
  if (lower.includes("naira") || lower.includes("ngn") || lower.includes("cbn") || lower.includes("nigeria")) {
    return "NGN & CBN";
  }
  if (lower.includes("gold") || lower.includes("xau") || lower.includes("oil") || lower.includes("silver")) {
    return "Gold & Commodities";
  }
  if (lower.includes("bitcoin") || lower.includes("btc") || lower.includes("crypto") || lower.includes("ethereum")) {
    return "Crypto";
  }
  return "FX & Fed";
}
async function fetchLiveMarketNews() {
  try {
    const rssUrls = [
      "https://news.google.com/rss/search?q=forex+OR+%22Federal+Reserve%22+OR+%22Gold+price%22+OR+%22EUR%2FUSD%22+OR+inflation&hl=en-US&gl=US&ceid=US:en",
      "https://news.google.com/rss/search?q=Naira+OR+%22USD+NGN%22+OR+%22CBN%22+OR+Bitcoin&hl=en-NG&gl=NG&ceid=NG:en"
    ];
    const results = await Promise.all(
      rssUrls.map(async (url) => {
        try {
          const r = await fetch(url, {
            signal: AbortSignal.timeout(7e3),
            headers: { "User-Agent": "Mozilla/5.0" }
          });
          if (!r.ok) return "";
          return await r.text();
        } catch {
          return "";
        }
      })
    );
    const parsed = [];
    const seenTitles = /* @__PURE__ */ new Set();
    for (const xml of results) {
      if (!xml) continue;
      for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
        const block = match[1];
        const rawTitle = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "";
        const rawLink = block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || "";
        const rawDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "";
        const rawSource = block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || "";
        const title = decodeXmlEntities2(rawTitle);
        const link = decodeXmlEntities2(rawLink);
        const source = decodeXmlEntities2(rawSource) || "Market Wire";
        const ts = Date.parse(decodeXmlEntities2(rawDate));
        if (!title || !link || !Number.isFinite(ts)) continue;
        const norm = title.toLowerCase();
        if (seenTitles.has(norm)) continue;
        seenTitles.add(norm);
        const iso = new Date(ts).toISOString();
        parsed.push({
          id: `news_${ts}_${Math.random().toString(36).slice(2, 6)}`,
          title,
          source,
          link,
          publishedAtIso: iso,
          publishedLabel: formatWatLabel(iso),
          category: classifyNewsCategory(title)
        });
      }
    }
    parsed.sort(
      (a, b) => Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso)
    );
    return parsed.slice(0, 35);
  } catch {
    return [];
  }
}
async function fetchLiveMarketTickers() {
  const now = Date.now();
  if (marketCache && now - marketCache.fetchedAtMs < 3 * 60 * 1e3) {
    return { tickers: marketCache.tickers, sourceNote: marketCache.sourceNote };
  }
  const [fxRates, cryptoData] = await Promise.all([
    (async () => {
      try {
        const res = await fetch("https://open.er-api.com/v6/latest/USD", {
          signal: AbortSignal.timeout(5e3),
          headers: { Accept: "application/json" }
        });
        if (res.ok) {
          const json = await res.json();
          if (json && json.rates && typeof json.rates === "object") {
            return json.rates;
          }
        }
      } catch {
      }
      return null;
    })(),
    (async () => {
      try {
        const res = await fetch(
          "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,pax-gold&vs_currencies=usd&include_24hr_change=true",
          {
            signal: AbortSignal.timeout(5e3),
            headers: { Accept: "application/json" }
          }
        );
        if (res.ok) {
          const json = await res.json();
          if (json && typeof json === "object") {
            return json;
          }
        }
      } catch {
      }
      return null;
    })()
  ]);
  const usdToNgn = fxRates?.["NGN"];
  const usdToEur = fxRates?.["EUR"];
  const usdToGbp = fxRates?.["GBP"];
  const usdToJpy = fxRates?.["JPY"];
  const btc = cryptoData?.["bitcoin"];
  const eth = cryptoData?.["ethereum"];
  const paxg = cryptoData?.["pax-gold"];
  const tickers = [
    {
      symbol: "USD/NGN",
      label: "Dala zuwa Naira",
      priceDisplay: typeof usdToNgn === "number" && Number.isFinite(usdToNgn) ? `\u20A6${usdToNgn.toLocaleString("en-NG", { maximumFractionDigits: 2 })}` : "Unavailable",
      changePct24h: null,
      category: "NGN",
      noteHa: "Farashin canjin Dalar Amurka 1 zuwa Naira.",
      noteEn: "Reference US Dollar to Nigerian Naira exchange rate.",
      live: typeof usdToNgn === "number"
    },
    {
      symbol: "EUR/USD",
      label: "Euro / US Dollar",
      priceDisplay: typeof usdToEur === "number" && usdToEur > 0 ? (1 / usdToEur).toFixed(4) : "Unavailable",
      changePct24h: null,
      category: "FX",
      noteHa: "Pair mafi girman hada-hada a duniya (Major FX).",
      noteEn: "World\u2019s most traded major currency pair.",
      live: typeof usdToEur === "number"
    },
    {
      symbol: "GBP/USD",
      label: "British Pound / USD",
      priceDisplay: typeof usdToGbp === "number" && usdToGbp > 0 ? (1 / usdToGbp).toFixed(4) : "Unavailable",
      changePct24h: null,
      category: "FX",
      noteHa: "Yana motsi sosai a lokacin kasuwar London.",
      noteEn: "Active major pair during London & New York sessions.",
      live: typeof usdToGbp === "number"
    },
    {
      symbol: "USD/JPY",
      label: "US Dollar / Japanese Yen",
      priceDisplay: typeof usdToJpy === "number" && Number.isFinite(usdToJpy) ? usdToJpy.toFixed(2) : "Unavailable",
      changePct24h: null,
      category: "FX",
      noteHa: "Babban pair na kasuwar Tokyo & New York.",
      noteEn: "Key liquidity gauge between Tokyo and New York sessions.",
      live: typeof usdToJpy === "number"
    },
    {
      symbol: "XAU/USD",
      label: "Gold Spot Proxy (1 oz)",
      priceDisplay: typeof paxg?.usd === "number" && Number.isFinite(paxg.usd) ? `$${paxg.usd.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "Unavailable",
      changePct24h: typeof paxg?.usd_24h_change === "number" ? Number(paxg.usd_24h_change.toFixed(2)) : null,
      category: "Metals",
      noteHa: "Zinariya tana kula da CPI, FOMC, da NFP.",
      noteEn: "Gold price reacts sharply to inflation & US rate outlook.",
      live: typeof paxg?.usd === "number"
    },
    {
      symbol: "BTC/USD",
      label: "Bitcoin",
      priceDisplay: typeof btc?.usd === "number" && Number.isFinite(btc.usd) ? `$${btc.usd.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : "Unavailable",
      changePct24h: typeof btc?.usd_24h_change === "number" ? Number(btc.usd_24h_change.toFixed(2)) : null,
      category: "Crypto",
      noteHa: "Babban ku\u0257in intanet na Crypto (24/7 market).",
      noteEn: "Benchmark 24/7 digital asset market.",
      live: typeof btc?.usd === "number"
    },
    {
      symbol: "ETH/USD",
      label: "Ethereum",
      priceDisplay: typeof eth?.usd === "number" && Number.isFinite(eth.usd) ? `$${eth.usd.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : "Unavailable",
      changePct24h: typeof eth?.usd_24h_change === "number" ? Number(eth.usd_24h_change.toFixed(2)) : null,
      category: "Crypto",
      noteHa: "Babban network na smart contracts.",
      noteEn: "Leading smart-contract digital asset.",
      live: typeof eth?.usd === "number"
    }
  ];
  const hasAnyLive = tickers.some((t) => t.live);
  const sourceNote = hasAnyLive ? "Live FX, Economic Calendar & Breaking News Feeds (Real-Time Reference)" : "Live rate feeds temporarily unavailable \u2014 check network or refresh shortly.";
  return { tickers, sourceNote };
}
async function handleMarketPulse(req, res) {
  const method = (req.method || "GET").toUpperCase();
  if (method !== "GET") {
    sendJson(res, 405, { error: "Use GET for /api/market-pulse." });
    return;
  }
  const parsedUrl = new URL(req.url || "/api/market-pulse", "http://localhost");
  const forceRefresh = parsedUrl.searchParams.get("refresh") === "1";
  const now = Date.now();
  if (!forceRefresh && marketCache && now - marketCache.fetchedAtMs < 2 * 60 * 1e3) {
    sendJson(res, 200, {
      ok: true,
      updatedAtMs: marketCache.fetchedAtMs,
      sourceNote: marketCache.sourceNote,
      tickers: marketCache.tickers,
      events: marketCache.events,
      newsFeed: marketCache.newsFeed,
      disclaimer: "Usy FX Academy provides Forex education and market intelligence tools only, not financial advice or guaranteed returns. / Usy FX Academy yana ba da ilimi da labaran kasuwa ne kawai, ba shawarar zuba jari ko garantin riba ba."
    });
    return;
  }
  const [tickerBundle, events, newsFeed] = await Promise.all([
    fetchLiveMarketTickers(),
    fetchLiveEconomicCalendar(),
    fetchLiveMarketNews()
  ]);
  marketCache = {
    fetchedAtMs: now,
    tickers: tickerBundle.tickers,
    events,
    newsFeed,
    sourceNote: tickerBundle.sourceNote
  };
  sendJson(res, 200, {
    ok: true,
    updatedAtMs: now,
    sourceNote: tickerBundle.sourceNote,
    tickers: tickerBundle.tickers,
    events,
    newsFeed,
    disclaimer: "Usy FX Academy provides Forex education and market intelligence tools only, not financial advice or guaranteed returns. / Usy FX Academy yana ba da ilimi da labaran kasuwa ne kawai, ba shawarar zuba jari ko garantin riba ba."
  });
}
async function handleGrowthHub(req, res) {
  const method = (req.method || "GET").toUpperCase();
  const parsedUrl = new URL(req.url || "/api/growth/hub", "http://localhost");
  const subParam = (parsedUrl.searchParams.get("sub") || "").replace(/^\/+|\/+$/g, "");
  const subPath = subParam || parsedUrl.pathname.replace(/^\/api\/growth\/?/, "").replace(/\/+$/, "");
  const store = loadGrowthStore();
  if (method === "GET" && (subPath === "" || subPath === "hub")) {
    const uid = sanitizeUid(parsedUrl.searchParams.get("uid"));
    const leaderboard = Object.values(store.leaderboard).sort((a, b) => b.xp - a.xp || b.streakDays - a.streakDays).slice(0, 50);
    const myReferrals = uid ? store.referralClaims.filter((r) => r.referrerUid === uid).sort((a, b) => b.createdAtMs - a.createdAtMs) : [];
    const myRedemptions = uid ? store.referralRedemptions.filter((r) => r.uid === uid).sort((a, b) => b.createdAtMs - a.createdAtMs) : [];
    const claimedBy = uid ? store.referralClaims.find((r) => r.referredUid === uid) ?? null : null;
    const totalEarnedNgn = myReferrals.reduce((sum, r) => sum + r.rewardNgn, 0);
    const totalRedeemedNgn = myRedemptions.reduce((sum, r) => sum + r.rewardNgn, 0);
    const journal = uid && Array.isArray(store.journalByUid[uid]) ? store.journalByUid[uid] : [];
    sendJson(res, 200, {
      ok: true,
      leaderboard,
      journal,
      referrals: {
        invites: myReferrals,
        inviteCount: myReferrals.length,
        totalEarnedNgn,
        totalRedeemedNgn,
        availableRewardNgn: Math.max(0, totalEarnedNgn - totalRedeemedNgn),
        redemptions: myRedemptions,
        wasReferred: Boolean(claimedBy),
        referredByUid: claimedBy?.referrerUid ?? null
      }
    });
    return;
  }
  if (method === "GET" && subPath === "admin/referrals") {
    const admin = await verifyOwnerAdminCaller(req);
    if (!admin) {
      sendJson(res, 403, { error: "Owner admin access required." });
      return;
    }
    const grouped = /* @__PURE__ */ new Map();
    for (const claim of store.referralClaims) {
      const lbEntry = store.leaderboard[claim.referrerUid];
      const existing = grouped.get(claim.referrerUid);
      if (!existing) {
        grouped.set(claim.referrerUid, {
          referrerUid: claim.referrerUid,
          referrerName: lbEntry?.name || "USY FX Member",
          referrerHandle: lbEntry?.handle || "",
          inviteCount: 1,
          totalEarnedNgn: claim.rewardNgn,
          totalRedeemedNgn: 0,
          availableRewardNgn: claim.rewardNgn,
          lastInviteAtMs: claim.createdAtMs,
          invites: [claim]
        });
      } else {
        existing.inviteCount += 1;
        existing.totalEarnedNgn += claim.rewardNgn;
        existing.lastInviteAtMs = Math.max(existing.lastInviteAtMs, claim.createdAtMs);
        existing.invites.push(claim);
      }
    }
    for (const red of store.referralRedemptions) {
      const entry = grouped.get(red.uid);
      if (entry) {
        entry.totalRedeemedNgn += red.rewardNgn;
      }
    }
    const referrers = Array.from(grouped.values()).map((item) => ({
      ...item,
      availableRewardNgn: Math.max(0, item.totalEarnedNgn - item.totalRedeemedNgn),
      invites: [...item.invites].sort((a, b) => b.createdAtMs - a.createdAtMs)
    })).sort((a, b) => b.inviteCount - a.inviteCount || b.lastInviteAtMs - a.lastInviteAtMs);
    const redemptions = [...store.referralRedemptions].sort(
      (a, b) => b.createdAtMs - a.createdAtMs
    );
    const totalClaims = store.referralClaims.length;
    const totalRewardNgn = store.referralClaims.reduce((sum, r) => sum + r.rewardNgn, 0);
    const pendingRedemptionsCount = redemptions.filter((r) => r.status === "recorded").length;
    sendJson(res, 200, {
      ok: true,
      totalClaims,
      totalRewardNgn,
      pendingRedemptionsCount,
      referrers,
      redemptions
    });
    return;
  }
  if (method === "GET" && subPath === "data-promo") {
    sendJson(res, 200, {
      ok: true,
      config: store.dataPromo || { ...DEFAULT_DATA_PROMO }
    });
    return;
  }
  if (method !== "POST") {
    sendJson(res, 405, { error: "Unsupported method for /api/growth." });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: "Invalid JSON body." });
    return;
  }
  if (subPath === "leaderboard") {
    const uid = sanitizeUid(body.uid);
    if (!uid) {
      sendJson(res, 400, { error: "Valid uid is required." });
      return;
    }
    const name = sanitizeString(body.name, 80) || "USY FX Learner";
    const handle = sanitizeString(body.handle, 40) || "@learner";
    const avatarUrl = sanitizeString(body.avatarUrl, 500);
    const verified = Boolean(body.verified);
    const xp = Math.max(0, Math.min(5e5, Math.round(Number(body.xp) || 0)));
    const streakDays = Math.max(0, Math.min(3650, Math.round(Number(body.streakDays) || 0)));
    const quizzesPassed = Math.max(0, Math.min(1e4, Math.round(Number(body.quizzesPassed) || 0)));
    const journalCount = Math.max(0, Math.min(1e4, Math.round(Number(body.journalCount) || 0)));
    const referralsCount = store.referralClaims.filter((r) => r.referrerUid === uid).length;
    const existing = store.leaderboard[uid];
    store.leaderboard[uid] = {
      uid,
      name,
      handle,
      avatarUrl,
      verified,
      xp: Math.max(existing?.xp ?? 0, xp),
      streakDays: Math.max(existing?.streakDays ?? 0, streakDays),
      quizzesPassed: Math.max(existing?.quizzesPassed ?? 0, quizzesPassed),
      journalCount: Math.max(existing?.journalCount ?? 0, journalCount),
      referralsCount,
      updatedAtMs: Date.now()
    };
    const allEntries = Object.values(store.leaderboard);
    if (allEntries.length > 300) {
      allEntries.sort((a, b) => b.xp - a.xp);
      store.leaderboard = Object.fromEntries(allEntries.slice(0, 250).map((e) => [e.uid, e]));
    }
    saveGrowthStore(store);
    const leaderboard = Object.values(store.leaderboard).sort((a, b) => b.xp - a.xp || b.streakDays - a.streakDays).slice(0, 50);
    sendJson(res, 200, { ok: true, entry: store.leaderboard[uid], leaderboard });
    return;
  }
  if (subPath === "referral/claim") {
    const referrerUid = sanitizeUid(body.referrerUid);
    const referredUid = sanitizeUid(body.referredUid);
    const referredName = sanitizeString(body.referredName, 80) || "New Member";
    const referredHandle = sanitizeString(body.referredHandle, 40) || "@member";
    if (!referrerUid || !referredUid) {
      sendJson(res, 400, { error: "Both referrerUid and referredUid are required." });
      return;
    }
    if (referrerUid === referredUid) {
      sendJson(res, 200, { ok: false, reason: "self_referral" });
      return;
    }
    const alreadyClaimed = store.referralClaims.some((r) => r.referredUid === referredUid);
    if (alreadyClaimed) {
      sendJson(res, 200, { ok: true, alreadyClaimed: true });
      return;
    }
    const claim = {
      id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      referrerUid,
      referredUid,
      referredName,
      referredHandle,
      rewardNgn: 100,
      createdAtMs: Date.now()
    };
    store.referralClaims.unshift(claim);
    if (store.referralClaims.length > 600) {
      store.referralClaims = store.referralClaims.slice(0, 600);
    }
    if (store.leaderboard[referrerUid]) {
      store.leaderboard[referrerUid].referralsCount += 1;
      store.leaderboard[referrerUid].xp += 150;
      store.leaderboard[referrerUid].updatedAtMs = Date.now();
    }
    if (store.leaderboard[referredUid]) {
      store.leaderboard[referredUid].xp += 50;
      store.leaderboard[referredUid].updatedAtMs = Date.now();
    }
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, claim, welcomeBonusXp: 50, referrerBonusXp: 150 });
    return;
  }
  if (subPath === "referral/redeem") {
    const uid = sanitizeUid(body.uid);
    const userName = sanitizeString(body.userName, 80) || "Member";
    const destination = sanitizeString(body.destination, 120);
    const tierId = body.tierId === "bronze" || body.tierId === "silver" || body.tierId === "gold" ? body.tierId : null;
    if (!uid || !tierId || !destination) {
      sendJson(res, 400, { error: "User, reward tier, and phone/email destination are required." });
      return;
    }
    const tierConfig = {
      bronze: { minInvites: 3, rewardNgn: 300, rewardTitle: "Bronze Reward \xB7 \u20A6300 Data / Bonus" },
      silver: { minInvites: 10, rewardNgn: 1e3, rewardTitle: "Silver Reward \xB7 \u20A61,000 Ambassador Bonus" },
      gold: { minInvites: 25, rewardNgn: 2500, rewardTitle: "Gold Reward \xB7 \u20A62,500 VIP / Data Credit" }
    }[tierId];
    const myInvites = store.referralClaims.filter((r) => r.referrerUid === uid).length;
    if (myInvites < tierConfig.minInvites) {
      sendJson(res, 400, {
        error: `You need ${tierConfig.minInvites} invited friends to unlock ${tierConfig.rewardTitle}.`
      });
      return;
    }
    const totalEarned = myInvites * 100;
    const totalRedeemed = store.referralRedemptions.filter((r) => r.uid === uid).reduce((sum, r) => sum + r.rewardNgn, 0);
    if (totalEarned - totalRedeemed < tierConfig.rewardNgn) {
      sendJson(res, 400, {
        error: "Available referral reward balance is not enough for this redemption."
      });
      return;
    }
    const record = {
      id: `red_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      uid,
      userName,
      tierId,
      rewardTitle: tierConfig.rewardTitle,
      rewardNgn: tierConfig.rewardNgn,
      destination,
      status: "recorded",
      createdAtMs: Date.now()
    };
    store.referralRedemptions.unshift(record);
    if (store.referralRedemptions.length > 300) {
      store.referralRedemptions = store.referralRedemptions.slice(0, 300);
    }
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, redemption: record });
    return;
  }
  if (subPath === "admin/mark-paid") {
    const admin = await verifyOwnerAdminCaller(req);
    if (!admin) {
      sendJson(res, 403, { error: "Owner admin access required." });
      return;
    }
    const redemptionId = sanitizeString(body.redemptionId, 80);
    const nextStatus = body.status === "recorded" ? "recorded" : "fulfilled";
    const record = store.referralRedemptions.find((r) => r.id === redemptionId);
    if (!record) {
      sendJson(res, 404, { error: "Redemption request not found." });
      return;
    }
    record.status = nextStatus;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, redemption: record });
    return;
  }
  if (subPath === "journal") {
    const uid = sanitizeUid(body.uid);
    const entryRaw = body.entry;
    if (!uid || !entryRaw || typeof entryRaw.pair !== "string") {
      sendJson(res, 400, { error: "Valid uid and trade journal entry are required." });
      return;
    }
    const existingList = Array.isArray(store.journalByUid[uid]) ? store.journalByUid[uid] : [];
    const entryId = sanitizeString(entryRaw.id, 80) || `trd_${Date.now()}`;
    const record = {
      id: entryId,
      pair: sanitizeString(entryRaw.pair, 24) || "EUR/USD",
      accountType: entryRaw.accountType === "demo" ? "demo" : "live",
      direction: entryRaw.direction === "sell" || entryRaw.direction === "buy_demo" || entryRaw.direction === "sell_demo" ? entryRaw.direction : "buy",
      session: entryRaw.session === "New York" || entryRaw.session === "Overlap" || entryRaw.session === "Asian" ? entryRaw.session : "London",
      riskPct: Math.max(0.1, Math.min(100, Number(entryRaw.riskPct) || 1)),
      rrRatio: Math.max(0.1, Math.min(50, Number(entryRaw.rrRatio) || 1.5)),
      pnlLabel: sanitizeString(entryRaw.pnlLabel, 40),
      outcome: entryRaw.outcome === "loss" || entryRaw.outcome === "breakeven" || entryRaw.outcome === "studying" ? entryRaw.outcome : "win",
      emotion: entryRaw.emotion === "Disciplined" || entryRaw.emotion === "Confident" || entryRaw.emotion === "Impatient" || entryRaw.emotion === "FOMO" ? entryRaw.emotion : "Calm",
      setupReason: sanitizeString(entryRaw.setupReason, 600),
      lessonLearned: sanitizeString(entryRaw.lessonLearned, 600),
      aiReview: sanitizeString(entryRaw.aiReview, 1200),
      createdAtMs: Number(entryRaw.createdAtMs) || Date.now()
    };
    const nextList = [record, ...existingList.filter((item) => item.id !== record.id)].slice(0, 120);
    store.journalByUid[uid] = nextList;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, entry: record, journal: nextList });
    return;
  }
  if (subPath === "journal/delete") {
    const uid = sanitizeUid(body.uid);
    const entryId = sanitizeString(body.entryId, 80);
    if (!uid || !entryId) {
      sendJson(res, 400, { error: "Valid uid and entryId are required." });
      return;
    }
    const existingList = Array.isArray(store.journalByUid[uid]) ? store.journalByUid[uid] : [];
    const nextList = existingList.filter((item) => item.id !== entryId);
    store.journalByUid[uid] = nextList;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, journal: nextList });
    return;
  }
  if (subPath === "admin/data-promo") {
    const admin = await verifyOwnerAdminCaller(req);
    if (!admin) {
      sendJson(res, 403, { error: "Owner admin access required." });
      return;
    }
    const prev = store.dataPromo || { ...DEFAULT_DATA_PROMO };
    const nextConfig = {
      enabled: typeof body.enabled === "boolean" ? body.enabled : prev.enabled,
      mode: body.mode === "always_show" ? "always_show" : "smart_low_data",
      headlineHa: sanitizeString(body.headlineHa, 180) || prev.headlineHa,
      headlineEn: sanitizeString(body.headlineEn, 180) || prev.headlineEn,
      promoOfferHa: sanitizeString(body.promoOfferHa, 220) || prev.promoOfferHa,
      promoOfferEn: sanitizeString(body.promoOfferEn, 220) || prev.promoOfferEn,
      ctaHa: sanitizeString(body.ctaHa, 40) || prev.ctaHa,
      ctaEn: sanitizeString(body.ctaEn, 40) || prev.ctaEn,
      updatedAtMs: Date.now()
    };
    store.dataPromo = nextConfig;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, config: nextConfig });
    return;
  }
  sendJson(res, 404, { error: `Unknown growth endpoint: ${subPath}` });
}
async function handleAudioSpaces(req, res) {
  const method = (req.method || "GET").toUpperCase();
  const store = loadGrowthStore();
  const cutoff = Date.now() - 12 * 60 * 60 * 1e3;
  for (const sp of store.spaces) {
    if (sp.status === "live" && sp.updatedAtMs < cutoff) {
      sp.status = "ended";
    }
  }
  if (method === "GET") {
    const spaces = [...store.spaces].sort((a, b) => {
      if (a.status !== b.status) return a.status === "live" ? -1 : 1;
      return b.updatedAtMs - a.updatedAtMs;
    }).slice(0, 25);
    sendJson(res, 200, { ok: true, spaces });
    return;
  }
  if (method !== "POST") {
    sendJson(res, 405, { error: "Unsupported method for /api/spaces." });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: "Invalid JSON payload." });
    return;
  }
  const parsedUrl = new URL(req.url || "/api/spaces", "http://localhost");
  const subParam = (parsedUrl.searchParams.get("sub") || "").replace(/^\/+|\/+$/g, "");
  const subPath = subParam || parsedUrl.pathname.replace(/^\/api\/spaces\/?/, "").replace(/\/+$/, "");
  if (!subPath || subPath === "create") {
    const hostUid = sanitizeUid(body.hostUid);
    const title = sanitizeString(body.title, 100);
    if (!hostUid || title.length < 3) {
      sendJson(res, 400, { error: "Room title (min 3 chars) and hostUid are required." });
      return;
    }
    const hostName = sanitizeString(body.hostName, 80) || "Host";
    const hostHandle = sanitizeString(body.hostHandle, 40) || "@host";
    const hostAvatarUrl = sanitizeString(body.hostAvatarUrl, 500);
    const topic = sanitizeString(body.topic, 220) || "Live Forex Q&A and Community Session";
    const category = body.category === "Forex Class" || body.category === "Market Talk" || body.category === "Q&A" || body.category === "Community" ? body.category : "Forex Class";
    const language = body.language === "ha" || body.language === "en" || body.language === "bilingual" ? body.language : "bilingual";
    const now2 = Date.now();
    const space2 = {
      id: `space_${now2}_${Math.random().toString(36).slice(2, 7)}`,
      hostUid,
      hostName,
      hostHandle,
      hostAvatarUrl,
      title,
      topic,
      category,
      language,
      status: "live",
      participants: [
        {
          uid: hostUid,
          name: hostName,
          handle: hostHandle,
          avatarUrl: hostAvatarUrl,
          role: "host",
          handRaised: false,
          joinedAtMs: now2
        }
      ],
      clips: [],
      messages: [
        {
          id: `smsg_${now2}`,
          senderUid: hostUid,
          senderName: hostName,
          text: language === "en" ? `Welcome to "${title}"! Tap Raise Hand if you want to speak.` : `Barka da zuwa "${title}"! Danna \u018Aaga Hannu idan kana son magana.`,
          createdAtMs: now2
        }
      ],
      reactions: { clap: 0, fire: 0, bulb: 0, heart: 0 },
      createdAtMs: now2,
      updatedAtMs: now2
    };
    store.spaces.unshift(space2);
    if (store.spaces.length > 35) {
      store.spaces = store.spaces.slice(0, 35);
    }
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space: space2 });
    return;
  }
  const spaceId = sanitizeString(body.spaceId, 80);
  const action = sanitizeString(body.action, 40);
  const actorUid = sanitizeUid(body.actorUid);
  const space = store.spaces.find((s) => s.id === spaceId);
  if (!space) {
    sendJson(res, 404, { error: "Audio space not found." });
    return;
  }
  if (!actorUid) {
    sendJson(res, 400, { error: "actorUid is required." });
    return;
  }
  const actorName = sanitizeString(body.actorName, 80) || "Member";
  const actorHandle = sanitizeString(body.actorHandle, 40) || "@member";
  const actorAvatarUrl = sanitizeString(body.actorAvatarUrl, 500);
  const now = Date.now();
  if (action === "join") {
    const existing = space.participants.find((p) => p.uid === actorUid);
    if (!existing) {
      space.participants.push({
        uid: actorUid,
        name: actorName,
        handle: actorHandle,
        avatarUrl: actorAvatarUrl,
        role: actorUid === space.hostUid ? "host" : "listener",
        handRaised: false,
        joinedAtMs: now
      });
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }
  if (action === "leave") {
    if (actorUid !== space.hostUid) {
      space.participants = space.participants.filter((p) => p.uid !== actorUid);
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }
  if (action === "raise_hand") {
    let p = space.participants.find((item) => item.uid === actorUid);
    if (!p) {
      p = {
        uid: actorUid,
        name: actorName,
        handle: actorHandle,
        avatarUrl: actorAvatarUrl,
        role: "listener",
        handRaised: true,
        joinedAtMs: now
      };
      space.participants.push(p);
    } else {
      p.handRaised = !p.handRaised;
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }
  if (action === "set_role") {
    if (actorUid !== space.hostUid) {
      sendJson(res, 403, { error: "Only the host can promote or mute speakers." });
      return;
    }
    const targetUid = sanitizeUid(body.targetUid);
    const nextRole = body.role === "speaker" ? "speaker" : "listener";
    const target = space.participants.find((p) => p.uid === targetUid);
    if (target && target.uid !== space.hostUid) {
      target.role = nextRole;
      target.handRaised = false;
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }
  if (action === "speak_clip") {
    if (space.status !== "live") {
      sendJson(res, 400, { error: "This audio space has ended." });
      return;
    }
    const participant = space.participants.find((p) => p.uid === actorUid);
    const allowed = actorUid === space.hostUid || participant?.role === "host" || participant?.role === "speaker";
    if (!allowed) {
      sendJson(res, 403, { error: "Raise your hand and wait for the host to approve mic access." });
      return;
    }
    const audioData = typeof body.audioData === "string" ? body.audioData : "";
    if (!audioData.startsWith("data:audio/") || audioData.length > 36e4) {
      sendJson(res, 400, { error: "Invalid or oversized audio segment." });
      return;
    }
    const durationSec = Math.max(1, Math.min(60, Math.round(Number(body.durationSec) || 5)));
    space.clips.push({
      id: `clip_${now}_${Math.random().toString(36).slice(2, 6)}`,
      speakerUid: actorUid,
      speakerName: actorName,
      audioData,
      durationSec,
      createdAtMs: now
    });
    if (space.clips.length > 30) {
      space.clips = space.clips.slice(-30);
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }
  if (action === "chat") {
    const text = sanitizeString(body.text, 400);
    if (!text) {
      sendJson(res, 400, { error: "Message text is required." });
      return;
    }
    space.messages.push({
      id: `smsg_${now}_${Math.random().toString(36).slice(2, 6)}`,
      senderUid: actorUid,
      senderName: actorName,
      text,
      createdAtMs: now
    });
    if (space.messages.length > 60) {
      space.messages = space.messages.slice(-60);
    }
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }
  if (action === "react") {
    const key = body.reaction === "clap" || body.reaction === "fire" || body.reaction === "bulb" || body.reaction === "heart" ? body.reaction : "clap";
    space.reactions[key] += 1;
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }
  if (action === "end") {
    if (actorUid !== space.hostUid) {
      sendJson(res, 403, { error: "Only the host can end this live space." });
      return;
    }
    space.status = "ended";
    space.updatedAtMs = now;
    saveGrowthStore(store);
    sendJson(res, 200, { ok: true, space });
    return;
  }
  sendJson(res, 400, { error: `Unknown audio space action: ${action}` });
}

// server/groupMeetWs.ts
import { WebSocket, WebSocketServer } from "ws";
var rooms = /* @__PURE__ */ new Map();
function sanitizeRoomId(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_-]{2,128}$/.test(trimmed) ? trimmed : "";
}
function sanitizeText(raw, maxLen) {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, maxLen);
}
function toPublicParticipant(p) {
  return {
    uid: p.uid,
    name: p.name,
    avatarUrl: p.avatarUrl,
    verified: p.verified,
    micMuted: p.micMuted,
    camOff: p.camOff,
    screenSharing: p.screenSharing,
    handRaised: p.handRaised,
    speaking: p.speaking,
    joinedAtMs: p.joinedAtMs
  };
}
function sendWsJson(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
    }
  }
}
function pushRoomEvent(room, payload, options) {
  room.eventSeq += 1;
  room.events.push({
    seq: room.eventSeq,
    toUid: options?.toUid,
    excludeUid: options?.excludeUid,
    payload
  });
  if (room.events.length > 400) {
    room.events = room.events.slice(-300);
  }
  if (options?.toUid) {
    const target = room.participants.get(options.toUid);
    if (target?.ws) sendWsJson(target.ws, payload);
    return;
  }
  for (const [uid, peer] of room.participants.entries()) {
    if (options?.excludeUid && uid === options.excludeUid) continue;
    if (peer.ws) sendWsJson(peer.ws, payload);
  }
}
function pruneStaleHttpPeers(room) {
  const cutoff = Date.now() - 3e4;
  for (const [uid, p] of room.participants.entries()) {
    if (!p.ws && p.lastSeenMs < cutoff) {
      removeParticipant(room.roomId, uid);
    }
  }
}
function removeParticipant(roomId, uid, targetWs) {
  const room = rooms.get(roomId);
  if (!room) return;
  const current = room.participants.get(uid);
  if (!current) return;
  if (targetWs && current.ws !== targetWs) {
    return;
  }
  room.participants.delete(uid);
  if (room.participants.size === 0) {
    rooms.delete(roomId);
    return;
  }
  if (room.hostUid === uid) {
    const nextHost = room.participants.values().next().value;
    if (nextHost) {
      room.hostUid = nextHost.uid;
    }
  }
  pushRoomEvent(room, {
    type: "peer:left",
    roomId,
    uid,
    hostUid: room.hostUid
  });
}
async function verifyAuthTokenFromString(idToken) {
  const clean = idToken.trim();
  if (!clean) throw new Error("Missing token");
  const authUser = await verifyFirebaseBearerUser({
    headers: { authorization: `Bearer ${clean}` }
  });
  return { uid: authUser.uid, email: authUser.email };
}
function joinOrUpdateRoom(params) {
  const displayName = sanitizeText(params.name, 80) || (params.email ? params.email.split("@")[0] : "USY FX Member");
  const avatarUrl = sanitizeText(params.avatarUrl, 500);
  const verified = Boolean(params.verified);
  let room = rooms.get(params.roomId);
  if (!room) {
    room = {
      roomId: params.roomId,
      hostUid: params.uid,
      startedAtMs: Date.now(),
      participants: /* @__PURE__ */ new Map(),
      messages: [],
      eventSeq: 0,
      events: []
    };
    rooms.set(params.roomId, room);
  } else {
    pruneStaleHttpPeers(room);
  }
  const existing = room.participants.get(params.uid);
  if (existing?.ws && params.ws && existing.ws !== params.ws) {
    try {
      existing.ws.close(4e3, "Replaced by new session");
    } catch {
    }
  }
  const participant = {
    uid: params.uid,
    name: displayName,
    avatarUrl,
    verified,
    micMuted: Boolean(params.micMuted),
    camOff: Boolean(params.camOff),
    screenSharing: false,
    handRaised: false,
    speaking: false,
    joinedAtMs: existing?.joinedAtMs || Date.now(),
    ws: params.ws,
    lastSeenMs: Date.now()
  };
  room.participants.set(params.uid, participant);
  const statePayload = {
    type: "room:state",
    roomId: params.roomId,
    hostUid: room.hostUid,
    selfUid: params.uid,
    startedAtMs: room.startedAtMs,
    cursor: room.eventSeq,
    participants: Array.from(room.participants.values()).map(toPublicParticipant),
    messages: room.messages.slice(-50)
  };
  pushRoomEvent(
    room,
    {
      type: "peer:joined",
      roomId: params.roomId,
      hostUid: room.hostUid,
      participant: toPublicParticipant(participant)
    },
    { excludeUid: params.uid }
  );
  return { room, statePayload };
}
function handleRoomActionMessage(room, senderUid, msg) {
  const sender = room.participants.get(senderUid);
  if (!sender) return;
  sender.lastSeenMs = Date.now();
  const type = typeof msg.type === "string" ? msg.type : "";
  if (type === "leave") {
    removeParticipant(room.roomId, senderUid);
    return;
  }
  if (type === "signal") {
    const toUid = sanitizeRoomId(msg.toUid);
    const signalType = msg.signalType;
    if (!toUid || signalType !== "offer" && signalType !== "answer" && signalType !== "ice") {
      return;
    }
    if (!room.participants.has(toUid)) return;
    pushRoomEvent(
      room,
      {
        type: "signal",
        roomId: room.roomId,
        fromUid: senderUid,
        signalType,
        payload: msg.payload
      },
      { toUid }
    );
    return;
  }
  if (type === "media:update") {
    const patch = {};
    if (typeof msg.micMuted === "boolean") {
      sender.micMuted = msg.micMuted;
      patch.micMuted = msg.micMuted;
    }
    if (typeof msg.camOff === "boolean") {
      sender.camOff = msg.camOff;
      patch.camOff = msg.camOff;
    }
    if (typeof msg.screenSharing === "boolean") {
      sender.screenSharing = msg.screenSharing;
      patch.screenSharing = msg.screenSharing;
    }
    if (typeof msg.handRaised === "boolean") {
      sender.handRaised = msg.handRaised;
      patch.handRaised = msg.handRaised;
    }
    if (typeof msg.speaking === "boolean") {
      sender.speaking = msg.speaking;
      patch.speaking = msg.speaking;
    }
    pushRoomEvent(room, {
      type: "peer:updated",
      roomId: room.roomId,
      uid: senderUid,
      patch
    });
    return;
  }
  if (type === "chat:send") {
    const text = sanitizeText(msg.text, 600);
    if (!text) return;
    const chatMsg = {
      id: `mc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      uid: senderUid,
      name: sender.name,
      text,
      createdAtMs: Date.now()
    };
    room.messages.push(chatMsg);
    if (room.messages.length > 100) {
      room.messages = room.messages.slice(-100);
    }
    pushRoomEvent(room, {
      type: "chat:message",
      roomId: room.roomId,
      message: chatMsg
    });
    return;
  }
  if (type === "reaction:send") {
    const allowed = ["\u{1F44D}", "\u{1F44F}", "\u2764\uFE0F", "\u{1F525}", "\u{1F389}", "\u{1F602}"];
    const emoji = typeof msg.emoji === "string" && allowed.includes(msg.emoji) ? msg.emoji : "\u{1F44D}";
    pushRoomEvent(room, {
      type: "reaction",
      roomId: room.roomId,
      id: `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      uid: senderUid,
      name: sender.name,
      emoji
    });
    return;
  }
  if (type === "host:action") {
    if (room.hostUid !== senderUid) return;
    if (msg.action === "mute_all") {
      for (const [uid, p] of room.participants.entries()) {
        if (uid !== senderUid) {
          p.micMuted = true;
          pushRoomEvent(
            room,
            {
              type: "host:mute",
              roomId: room.roomId,
              byName: sender.name
            },
            { toUid: uid }
          );
          pushRoomEvent(room, {
            type: "peer:updated",
            roomId: room.roomId,
            uid,
            patch: { micMuted: true }
          });
        }
      }
      return;
    }
    if (msg.action === "end_room") {
      pushRoomEvent(room, {
        type: "room:ended",
        roomId: room.roomId,
        byName: sender.name
      });
      rooms.delete(room.roomId);
    }
  }
}
function handleGroupMeetStatus(req, res) {
  const parsed = new URL(req.url || "/api/group-meet/status", "http://localhost");
  const rawIds = parsed.searchParams.get("groupIds") || "";
  const requestedIds = rawIds.split(",").map((id) => sanitizeRoomId(id)).filter(Boolean);
  const activeRooms = {};
  const targetIds = requestedIds.length > 0 ? requestedIds : Array.from(rooms.keys());
  for (const id of targetIds) {
    const room = rooms.get(id);
    if (!room) continue;
    pruneStaleHttpPeers(room);
    if (room.participants.size === 0) continue;
    const host = room.participants.get(room.hostUid) || room.participants.values().next().value;
    let anyScreen = false;
    for (const p of room.participants.values()) {
      if (p.screenSharing) {
        anyScreen = true;
        break;
      }
    }
    activeRooms[id] = {
      count: room.participants.size,
      startedAtMs: room.startedAtMs,
      hostName: host?.name || "Group Member",
      screenSharing: anyScreen
    };
  }
  sendJson(res, 200, { ok: true, activeRooms });
}
async function handleGroupMeetHttp(req, res) {
  const method = (req.method || "GET").toUpperCase();
  const parsed = new URL(req.url || "/api/group-meet/poll", "http://localhost");
  if (method === "GET") {
    const roomId2 = sanitizeRoomId(parsed.searchParams.get("roomId"));
    const since = Math.max(0, Number(parsed.searchParams.get("since")) || 0);
    if (!roomId2) {
      sendJson(res, 400, { error: "roomId is required." });
      return;
    }
    let callerUid = "";
    try {
      const user = await verifyFirebaseBearerUser(req);
      callerUid = user.uid;
    } catch {
      sendJson(res, 401, { error: "Authentication required." });
      return;
    }
    const room2 = rooms.get(roomId2);
    if (!room2) {
      sendJson(res, 200, {
        ok: true,
        cursor: since,
        events: [],
        participants: []
      });
      return;
    }
    pruneStaleHttpPeers(room2);
    const self = room2.participants.get(callerUid);
    if (self) {
      self.lastSeenMs = Date.now();
    }
    const events = room2.events.filter((evt) => {
      if (evt.seq <= since) return false;
      if (evt.toUid) return evt.toUid === callerUid;
      if (evt.excludeUid && evt.excludeUid === callerUid) return false;
      return true;
    }).map((evt) => evt.payload);
    sendJson(res, 200, {
      ok: true,
      cursor: room2.eventSeq,
      hostUid: room2.hostUid,
      participants: Array.from(room2.participants.values()).map(toPublicParticipant),
      events
    });
    return;
  }
  if (method !== "POST") {
    sendJson(res, 405, { error: "Unsupported method." });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: "Invalid JSON body." });
    return;
  }
  const roomId = sanitizeRoomId(body.roomId);
  const type = typeof body.type === "string" ? body.type : "";
  if (!roomId || !type) {
    sendJson(res, 400, { error: "roomId and type are required." });
    return;
  }
  let authInfo;
  try {
    const headerToken = typeof req.headers.authorization === "string" ? req.headers.authorization.replace(/^Bearer\s+/i, "").trim() : "";
    const token = typeof body.idToken === "string" && body.idToken.trim() ? body.idToken.trim() : headerToken;
    authInfo = await verifyAuthTokenFromString(token);
  } catch {
    sendJson(res, 401, { error: "Session verification failed." });
    return;
  }
  if (type === "join") {
    const { statePayload } = joinOrUpdateRoom({
      roomId,
      uid: authInfo.uid,
      email: authInfo.email,
      name: body.name,
      avatarUrl: body.avatarUrl,
      verified: body.verified,
      micMuted: body.micMuted,
      camOff: body.camOff,
      ws: null
    });
    sendJson(res, 200, { ok: true, state: statePayload });
    return;
  }
  const room = rooms.get(roomId);
  if (!room) {
    sendJson(res, 200, { ok: true });
    return;
  }
  handleRoomActionMessage(room, authInfo.uid, body);
  sendJson(res, 200, { ok: true, cursor: room.eventSeq });
}
function attachGroupMeetServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true });
  httpServer.on("upgrade", (req, socket, head) => {
    const reqUrl = req.url || "";
    if (!reqUrl.startsWith("/ws/group-meet")) {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });
  wss.on("connection", (ws) => {
    let joinedRoomId = "";
    let joinedUid = "";
    ws.on("message", async (rawData) => {
      let msg;
      try {
        msg = JSON.parse(rawData.toString("utf8"));
      } catch {
        return;
      }
      const type = typeof msg.type === "string" ? msg.type : "";
      if (type === "ping") {
        sendWsJson(ws, { type: "pong", ts: Date.now() });
        return;
      }
      if (type === "join") {
        const roomId = sanitizeRoomId(msg.roomId);
        const idToken = typeof msg.idToken === "string" ? msg.idToken.trim() : "";
        if (!roomId || !idToken) {
          sendWsJson(ws, {
            type: "error",
            error: "Valid group room and authentication token are required."
          });
          return;
        }
        let authInfo;
        try {
          authInfo = await verifyAuthTokenFromString(idToken);
        } catch {
          sendWsJson(ws, {
            type: "error",
            error: "Session verification failed. Please refresh and try again."
          });
          return;
        }
        joinedRoomId = roomId;
        joinedUid = authInfo.uid;
        const { statePayload } = joinOrUpdateRoom({
          roomId,
          uid: authInfo.uid,
          email: authInfo.email,
          name: msg.name,
          avatarUrl: msg.avatarUrl,
          verified: msg.verified,
          micMuted: msg.micMuted,
          camOff: msg.camOff,
          ws
        });
        sendWsJson(ws, statePayload);
        return;
      }
      if (!joinedRoomId || !joinedUid) return;
      const room = rooms.get(joinedRoomId);
      if (!room) return;
      handleRoomActionMessage(room, joinedUid, msg);
    });
    ws.on("close", () => {
      if (joinedRoomId && joinedUid) {
        removeParticipant(joinedRoomId, joinedUid, ws);
      }
    });
    ws.on("error", () => {
      if (joinedRoomId && joinedUid) {
        removeParticipant(joinedRoomId, joinedUid, ws);
      }
    });
  });
}

// server/propfirmHandlers.ts
import nodemailer from "nodemailer";
var DEFAULT_PROPFIRM_TERMINAL_URL = "https://usyfx-teminal-2.onrender.com";
var PROP_CHALLENGE_RULES = {
  competitionName: "Usy FX Challenge",
  profitTargetPct: 10,
  phase2TargetPct: 0,
  maxDailyLossPct: 5,
  maxDrawdownPct: 10,
  minTradingDays: 3
};
var PROP_CHALLENGE_TIERS = [
  { accountSize: 5e3, label: "$5,000", priceNgn: 15e3 },
  { accountSize: 1e4, label: "$10,000", priceNgn: 25e3, badge: "Popular" },
  { accountSize: 25e3, label: "$25,000", priceNgn: 5e4 },
  { accountSize: 5e4, label: "$50,000", priceNgn: 85e3 }
];
var PAYSTACK_REF_RE2 = /^[a-zA-Z0-9._\-]{4,128}$/;
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
var OWNER_ADMIN_EMAIL2 = (process.env.ADMIN_EMAIL || "usmanwadaalamin@gmail.com").toLowerCase();
var PROPFIRM_TIMEOUT_MS = 6e4;
function cleanEnvValue(raw) {
  return (raw || "").trim().replace(/^['"]+|['"]+$/g, "").trim();
}
function isBlockedPrivateHost(hostname) {
  const lower = hostname.toLowerCase();
  if (lower === "169.254.169.254" || lower === "metadata.google.internal") {
    return true;
  }
  if (/^10\./.test(lower) || /^192\.168\./.test(lower)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(lower)) return true;
  if (/^169\.254\./.test(lower)) return true;
  if (/^0\./.test(lower)) return true;
  return false;
}
function resolvePropFirmBaseUrl() {
  const raw = cleanEnvValue(process.env.PROPFIRM_APP_URL) || DEFAULT_PROPFIRM_TERMINAL_URL;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { baseUrl: "", error: "Invalid PROPFIRM_APP_URL configured on the server." };
  }
  const host = parsed.hostname.toLowerCase();
  const isLocal = host === "localhost" || host === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(isLocal && parsed.protocol === "http:")) {
    return {
      baseUrl: "",
      error: "PROPFIRM_APP_URL must use HTTPS."
    };
  }
  if (!isLocal && isBlockedPrivateHost(host)) {
    return {
      baseUrl: "",
      error: "PROPFIRM_APP_URL points to a disallowed internal address."
    };
  }
  return { baseUrl: parsed.origin };
}
function resolvePropFirmSecret() {
  const secret = cleanEnvValue(process.env.PROPFIRM_API_SECRET);
  if (!secret) {
    return {
      secret: "",
      error: "PROPFIRM_API_SECRET is not configured on the server yet."
    };
  }
  return { secret };
}
function getTierBySize(accountSize) {
  return PROP_CHALLENGE_TIERS.find((t) => t.accountSize === accountSize) || null;
}
function sanitizeTraderName(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\r\n\t]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}
function sanitizeEmail(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\r\n\t]/g, "").trim().toLowerCase().slice(0, 254);
}
function sanitizeHeaderSafeText(raw) {
  return raw.replace(/[\r\n]+/g, " ").trim();
}
function isRetryableNetworkError(err) {
  if (!err || typeof err !== "object") return false;
  const name = err.name || "";
  const message = err.message || "";
  if (name === "TimeoutError" || name === "AbortError") return true;
  if (err instanceof TypeError) return true;
  return /fetch failed|timeout|timed out|network|econnreset|socket hang up/i.test(message);
}
async function callPropFirmProvision(payload, opts) {
  const { baseUrl, error: urlError } = resolvePropFirmBaseUrl();
  if (urlError || !baseUrl) {
    throw Object.assign(new Error(urlError || "Trading terminal URL is invalid."), {
      status: 500
    });
  }
  const { secret, error: secretError } = resolvePropFirmSecret();
  if (secretError || !secret) {
    throw Object.assign(new Error(secretError || "Trading terminal secret is missing."), {
      status: 500
    });
  }
  const endpoint = `${baseUrl}/api/propfirm/provision`;
  const fetchFn = opts?.fetchImpl || fetch;
  const timeoutMs = Math.max(1e3, opts?.timeoutMs ?? PROPFIRM_TIMEOUT_MS);
  const maxAttempts = 2;
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchFn(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-propfirm-secret": secret
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs)
      });
      if ((response.status === 502 || response.status === 503) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      const rawText = await response.text().catch(() => "");
      let data = {};
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText);
          if (parsed && typeof parsed === "object") {
            data = parsed;
          }
        } catch {
          data = {};
        }
      }
      if (!response.ok) {
        const msg = typeof data.error === "string" && data.error.trim() ? data.error.trim().slice(0, 220) : typeof data.message === "string" && data.message.trim() ? data.message.trim().slice(0, 220) : `Trading terminal returned HTTP ${response.status}.`;
        throw Object.assign(new Error(msg), {
          status: response.status >= 400 && response.status < 600 ? response.status : 502
        });
      }
      const nested = data.account && typeof data.account === "object" ? data.account : data;
      const loginId = String(
        nested.loginId ?? nested.login_id ?? data.loginId ?? data.login_id ?? ""
      ).trim();
      if (!loginId) {
        throw Object.assign(
          new Error("Trading terminal did not return a loginId."),
          { status: 502 }
        );
      }
      const alreadyProvisioned = Boolean(
        data.alreadyProvisioned ?? nested.alreadyProvisioned ?? false
      );
      const rawPassword = nested.password ?? data.password;
      const password = !alreadyProvisioned && typeof rawPassword === "string" && rawPassword.length > 0 ? rawPassword : null;
      return {
        loginId,
        password,
        alreadyProvisioned,
        accountSize: Number(nested.accountSize ?? data.accountSize ?? payload.accountSize) || payload.accountSize
      };
    } catch (err) {
      if (attempt < maxAttempts && isRetryableNetworkError(err)) {
        await new Promise((r) => setTimeout(r, 1500));
        lastError = err instanceof Error ? err : new Error("Terminal timeout");
        continue;
      }
      if (isRetryableNetworkError(err)) {
        throw Object.assign(
          new Error(
            "Trading terminal took too long to wake up. Please wait a moment and click Retry with the same payment reference."
          ),
          { status: 504 }
        );
      }
      throw err;
    }
  }
  throw Object.assign(
    lastError || new Error("Unable to reach the trading terminal."),
    { status: 502 }
  );
}
function escapeHtml(input) {
  return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function parseSenderAddress(rawFrom) {
  const cleaned = sanitizeHeaderSafeText(rawFrom);
  const angleMatch = cleaned.match(/^(.+?)\s*<([^>]+)>$/);
  if (angleMatch) {
    return {
      name: angleMatch[1].replace(/^["']|["']$/g, "").trim() || "Usy FX Academy",
      email: angleMatch[2].trim()
    };
  }
  return { name: "Usy FX Academy", email: cleaned };
}
function getConfiguredEmailProvider() {
  if (cleanEnvValue(process.env.EMAIL_WEBHOOK_URL)) return "webhook";
  if (cleanEnvValue(process.env.BREVO_API_KEY)) return "brevo";
  if (cleanEnvValue(process.env.RESEND_API_KEY)) return "resend";
  if (cleanEnvValue(process.env.SMTP_HOST) && cleanEnvValue(process.env.SMTP_USER) && cleanEnvValue(process.env.SMTP_PASS)) {
    return "smtp";
  }
  return null;
}
async function sendEmailViaConfiguredProviders(params) {
  const safeTo = sanitizeHeaderSafeText(params.to);
  if (!safeTo || !EMAIL_RE.test(safeTo)) {
    return { sent: false, provider: null, error: "Invalid recipient email address." };
  }
  const errors = [];
  const webhookUrlRaw = cleanEnvValue(process.env.EMAIL_WEBHOOK_URL);
  if (webhookUrlRaw) {
    try {
      const parsedWebhook = new URL(webhookUrlRaw);
      const allowedHost = parsedWebhook.hostname.toLowerCase() === "script.google.com";
      if (parsedWebhook.protocol !== "https:" || !allowedHost) {
        errors.push("EMAIL_WEBHOOK_URL must be an https://script.google.com/... Web App URL.");
      } else {
        const res = await fetch(parsedWebhook.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to: safeTo,
            subject: sanitizeHeaderSafeText(params.subject),
            text: params.textContent,
            html: params.htmlContent
          }),
          redirect: "follow",
          signal: AbortSignal.timeout(15e3)
        });
        const respText = await res.text().catch(() => "");
        if (res.ok && !/error|exception|unauthorized/i.test(respText.slice(0, 120))) {
          return { sent: true, provider: "webhook" };
        }
        const msg = `Gmail Webhook HTTP ${res.status}: ${respText.slice(0, 180)}`;
        console.warn(msg);
        errors.push(msg);
      }
    } catch (err) {
      const msg = `Gmail Webhook error: ${err instanceof Error ? err.message : String(err)}`;
      console.warn(msg);
      errors.push(msg);
    }
  }
  const brevoKey = cleanEnvValue(process.env.BREVO_API_KEY);
  if (brevoKey) {
    const rawFrom = cleanEnvValue(process.env.EMAIL_FROM) || cleanEnvValue(process.env.BREVO_FROM) || cleanEnvValue(process.env.SMTP_FROM) || OWNER_ADMIN_EMAIL2;
    const sender = parseSenderAddress(rawFrom);
    if (!EMAIL_RE.test(sender.email)) {
      errors.push("Brevo EMAIL_FROM is not a valid email address.");
    } else if (!brevoKey.startsWith("xkeysib-")) {
      errors.push(
        'BREVO_API_KEY does not start with "xkeysib-". Copy the full API Key from Brevo -> SMTP & API -> API Keys (not an SMTP key or secret ID).'
      );
    } else {
      try {
        const res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            accept: "application/json",
            "api-key": brevoKey,
            "content-type": "application/json"
          },
          body: JSON.stringify({
            sender: { name: sender.name, email: sender.email },
            to: [{ email: safeTo, name: sanitizeHeaderSafeText(params.toName || "Trader") }],
            subject: sanitizeHeaderSafeText(params.subject),
            textContent: params.textContent,
            htmlContent: params.htmlContent
          }),
          signal: AbortSignal.timeout(12e3)
        });
        if (res.ok) return { sent: true, provider: "brevo" };
        const errBody = await res.text().catch(() => "");
        const msg = `Brevo HTTP ${res.status}: ${errBody.slice(0, 220)}`;
        console.warn("Brevo email API failed:", msg);
        errors.push(msg);
      } catch (err) {
        const msg = `Brevo network error: ${err instanceof Error ? err.message : String(err)}`;
        console.warn(msg);
        errors.push(msg);
      }
    }
  }
  const resendKey = cleanEnvValue(process.env.RESEND_API_KEY);
  if (resendKey) {
    const from = sanitizeHeaderSafeText(
      cleanEnvValue(process.env.EMAIL_FROM) || cleanEnvValue(process.env.RESEND_FROM) || cleanEnvValue(process.env.SMTP_FROM) || "Usy FX Academy <onboarding@resend.dev>"
    );
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from,
          to: [safeTo],
          subject: sanitizeHeaderSafeText(params.subject),
          text: params.textContent,
          html: params.htmlContent
        }),
        signal: AbortSignal.timeout(12e3)
      });
      if (res.ok) return { sent: true, provider: "resend" };
      const errBody = await res.text().catch(() => "");
      const msg = `Resend HTTP ${res.status}: ${errBody.slice(0, 220)}`;
      console.warn("Resend email API failed:", msg);
      errors.push(msg);
    } catch (err) {
      const msg = `Resend network error: ${err instanceof Error ? err.message : String(err)}`;
      console.warn(msg);
      errors.push(msg);
    }
  }
  const host = cleanEnvValue(process.env.SMTP_HOST);
  const user = cleanEnvValue(process.env.SMTP_USER);
  const pass = cleanEnvValue(process.env.SMTP_PASS);
  if (host && user && pass && !brevoKey && !resendKey) {
    const portNum = Number(cleanEnvValue(process.env.SMTP_PORT) || "587");
    const port = Number.isFinite(portNum) && portNum > 0 && portNum <= 65535 ? portNum : 587;
    const from = sanitizeHeaderSafeText(
      cleanEnvValue(process.env.SMTP_FROM) || cleanEnvValue(process.env.EMAIL_FROM) || user
    );
    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
        connectionTimeout: 8e3,
        greetingTimeout: 8e3,
        socketTimeout: 1e4
      });
      await transporter.sendMail({
        from,
        to: safeTo,
        subject: sanitizeHeaderSafeText(params.subject),
        text: params.textContent,
        html: params.htmlContent
      });
      return { sent: true, provider: "smtp" };
    } catch (err) {
      const msg = `SMTP error (note: Render Free Tier blocks ports 25/465/587): ${err instanceof Error ? err.message : String(err)}`;
      console.warn(msg);
      errors.push(msg);
    }
  }
  return {
    sent: false,
    provider: getConfiguredEmailProvider(),
    error: errors.join(" | ") || "No email provider configured (set BREVO_API_KEY or RESEND_API_KEY)."
  };
}
async function trySendPropCredentialsEmail(params) {
  if (!params.password) {
    return { sent: false, provider: getConfiguredEmailProvider() };
  }
  const formattedSize = `$${params.accountSize.toLocaleString("en-US")}`;
  const safeName = escapeHtml(params.traderName || "Trader");
  const safeLogin = escapeHtml(params.loginId);
  const safePass = escapeHtml(params.password);
  const safeRef = escapeHtml(params.paymentReference);
  const safeUrl = escapeHtml(params.terminalUrl);
  const subject = `Your Usy FX Challenge Account (${formattedSize})`;
  const textContent = [
    `Hello ${params.traderName || "Trader"},`,
    "",
    `Your ${formattedSize} Usy FX Challenge trading account is ready.`,
    "",
    `Login ID: ${params.loginId}`,
    `One-Time Password: ${params.password}`,
    `Payment Reference: ${params.paymentReference}`,
    `Trading Terminal: ${params.terminalUrl}`,
    "",
    "Rules: 10% Profit Target | 5% Daily Loss Limit | 10% Max Drawdown | 3 Min Trading Days.",
    "Please save your password securely. This is an educational fixed-prize trading competition."
  ].join("\n");
  const htmlContent = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a;">
      <h2 style="margin:0 0 12px;font-size:20px;">Your Usy FX Challenge Account</h2>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.5;">Hello ${safeName}, your <strong>${escapeHtml(formattedSize)}</strong> competition account has been created.</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:0 0 16px;font-family:ui-monospace,SFMono-Regular,monospace;font-size:14px;">
        <div style="margin-bottom:8px;"><strong>Login ID:</strong> ${safeLogin}</div>
        <div style="margin-bottom:8px;"><strong>Password:</strong> ${safePass}</div>
        <div style="font-size:12px;color:#475569;"><strong>Reference:</strong> ${safeRef}</div>
      </div>
      <p style="margin:0 0 16px;">
        <a href="${safeUrl}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:700;font-size:14px;">Open Trading Terminal</a>
      </p>
      <p style="margin:0;font-size:12px;color:#64748b;line-height:1.5;">
        Rules: 10% Profit Target &middot; 5% Daily Loss Limit &middot; 10% Max Drawdown &middot; 3 Min Trading Days.<br/>
        Educational fixed-prize trading competition. Please store your password safely.
      </p>
    </div>
  `;
  return sendEmailViaConfiguredProviders({
    to: params.to,
    toName: params.traderName || "Trader",
    subject,
    textContent,
    htmlContent
  });
}
async function verifyAdminCaller(req) {
  const user = await verifyFirebaseBearerUser(req);
  if (user.emailVerified && user.email.toLowerCase() === OWNER_ADMIN_EMAIL2) {
    return { uid: user.uid, email: user.email, idToken: user.idToken };
  }
  const { projectId, firestoreDatabaseId } = getFirebaseAppletConfig();
  if (projectId) {
    try {
      const dbSegment = encodeURIComponent(firestoreDatabaseId || "(default)");
      const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${dbSegment}/documents/users/${encodeURIComponent(user.uid)}`;
      const docRes = await fetch(docUrl, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${user.idToken}`
        },
        signal: AbortSignal.timeout(8e3)
      });
      if (docRes.ok) {
        const docData = await docRes.json().catch(() => ({}));
        if (docData.fields?.role?.stringValue === "admin") {
          return { uid: user.uid, email: user.email, idToken: user.idToken };
        }
      }
    } catch {
    }
  }
  throw Object.assign(new Error("Admin access required."), { status: 403 });
}
async function verifyPaystackTransactionServerSide(params) {
  const { secretKey, error: keyError } = resolvePaystackSecretKey();
  if (keyError || !secretKey) {
    throw Object.assign(
      new Error(keyError || "Paystack secret key is not configured on the server."),
      { status: 500 }
    );
  }
  const verifyUrl = `https://api.paystack.co/transaction/verify/${encodeURIComponent(params.reference)}`;
  const verifyRes = await fetch(verifyUrl, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json"
    },
    signal: AbortSignal.timeout(15e3)
  });
  const payload = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok || !payload.status || !payload.data) {
    throw Object.assign(
      new Error(payload.message || "Could not verify Paystack payment reference."),
      { status: 400 }
    );
  }
  if (payload.data.status !== "success") {
    throw Object.assign(
      new Error(`Payment is not completed yet (status: ${String(payload.data.status || "unknown")}).`),
      { status: 400 }
    );
  }
  if ((payload.data.currency || "").toUpperCase() !== "NGN") {
    throw Object.assign(new Error("Payment currency must be NGN."), { status: 400 });
  }
  const paidKobo = Number(payload.data.amount || 0);
  const expectedKobo = Math.round(params.expectedAmountNgn) * 100;
  if (!Number.isFinite(paidKobo) || paidKobo < expectedKobo) {
    throw Object.assign(
      new Error(
        `Verified payment amount (\u20A6${Math.round(paidKobo / 100).toLocaleString("en-NG")}) is less than required tier price (\u20A6${params.expectedAmountNgn.toLocaleString("en-NG")}).`
      ),
      { status: 400 }
    );
  }
  return {
    amountNgn: Math.round(paidKobo / 100),
    email: typeof payload.data.customer?.email === "string" ? payload.data.customer.email.toLowerCase() : ""
  };
}
async function handlePropFirmTiers(req, res) {
  if ((req.method || "GET").toUpperCase() !== "GET") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }
  const { baseUrl } = resolvePropFirmBaseUrl();
  sendJson(res, 200, {
    ok: true,
    tiers: PROP_CHALLENGE_TIERS,
    rules: PROP_CHALLENGE_RULES,
    terminalUrl: baseUrl || DEFAULT_PROPFIRM_TERMINAL_URL,
    configured: Boolean(cleanEnvValue(process.env.PROPFIRM_API_SECRET)),
    emailConfigured: Boolean(getConfiguredEmailProvider())
  });
}
async function handlePropFirmPurchase(req, res) {
  if ((req.method || "POST").toUpperCase() !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }
  try {
    await verifyFirebaseBearerUser(req);
  } catch (err) {
    const status = err?.status || 401;
    sendJson(res, status, {
      error: err instanceof Error ? err.message : "Authentication required."
    });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: "Invalid JSON request body." });
    return;
  }
  const paymentReference = String(body.paymentReference ?? body.reference ?? "").trim();
  if (!PAYSTACK_REF_RE2.test(paymentReference)) {
    sendJson(res, 400, { error: "Valid Paystack payment reference is required." });
    return;
  }
  const requestedSize = Math.round(Number(body.accountSize));
  const tier = getTierBySize(requestedSize);
  if (!tier) {
    sendJson(res, 400, {
      error: "Invalid account tier. Allowed sizes are $5,000, $10,000, $25,000, and $50,000."
    });
    return;
  }
  const traderName = sanitizeTraderName(body.traderName);
  if (traderName.length < 2) {
    sendJson(res, 400, { error: "Please enter your full name (at least 2 characters)." });
    return;
  }
  const traderEmail = sanitizeEmail(body.traderEmail);
  if (!EMAIL_RE.test(traderEmail)) {
    sendJson(res, 400, { error: "Please enter a valid email address." });
    return;
  }
  let verifiedPayment;
  try {
    verifiedPayment = await verifyPaystackTransactionServerSide({
      reference: paymentReference,
      expectedAmountNgn: tier.priceNgn
    });
  } catch (err) {
    const status = err?.status || 400;
    sendJson(res, status, {
      error: err instanceof Error ? err.message : "Paystack verification failed."
    });
    return;
  }
  const { baseUrl } = resolvePropFirmBaseUrl();
  const terminalUrl = baseUrl || DEFAULT_PROPFIRM_TERMINAL_URL;
  let provision;
  try {
    provision = await callPropFirmProvision({
      accountSize: tier.accountSize,
      traderName,
      traderEmail,
      competitionName: PROP_CHALLENGE_RULES.competitionName,
      paymentReference,
      profitTargetPct: PROP_CHALLENGE_RULES.profitTargetPct,
      phase2TargetPct: PROP_CHALLENGE_RULES.phase2TargetPct,
      maxDailyLossPct: PROP_CHALLENGE_RULES.maxDailyLossPct,
      maxDrawdownPct: PROP_CHALLENGE_RULES.maxDrawdownPct,
      minTradingDays: PROP_CHALLENGE_RULES.minTradingDays
    });
  } catch (err) {
    const status = err?.status || 502;
    sendJson(res, status, {
      error: err instanceof Error ? err.message : "Failed to provision trading competition account.",
      paymentReference
    });
    return;
  }
  const emailResult = !provision.alreadyProvisioned && provision.password ? await trySendPropCredentialsEmail({
    to: traderEmail,
    traderName,
    loginId: provision.loginId,
    password: provision.password,
    accountSize: provision.accountSize,
    paymentReference,
    terminalUrl
  }) : { sent: false, provider: getConfiguredEmailProvider() };
  sendJson(res, 200, {
    ok: true,
    loginId: provision.loginId,
    password: provision.password,
    alreadyProvisioned: provision.alreadyProvisioned,
    accountSize: provision.accountSize,
    traderName,
    traderEmail,
    paymentReference,
    amountNgn: verifiedPayment.amountNgn,
    terminalUrl,
    emailed: emailResult.sent,
    emailProvider: emailResult.provider,
    emailError: emailResult.error,
    status: "success"
  });
}
async function handlePropFirmAdminIssue(req, res) {
  if ((req.method || "POST").toUpperCase() !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }
  try {
    await verifyAdminCaller(req);
  } catch (err) {
    const status = err?.status || 403;
    sendJson(res, status, {
      error: err instanceof Error ? err.message : "Admin access required."
    });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: "Invalid JSON request body." });
    return;
  }
  const accountSize = Math.round(Number(body.accountSize));
  if (!Number.isFinite(accountSize) || accountSize < 1e3 || accountSize > 5e5) {
    sendJson(res, 400, {
      error: "Account size must be between $1,000 and $500,000."
    });
    return;
  }
  const traderName = sanitizeTraderName(body.traderName);
  if (traderName.length < 2) {
    sendJson(res, 400, { error: "Trader name is required (at least 2 characters)." });
    return;
  }
  const traderEmail = sanitizeEmail(body.traderEmail);
  if (!EMAIL_RE.test(traderEmail)) {
    sendJson(res, 400, { error: "Valid trader email is required." });
    return;
  }
  const rawRef = String(body.paymentReference ?? "").trim();
  const paymentReference = rawRef ? rawRef.replace(/[^a-zA-Z0-9._\-]/g, "_").slice(0, 128) : `BANK_${Date.now()}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  if (paymentReference.length < 4) {
    sendJson(res, 400, { error: "Payment reference must be at least 4 characters." });
    return;
  }
  const tier = getTierBySize(accountSize);
  const rawAmount = Number(body.amountNgn);
  const amountNgn = Number.isFinite(rawAmount) && rawAmount >= 0 && rawAmount <= 1e8 ? Math.round(rawAmount) : tier?.priceNgn ?? 0;
  const { baseUrl } = resolvePropFirmBaseUrl();
  const terminalUrl = baseUrl || DEFAULT_PROPFIRM_TERMINAL_URL;
  let provision;
  try {
    provision = await callPropFirmProvision({
      accountSize,
      traderName,
      traderEmail,
      competitionName: PROP_CHALLENGE_RULES.competitionName,
      paymentReference,
      profitTargetPct: PROP_CHALLENGE_RULES.profitTargetPct,
      phase2TargetPct: PROP_CHALLENGE_RULES.phase2TargetPct,
      maxDailyLossPct: PROP_CHALLENGE_RULES.maxDailyLossPct,
      maxDrawdownPct: PROP_CHALLENGE_RULES.maxDrawdownPct,
      minTradingDays: PROP_CHALLENGE_RULES.minTradingDays
    });
  } catch (err) {
    const status = err?.status || 502;
    sendJson(res, status, {
      error: err instanceof Error ? err.message : "Failed to provision account on trading terminal.",
      paymentReference
    });
    return;
  }
  const emailResult = !provision.alreadyProvisioned && provision.password ? await trySendPropCredentialsEmail({
    to: traderEmail,
    traderName,
    loginId: provision.loginId,
    password: provision.password,
    accountSize: provision.accountSize,
    paymentReference,
    terminalUrl
  }) : { sent: false, provider: getConfiguredEmailProvider() };
  sendJson(res, 200, {
    ok: true,
    loginId: provision.loginId,
    password: provision.password,
    alreadyProvisioned: provision.alreadyProvisioned,
    accountSize: provision.accountSize,
    traderName,
    traderEmail,
    paymentReference,
    amountNgn,
    terminalUrl,
    emailed: emailResult.sent,
    emailProvider: emailResult.provider,
    emailError: emailResult.error,
    status: "success"
  });
}
async function handlePropFirmTestEmail(req, res) {
  if ((req.method || "POST").toUpperCase() !== "POST") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }
  let adminUser;
  try {
    adminUser = await verifyAdminCaller(req);
  } catch (err) {
    const status = err?.status || 403;
    sendJson(res, status, {
      error: err instanceof Error ? err.message : "Admin access required."
    });
    return;
  }
  let body = {};
  try {
    body = await readJsonBody(req) || {};
  } catch {
    body = {};
  }
  const recipient = sanitizeEmail(body.to || adminUser.email);
  if (!EMAIL_RE.test(recipient)) {
    sendJson(res, 400, { error: "Please provide a valid recipient email address." });
    return;
  }
  const result = await sendEmailViaConfiguredProviders({
    to: recipient,
    toName: "USY FX Admin",
    subject: "Usy FX Challenge Email Test",
    textContent: `Your Usy FX Challenge email integration (${getConfiguredEmailProvider() || "none"}) is working properly!`,
    htmlContent: `<div style="font-family:system-ui,sans-serif;padding:20px;color:#0f172a;"><h2>Email Test Successful</h2><p>Your Usy FX Challenge email integration is working properly via <strong>${escapeHtml(getConfiguredEmailProvider() || "unknown")}</strong>.</p></div>`
  });
  if (!result.sent) {
    sendJson(res, 502, {
      ok: false,
      provider: result.provider,
      error: result.error || "Failed to send test email."
    });
    return;
  }
  sendJson(res, 200, {
    ok: true,
    provider: result.provider,
    to: recipient
  });
}
async function handlePropFirmRouter(req, res) {
  const rawUrl = String(req.url || "/api/propfirm");
  let pathname = "";
  let sub = "";
  try {
    const parsed = new URL(rawUrl, "http://localhost");
    pathname = parsed.pathname;
    sub = (parsed.searchParams.get("sub") || "").replace(/^\/+|\/+$/g, "");
  } catch {
    pathname = rawUrl;
  }
  const normalizedSub = sub.toLowerCase();
  if (normalizedSub === "tiers" || pathname.endsWith("/api/propfirm/tiers")) {
    await handlePropFirmTiers(req, res);
    return;
  }
  if (normalizedSub === "test-email" || pathname.endsWith("/api/propfirm/test-email")) {
    await handlePropFirmTestEmail(req, res);
    return;
  }
  if (normalizedSub === "admin-issue" || pathname.endsWith("/api/propfirm/admin-issue")) {
    await handlePropFirmAdminIssue(req, res);
    return;
  }
  if (normalizedSub === "provision" || pathname.endsWith("/api/propfirm/provision") || pathname.endsWith("/api/propfirm")) {
    await handlePropFirmPurchase(req, res);
    return;
  }
  sendJson(res, 404, { error: "Prop firm API endpoint not found." });
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname2 = path3.dirname(__filename);
function resolvePort() {
  const portFlagIdx = process.argv.indexOf("--port");
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  if (Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort) {
    return envPort;
  }
  const defaultPort = Number(process.env.DEFAULT_APP_PORT);
  if (Number.isFinite(defaultPort) && defaultPort > 0) return defaultPort;
  return 3e3;
}
var PORT = resolvePort();
async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "4mb" }));
  app.get("/api/health", (_req, res) => {
    res.status(200).json({ ok: true, service: "usy-fx" });
  });
  app.get("/api/public-config", handlePublicConfig);
  app.post("/api/verify-email-domain", handleVerifyEmailDomain);
  app.post("/api/think", (req, res) => {
    const op = typeof req.query?.op === "string" ? req.query.op : "";
    if (op === "translate") return handleTranslate(req, res);
    if (op === "transcribe") return handleTranscribe(req, res);
    if (op === "summarize-chat") return handleSummarizeChat(req, res);
    if (op === "analyze-chart") return handleAnalyzeChart(req, res);
    return handleThink(req, res);
  });
  app.post("/api/analyze-chart", handleAnalyzeChart);
  app.post("/api/verify-receipt", handleVerifyReceipt);
  app.all("/api/verify-paystack", handleVerifyPaystack);
  app.get("/api/paystack-subaccount", handlePaystackSubaccount);
  app.post("/api/paystack-subaccount", handlePaystackSubaccount);
  app.post("/api/paystack-payout", handlePaystackPayout);
  app.all("/api/data-plans", handleDataPlans);
  app.all("/api/buy-data", (req, res) => {
    if ((req.method || "GET").toUpperCase() === "GET") {
      return handleDataPlans(req, res);
    }
    return handleBuyData(req, res);
  });
  app.post("/api/translate", handleTranslate);
  app.post("/api/transcribe", handleTranscribe);
  app.post("/api/summarize-chat", handleSummarizeChat);
  app.post("/api/shorten-link", handleShortenLink);
  app.get("/api/youtube", handleYouTube);
  app.all("/api/bills", handleBills);
  app.all("/api/pro-ai", handleProAi);
  app.all("/api/market-pulse", handleMarketPulse);
  app.all("/api/growth", handleGrowthHub);
  app.all("/api/growth/*", handleGrowthHub);
  app.all("/api/spaces", handleAudioSpaces);
  app.all("/api/spaces/*", handleAudioSpaces);
  app.get("/api/group-meet/status", handleGroupMeetStatus);
  app.all("/api/group-meet/action", handleGroupMeetHttp);
  app.all("/api/group-meet/poll", handleGroupMeetHttp);
  app.get("/api/propfirm/tiers", handlePropFirmTiers);
  app.post("/api/propfirm/provision", handlePropFirmPurchase);
  app.post("/api/propfirm/admin-issue", handlePropFirmAdminIssue);
  app.post("/api/propfirm/test-email", handlePropFirmTestEmail);
  app.all("/api/propfirm/*", handlePropFirmRouter);
  app.all("/api/v1", handleDeveloperApi);
  app.all("/api/v1/*", handleDeveloperApi);
  app.all("/api/*", (req, res) => {
    res.status(404).json({ error: `API endpoint not found (${req.method} ${req.path}).` });
  });
  app.get("/.well-known/assetlinks.json", (_req, res) => {
    const candidates = [
      path3.resolve(__dirname2, "dist", ".well-known", "assetlinks.json"),
      path3.resolve(__dirname2, "public", ".well-known", "assetlinks.json")
    ];
    for (const assetLinksPath of candidates) {
      if (fs3.existsSync(assetLinksPath)) {
        res.setHeader("Cache-Control", "public, max-age=300");
        res.type("application/json; charset=utf-8").sendFile(assetLinksPath);
        return;
      }
    }
    res.status(404).json({ error: "assetlinks.json not found." });
  });
  const distPath = path3.resolve(__dirname2, "dist");
  const isProduction = process.env.NODE_ENV === "production" || process.env.NODE_ENV !== "development" && (Boolean(process.env.K_SERVICE) || Boolean(process.env.RENDER) || fs3.existsSync(distPath));
  if (!isProduction) {
    app.get("/sw.js", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.type("application/javascript; charset=utf-8").send(
        `self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {}
    try {
      await self.registration.unregister();
    } catch {}
    try {
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const client of clients) {
        client.navigate(client.url);
      }
    } catch {}
  })());
});`
      );
    });
    app.get(/\/assets\/.*\.(?:js|mjs|css|map)$/i, (_req, res) => {
      res.status(404).type("text/plain; charset=utf-8").send("Bundle asset not found in dev server.");
    });
    let viteMiddleware = null;
    const viteReady = import("vite").then(
      ({ createServer: createViteServer }) => createViteServer({
        server: { middlewareMode: true },
        appType: "spa"
      })
    ).then((vite) => {
      viteMiddleware = vite.middlewares;
      return vite;
    });
    viteReady.catch((err) => {
      console.error("Failed to initialize Vite middleware:", err);
    });
    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          await viteReady;
        }
        if (viteMiddleware) {
          viteMiddleware(req, res, next);
          return;
        }
        next();
      } catch (err) {
        next(err);
      }
    });
  } else {
    if (fs3.existsSync(distPath)) {
      app.get("/sw.js", (_req, res, next) => {
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        next();
      });
      app.get("/manifest.json", (_req, res, next) => {
        res.setHeader("Cache-Control", "no-cache");
        next();
      });
      app.use(express.static(distPath, { dotfiles: "allow" }));
      app.get(/\/assets\/.*\.(?:js|mjs|css|map)$/i, (_req, res) => {
        res.status(404).type("text/plain; charset=utf-8").send("Bundle asset not found.");
      });
      app.get("*", (_req, res) => {
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(path3.join(distPath, "index.html"));
      });
    }
  }
  const httpServer = app.listen(PORT, "0.0.0.0", () => {
    console.log(`USY FX server listening on http://0.0.0.0:${PORT}`);
  });
  attachGroupMeetServer(httpServer);
}
startServer().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
