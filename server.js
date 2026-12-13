// server.ts
import "dotenv/config";
import express from "express";
import fs2 from "fs";
import path2 from "path";
import { fileURLToPath } from "url";

// server/apiHandlers.ts
import crypto from "crypto";
import dns from "dns/promises";
import fs from "fs";
import path from "path";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
var MAX_BODY_BYTES = 2 * 1024 * 1024;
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
    let usedModel = "gemini-2.5-flash";
    let lastErr;
    const candidateModels = [
      "gemini-2.5-flash",
      "gemini-4-hydrogen",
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
  if (process.env.APP_URL) {
    try {
      const parsedApp = new URL(process.env.APP_URL);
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
  const { secretKey, error: keyError } = resolvePaystackSecretKey();
  if (action === "status") {
    const keyMode = secretKey.startsWith("sk_live_") ? "live" : secretKey.startsWith("sk_test_") ? "test" : "unconfigured";
    sendJson(res, 200, {
      secretKeyConfigured: Boolean(secretKey),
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
  if (typeof __dirname === "string" && __dirname) {
    candidatePaths.unshift(path.resolve(__dirname, "..", "firebase-applet-config.json"));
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
    const bsTimeoutMs = process.env.VERCEL === "1" ? 8e3 : 12e3;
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
    const vtTimeoutMs = process.env.VERCEL === "1" ? 7500 : 11e3;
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
  const catalogTimeoutMs = process.env.VERCEL === "1" ? 8500 : 25e3;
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
          process.env.VERCEL === "1" ? 8e3 : 1e4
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
          process.env.VERCEL === "1" ? 7500 : 9e3,
          vtpass
        );
        selectedPlan = vtCatalog.plans.find(
          (p) => p.planId === planId && p.networkId === networkId
        );
      } catch {
      }
    }
    if (!selectedPlan && smePlugKey && !planId.startsWith("vt_") && !planId.startsWith("bs_")) {
      const lookupTimeoutMs = process.env.VERCEL === "1" ? 7e3 : 22e3;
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

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname2 = path2.dirname(__filename);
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
  app.use(express.json({ limit: "2mb" }));
  app.get("/api/health", (_req, res) => {
    res.status(200).json({ ok: true, service: "usy-fx" });
  });
  app.post("/api/verify-email-domain", handleVerifyEmailDomain);
  app.post("/api/think", (req, res) => {
    const op = typeof req.query?.op === "string" ? req.query.op : "";
    if (op === "translate") return handleTranslate(req, res);
    if (op === "transcribe") return handleTranscribe(req, res);
    if (op === "summarize-chat") return handleSummarizeChat(req, res);
    return handleThink(req, res);
  });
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
  app.post("/api/pro-ai", handleProAi);
  app.all("/api/*", (req, res) => {
    res.status(404).json({ error: `API endpoint not found (${req.method} ${req.path}).` });
  });
  app.get("/.well-known/assetlinks.json", (_req, res) => {
    const candidates = [
      path2.resolve(__dirname2, "dist", ".well-known", "assetlinks.json"),
      path2.resolve(__dirname2, "public", ".well-known", "assetlinks.json")
    ];
    for (const assetLinksPath of candidates) {
      if (fs2.existsSync(assetLinksPath)) {
        res.setHeader("Cache-Control", "public, max-age=300");
        res.type("application/json; charset=utf-8").sendFile(assetLinksPath);
        return;
      }
    }
    res.status(404).json({ error: "assetlinks.json not found." });
  });
  const isProduction = process.env.NODE_ENV === "production" || Boolean(process.env.K_SERVICE);
  if (!isProduction) {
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
    const distPath = path2.resolve(__dirname2, "dist");
    if (fs2.existsSync(distPath)) {
      app.get("/sw.js", (_req, res, next) => {
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        next();
      });
      app.get("/manifest.json", (_req, res, next) => {
        res.setHeader("Cache-Control", "no-cache");
        next();
      });
      app.use(express.static(distPath, { dotfiles: "allow" }));
      app.get("*", (_req, res) => {
        res.sendFile(path2.join(distPath, "index.html"));
      });
    }
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`USY FX server listening on http://0.0.0.0:${PORT}`);
  });
}
startServer().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
