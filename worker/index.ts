/// <reference path="../.cloudflare/types/index.d.ts" />

import {
  CATALOG_RULE_MAP,
  DELIVERY_SLOTS,
  MAX_BOUQUET_PICKS,
  PRESETS_BY_ID,
  PRESETS_VI,
  VALID_FLOWER_KEYS,
  VALID_HOLDERS,
  VALID_RIBBONS,
  calculatePricingFromKeys,
  isSlotAvailableForDate,
  vnd,
  type OrderItemSpec,
} from "../src/data/sharedCatalog";

export interface WorkerEnv extends Env {
  ASSETS?: Fetcher;
  GROQ_API_KEY?: string;
  SHOP_NOTIFY_EMAIL?: string;
}

interface SessionUser {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  exp: number;
}

interface AiRecommendRequest {
  occasion?: string;
  flowerType?: string;
  color?: string;
  budget?: string;
  note?: string;
}

interface OrderItemInput {
  id: string;
  name: string;
  qty: number;
  unitPriceVnd: number;
  summary?: string;
  orderSpec?: OrderItemSpec;
}

interface CreateOrderRequest {
  customerName?: string;
  customerEmail?: string;
  phone?: string;
  address?: string;
  deliveryDate?: string;
  deliverySlot?: string;
  giftNote?: string;
  items?: OrderItemInput[];
}

const SESSION_COOKIE = "en_session";
const OAUTH_STATE_COOKIE = "en_oauth_state";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const GROQ_MODEL = "openai/gpt-oss-120b";
const GEMINI_MODEL = "gemini-3.8-flash";

function logEvent(level: "info" | "warn" | "error", event: string, data?: Record<string, unknown>) {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      level,
      event,
      ...data,
    }),
  );
}

function jsonResponse(data: unknown, status = 200, headers?: HeadersInit): Response {
  const out = new Headers(headers);
  out.set("Content-Type", "application/json; charset=utf-8");
  out.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: out });
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      map[key] = decodeURIComponent(val);
    } catch {
      map[key] = val;
    }
  }
  return map;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(str: string): Uint8Array {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function getSigningSecret(env: WorkerEnv): string {
  return (
    env.SESSION_SECRET ||
    env.GOOGLE_CLIENT_SECRET ||
    "en-floral-local-dev-session-secret-change-in-prod"
  );
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signToken(payload: object, secret: string): Promise<string> {
  const body = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return `${body}.${base64UrlEncode(new Uint8Array(sig))}`;
}

async function verifyToken<T>(token: string | undefined, secret: string): Promise<T | null> {
  if (!token || !token.includes(".")) return null;
  const [body, sigB64] = token.split(".", 2);
  if (!body || !sigB64) return null;
  try {
    const key = await importHmacKey(secret);
    const sig = base64UrlDecode(sigB64);
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      sig,
      new TextEncoder().encode(body),
    );
    if (!ok) return null;
    const parsed = JSON.parse(new TextDecoder().decode(base64UrlDecode(body))) as T;
    return parsed;
  } catch {
    return null;
  }
}

function buildCookie(
  name: string,
  value: string,
  reqUrl: URL,
  maxAgeSeconds: number,
): string {
  const isHttps = reqUrl.protocol === "https:";
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

async function getSessionUser(request: Request, env: WorkerEnv): Promise<SessionUser | null> {
  const cookies = parseCookies(request.headers.get("Cookie"));
  const user = await verifyToken<SessionUser>(
    cookies[SESSION_COOKIE],
    getSigningSecret(env),
  );
  if (!user || typeof user.email !== "string" || user.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  return user;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildFallbackRecommendation(input: AiRecommendRequest) {
  const occasion = input.occasion || "Sinh nhật";
  const flowerType = input.flowerType || "Mix nhiều loại";
  const color = input.color || "Hồng pastel";
  const budget = input.budget || "300.000đ – 500.000đ";

  const colorMap: Record<string, { holder: string; ribbon: string; picks: string[]; presetId: string }> = {
    "Đỏ": {
      holder: "wrap_charcoal",
      ribbon: "ribbon_wine",
      presetId: "do-ruou-quyen-ru",
      picks: [
        "rose:red",
        "rose:red",
        "rose:red",
        "dahlia:burgundy",
        "ranunculus:red",
        "tulip:red",
        "hypericum:red",
        "skimmia:red",
        "eucalyptus:green",
      ],
    },
    "Trắng": {
      holder: "wrap_ivory",
      ribbon: "ribbon_cream",
      presetId: "trang-nga-thanh-lich",
      picks: [
        "hydrangea:white",
        "peony:white",
        "rose:white",
        "rose:white",
        "ranunculus:white",
        "calla:white",
        "lisianthus:white",
        "gypsophila:white",
        "olive:green",
      ],
    },
    "Vàng / Cam": {
      holder: "wrap_kraft",
      ribbon: "ribbon_gold",
      presetId: "nang-ha-ruc-ro",
      picks: [
        "sunflower:yellow",
        "sunflower:yellow",
        "rose:peach",
        "ranunculus:orange",
        "tulip:yellow",
        "freesia:yellow",
        "craspedia:yellow",
        "eucalyptus:green",
      ],
    },
    "Tím": {
      holder: "wrap_lilac",
      ribbon: "ribbon_rose",
      presetId: "sac-tim-mong-mo",
      picks: [
        "rose:lilac",
        "rose:lilac",
        "lisianthus:purple",
        "tulip:purple",
        "anemone:purple",
        "lavender:purple",
        "lavender:purple",
        "eucalyptus:green",
      ],
    },
    "Xanh pastel": {
      holder: "wrap_sage",
      ribbon: "ribbon_sage",
      presetId: "gio-xanh-binh-yen",
      picks: [
        "hydrangea:blue",
        "rose:white",
        "rose:white",
        "lisianthus:white",
        "forgetmenot:blue",
        "anemone:white",
        "eucalyptus:green",
        "olive:green",
      ],
    },
    "Nhiều màu": {
      holder: "wrap_butter",
      ribbon: "ribbon_gold",
      presetId: "nang-ha-ruc-ro",
      picks: [
        "rose:peach",
        "tulip:pink",
        "tulip:yellow",
        "ranunculus:orange",
        "anemone:purple",
        "freesia:yellow",
        "waxflower:pink",
        "eucalyptus:green",
      ],
    },
  };

  const base = colorMap[color] ?? {
    holder: "wrap_blush",
    ribbon: "ribbon_rose",
    presetId: "hong-phan-lang-man",
    picks: [
      "peony:pink",
      "gardenrose:blush",
      "rose:blush",
      "rose:pink",
      "tulip:pink",
      "tulip:pink",
      "lisianthus:white",
      "gypsophila:white",
      "eucalyptus:green",
    ],
  };

  let picks = [...base.picks];
  const typeKeywordMap: Array<[string, string]> = [
    ["Hoa hồng", "rose:blush"],
    ["Hoa tulip", "tulip:pink"],
    ["Hoa cúc", "chrysanthemum:white"],
    ["Hướng dương", "sunflower:yellow"],
    ["Cẩm tú cầu", "hydrangea:blue"],
    ["Hoa lan", "orchid:white"],
  ];
  for (const [label, key] of typeKeywordMap) {
    if (flowerType === label && !picks.includes(key)) {
      picks = [key, key, ...picks.slice(0, 6)];
    }
  }

  if (budget.includes("Dưới")) {
    picks = picks.slice(0, 5);
  } else if (budget.includes("300.000đ")) {
    picks = picks.slice(0, 7);
  } else if (budget.includes("500.000đ")) {
    picks = [...picks, ...picks.slice(0, 2)].slice(0, 11);
  } else if (budget.includes("Trên")) {
    picks = [...picks, ...picks.slice(0, 6)].slice(0, 15);
  }

  return {
    source: "fallback" as const,
    title: `Bó ${color.toLowerCase()} dành cho dịp ${occasion.toLowerCase()}`,
    explanation: `Với dịp ${occasion.toLowerCase()} và ngân sách ${budget.toLowerCase()}, ÉN gợi ý phối ${flowerType.toLowerCase()} cùng tông ${color.toLowerCase()} hài hòa và giấy gói đồng điệu để bó hoa vừa tinh tế vừa đúng ý người nhận.`,
    recommendedPresetId: base.presetId,
    customRecipe: {
      holder: base.holder,
      ribbon: base.ribbon,
      picks,
    },
  };
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function normalizeAiRecommendation(
  rawText: string,
  source: typeof GEMINI_MODEL | typeof GROQ_MODEL,
  fallback: ReturnType<typeof buildFallbackRecommendation>,
) {
  const parsed = JSON.parse(extractJsonText(rawText)) as {
    title?: string;
    explanation?: string;
    recommendedPresetId?: string;
    customRecipe?: { holder?: string; ribbon?: string; picks?: string[] };
  };

  const validSet = new Set<string>(VALID_FLOWER_KEYS);
  const usedCounts = new Map<string, number>();
  const safePicks: string[] = [];

  if (Array.isArray(parsed.customRecipe?.picks)) {
    for (const k of parsed.customRecipe.picks) {
      if (typeof k !== "string" || !validSet.has(k)) continue;
      const rule = CATALOG_RULE_MAP.get(k);
      if (!rule) continue;
      const cur = usedCounts.get(k) ?? 0;
      if (cur >= rule.stock) continue;
      usedCounts.set(k, cur + 1);
      safePicks.push(k);
      if (safePicks.length >= 16) break;
    }
  }

  const safeHolder =
    parsed.customRecipe?.holder &&
    (VALID_HOLDERS as readonly string[]).includes(parsed.customRecipe.holder)
      ? parsed.customRecipe.holder
      : fallback.customRecipe.holder;

  const rawRibbon =
    parsed.customRecipe?.ribbon &&
    (VALID_RIBBONS as readonly string[]).includes(parsed.customRecipe.ribbon)
      ? parsed.customRecipe.ribbon
      : fallback.customRecipe.ribbon;

  const safeRibbon = safeHolder.startsWith("vase_") ? "none" : rawRibbon;

  const safePresetId =
    parsed.recommendedPresetId && PRESETS_BY_ID[parsed.recommendedPresetId]
      ? parsed.recommendedPresetId
      : fallback.recommendedPresetId;

  return {
    source,
    title: parsed.title?.trim() || fallback.title,
    explanation: parsed.explanation?.trim() || fallback.explanation,
    recommendedPresetId: safePresetId,
    customRecipe: {
      holder: safeHolder,
      ribbon: safeRibbon,
      picks: safePicks.length >= 4 ? safePicks : fallback.customRecipe.picks,
    },
  };
}

async function callGeminiRecommend(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<string | null> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: "application/json",
        },
      }),
    },
  );
  if (!res.ok) {
    const errText = await res.text();
    logEvent("warn", "gemini_api_error", { status: res.status, detail: errText.slice(0, 300) });
    return null;
  }
  const payload = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return payload.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
}

async function callGroqRecommend(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<string | null> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.7,
      max_tokens: 2048,
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    logEvent("warn", "groq_api_error", { status: res.status, detail: errText.slice(0, 300) });
    return null;
  }
  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  return payload.choices?.[0]?.message?.content ?? null;
}

async function handleAiRecommend(request: Request, env: WorkerEnv): Promise<Response> {
  let body: AiRecommendRequest;
  try {
    body = (await request.json()) as AiRecommendRequest;
  } catch {
    return jsonResponse({ error: "Dữ liệu gửi lên không hợp lệ." }, 400);
  }

  const fallback = buildFallbackRecommendation(body);
  if (!env.GEMINI_API_KEY && !env.GROQ_API_KEY) {
    return jsonResponse(fallback);
  }

  const presetDescriptions = PRESETS_VI.map((p) => `${p.id} (${p.nameVi})`).join(", ");
  const systemPrompt = [
    "Bạn là chuyên gia cắm hoa nghệ thuật của tiệm hoa ÉN Floral Studio (Việt Nam).",
    "Hãy gợi ý 1 bó hoa phù hợp với yêu cầu của khách bằng tiếng Việt tự nhiên, tinh tế, gần gũi.",
    "Trong title và explanation chỉ dùng tên tiếng Việt (tuyệt đối KHÔNG viết mã kỹ thuật như wrap_blush, ribbon_rose, rose:pink hay ranunculus trong lời giải thích).",
    `Chỉ sử dụng các mã hoa hợp lệ sau trong customRecipe.picks (từ 5 đến 14 cành): ${VALID_FLOWER_KEYS.join(", ")}.`,
    `Chỉ dùng holder trong (giấy gói wrap_* hoặc bình gốm/thủy tinh vase_*): ${VALID_HOLDERS.join(", ")}.`,
    `Chỉ dùng ribbon trong (nếu holder là vase_* thì dùng "none"): ${VALID_RIBBONS.join(", ")}.`,
    `Chọn recommendedPresetId gần tông nhất trong: ${presetDescriptions}.`,
    "Trả về duy nhất 1 JSON object đúng cấu trúc: { \"title\": string, \"explanation\": string, \"recommendedPresetId\": string, \"customRecipe\": { \"holder\": string, \"ribbon\": string, \"picks\": string[] } }.",
  ].join("\n");

  const userPrompt = [
    `Dịp tặng: ${body.occasion || "Sinh nhật"}`,
    `Loại hoa mong muốn: ${body.flowerType || "Mix nhiều loại"}`,
    `Màu sắc: ${body.color || "Hồng pastel"}`,
    `Ngân sách: ${body.budget || "300.000đ – 500.000đ"}`,
    body.note ? `Ghi chú thêm của khách: ${body.note}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  if (env.GEMINI_API_KEY) {
    try {
      const rawText = await callGeminiRecommend(env.GEMINI_API_KEY, systemPrompt, userPrompt);
      if (rawText) {
        return jsonResponse(normalizeAiRecommendation(rawText, GEMINI_MODEL, fallback));
      }
    } catch (err) {
      logEvent("error", "gemini_exception", { message: err instanceof Error ? err.message : String(err) });
    }
  }

  if (env.GROQ_API_KEY) {
    try {
      const rawText = await callGroqRecommend(env.GROQ_API_KEY, systemPrompt, userPrompt);
      if (rawText) {
        return jsonResponse(normalizeAiRecommendation(rawText, GROQ_MODEL, fallback));
      }
    } catch (err) {
      logEvent("error", "groq_exception", { message: err instanceof Error ? err.message : String(err) });
    }
  }

  return jsonResponse(fallback);
}

function buildOrderEmailHtml(params: {
  origin: string;
  orderCode: string;
  customerName: string;
  email: string;
  phone: string;
  address: string;
  deliveryDate: string;
  deliverySlot: string;
  giftNote: string;
  items: OrderItemInput[];
  totalVnd: number;
  qrUrl: string;
  bankId: string;
  accountNo: string;
  accountName: string;
}): string {
  const rows = params.items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #eadfce;">
          <strong style="color:#2e2429;">${escapeHtml(item.name)}</strong>
          ${item.summary ? `<div style="font-size:12px;color:#6f6568;margin-top:2px;">${escapeHtml(item.summary)}</div>` : ""}
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #eadfce;text-align:center;color:#2e2429;">×${item.qty}</td>
        <td style="padding:10px 0;border-bottom:1px solid #eadfce;text-align:right;color:#2e2429;font-weight:600;">${escapeHtml(vnd(item.unitPriceVnd * item.qty))}</td>
      </tr>`,
    )
    .join("");

  return `
  <div style="background:#ece3d0;padding:28px 16px;font-family:'Helvetica Neue',Arial,sans-serif;color:#2e2429;">
    <div style="max-width:580px;margin:0 auto;background:#fbf7ee;border:1px solid #d9ceb9;border-radius:16px;overflow:hidden;">
      <div style="background:#933b5b;color:#faf6ee;padding:24px 28px;text-align:center;">
        <img src="${escapeHtml(params.origin)}/assets/en/logo-en.png" alt="Logo ÉN" width="44" height="44" style="display:block;margin:0 auto 8px;border-radius:4px;" />
        <div style="font-family:Georgia,serif;font-size:32px;letter-spacing:0.06em;">ÉN</div>
        <div style="font-size:13px;opacity:0.9;margin-top:4px;">Hoa gửi lời, Én gửi tình</div>
      </div>
      <div style="padding:26px 28px;">
        <h2 style="margin:0 0 8px;font-family:Georgia,serif;color:#933b5b;font-size:22px;">Xác nhận đơn hoa ${escapeHtml(params.orderCode)}</h2>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#4f4348;">
          Chào <strong>${escapeHtml(params.customerName)}</strong>, cảm ơn bạn đã đặt hoa tại <strong>ÉN Floral Studio</strong>. Tiệm đã ghi nhận đơn hàng của bạn và gửi kèm mã VietQR thanh toán bên dưới:
        </p>
        <div style="background:#eae0ce;border-radius:6px;padding:14px 16px;font-size:13px;line-height:1.7;margin-bottom:18px;">
          <div><strong>Người nhận:</strong> ${escapeHtml(params.customerName)} · ${escapeHtml(params.phone)}</div>
          <div><strong>Địa chỉ:</strong> ${escapeHtml(params.address)}</div>
          <div><strong>Ngày giao dự kiến:</strong> ${escapeHtml(params.deliveryDate)} (${escapeHtml(params.deliverySlot)})</div>
          ${params.giftNote ? `<div><strong>Lời nhắn thiệp:</strong> “${escapeHtml(params.giftNote)}”</div>` : ""}
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td colspan="2" style="padding:14px 0 0;font-weight:700;font-size:15px;">Tổng cộng</td>
              <td style="padding:14px 0 0;text-align:right;font-weight:700;font-size:17px;color:#933b5b;">${escapeHtml(vnd(params.totalVnd))}</td>
            </tr>
          </tfoot>
        </table>
        <div style="margin-top:22px;padding:16px;border:1px dashed #b5728a;border-radius:6px;text-align:center;background:#fff;">
          <div style="font-size:13px;font-weight:600;color:#933b5b;margin-bottom:8px;">Quét VietQR chuyển khoản (${escapeHtml(params.bankId)} · ${escapeHtml(params.accountNo)})</div>
          <img src="${escapeHtml(params.qrUrl)}" alt="VietQR ${escapeHtml(params.orderCode)}" style="max-width:220px;width:100%;height:auto;border-radius:6px;" />
          <div style="font-size:12px;color:#5f5845;margin-top:8px;">Chủ TK: ${escapeHtml(params.accountName)} · Nội dung CK: <strong>${escapeHtml(params.orderCode)}</strong></div>
        </div>
        <p style="margin:20px 0 0;font-size:12px;color:#5f5845;text-align:center;">
          ÉN Floral Studio sẽ chụp ảnh bó hoa thành phẩm gửi bạn duyệt trước khi giao. Nếu cần đổi giờ hoặc ghi chú, bạn vui lòng phản hồi trực tiếp email này.
        </p>
      </div>
    </div>
  </div>`;
}

function buildOwnerNotifyHtml(params: {
  orderCode: string;
  customerName: string;
  email: string;
  phone: string;
  address: string;
  deliveryDate: string;
  deliverySlot: string;
  giftNote: string;
  items: OrderItemInput[];
  totalVnd: number;
}): string {
  const rows = params.items
    .map(
      (item) =>
        `<li><strong>${escapeHtml(item.name)}</strong> × ${item.qty} — ${escapeHtml(vnd(item.unitPriceVnd * item.qty))}${
          item.summary ? `<br><small style="color:#5f5845;">${escapeHtml(item.summary)}</small>` : ""
        }</li>`,
    )
    .join("");
  return `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;background:#faf6ee;border:1px solid #ddd1bc;border-radius:6px;color:#2c2623;">
    <h2 style="margin:0 0 12px;color:#933b5b;">Đơn hoa mới #${escapeHtml(params.orderCode)} · ${escapeHtml(vnd(params.totalVnd))}</h2>
    <p style="margin:0 0 8px;"><strong>Khách hàng:</strong> ${escapeHtml(params.customerName)}</p>
    <p style="margin:0 0 8px;"><strong>Số điện thoại:</strong> ${escapeHtml(params.phone)}</p>
    <p style="margin:0 0 8px;"><strong>Email:</strong> ${escapeHtml(params.email)}</p>
    <p style="margin:0 0 8px;"><strong>Địa chỉ giao:</strong> ${escapeHtml(params.address)}</p>
    <p style="margin:0 0 8px;"><strong>Lịch giao:</strong> ${escapeHtml(params.deliveryDate)} · ${escapeHtml(params.deliverySlot)}</p>
    ${params.giftNote ? `<p style="margin:0 0 12px;"><strong>Lời nhắn thiệp:</strong> “${escapeHtml(params.giftNote)}”</p>` : ""}
    <h3 style="margin:14px 0 8px;color:#933b5b;">Chi tiết sản phẩm</h3>
    <ul style="padding-left:18px;line-height:1.6;">${rows}</ul>
  </div>`;
}

function resolveLegacyPresetSpec(itemId: string): OrderItemSpec | null {
  if (!itemId.startsWith("preset-")) return null;
  for (const pid of Object.keys(PRESETS_BY_ID)) {
    const prefix = `preset-${pid}-`;
    if (!itemId.startsWith(prefix)) continue;
    const rest = itemId.slice(prefix.length);
    const parts = rest.split("-");
    if (parts.length !== 2) continue;
    const [holder, ribbon] = parts;
    if (
      (VALID_HOLDERS as readonly string[]).includes(holder) &&
      (VALID_RIBBONS as readonly string[]).includes(ribbon)
    ) {
      return { kind: "preset", presetId: pid, holder, ribbon };
    }
  }
  return null;
}

function validateAndPriceOrderItems(
  rawItems: unknown,
): { items: OrderItemInput[] } | { error: string } {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: "Giỏ hàng đang trống." };
  }
  if (rawItems.length > 20) {
    return { error: "Đơn hàng vượt quá số dòng sản phẩm tối đa (20)." };
  }

  const stemDemand = new Map<string, number>();
  const validated: OrderItemInput[] = [];

  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") {
      return { error: "Dữ liệu sản phẩm trong giỏ hàng không hợp lệ." };
    }
    const it = raw as Partial<OrderItemInput>;
    const qty = typeof it.qty === "number" ? Math.round(it.qty) : 0;
    if (!Number.isFinite(qty) || qty < 1 || qty > 20) {
      return { error: "Số lượng mỗi bó hoa phải từ 1 đến 20." };
    }

    const spec =
      it.orderSpec ??
      (typeof it.id === "string" ? resolveLegacyPresetSpec(it.id) : null);
    if (!spec || typeof spec !== "object") {
      return {
        error:
          "Thiếu cấu hình bó hoa hợp lệ. Vui lòng thêm lại sản phẩm từ cửa hàng hoặc Studio.",
      };
    }

    let picks: string[] = [];
    let holder = "";
    let ribbon = "none";
    let canonicalName = "";

    if (spec.kind === "preset") {
      const preset = PRESETS_BY_ID[spec.presetId];
      if (!preset) {
        return { error: "Mẫu bó hoa không tồn tại hoặc đã ngừng bán." };
      }
      if (!(VALID_HOLDERS as readonly string[]).includes(spec.holder)) {
        return { error: "Giấy gói hoặc bình hoa không hợp lệ." };
      }
      if (!(VALID_RIBBONS as readonly string[]).includes(spec.ribbon)) {
        return { error: "Mẫu dây nơ không hợp lệ." };
      }
      picks = preset.picks;
      holder = spec.holder;
      ribbon = holder.startsWith("vase_") ? "none" : spec.ribbon;
      canonicalName = preset.nameVi;
    } else if (spec.kind === "custom") {
      if (
        !Array.isArray(spec.picks) ||
        spec.picks.length === 0 ||
        spec.picks.length > MAX_BOUQUET_PICKS
      ) {
        return {
          error: `Bó hoa tự thiết kế cần từ 1 đến ${MAX_BOUQUET_PICKS} cành.`,
        };
      }
      for (const k of spec.picks) {
        if (typeof k !== "string" || !CATALOG_RULE_MAP.has(k)) {
          return { error: "Bó hoa chứa mã cành không tồn tại trong kho." };
        }
      }
      if (!(VALID_HOLDERS as readonly string[]).includes(spec.holder)) {
        return { error: "Giấy gói hoặc bình hoa không hợp lệ." };
      }
      if (!(VALID_RIBBONS as readonly string[]).includes(spec.ribbon)) {
        return { error: "Mẫu dây nơ không hợp lệ." };
      }
      picks = spec.picks;
      holder = spec.holder;
      ribbon = holder.startsWith("vase_") ? "none" : spec.ribbon;
      const pricing = calculatePricingFromKeys(picks, holder, ribbon);
      canonicalName =
        typeof it.name === "string" && it.name.trim()
          ? it.name.trim().slice(0, 120)
          : `Bó hoa tự thiết kế (${pricing.size.nameVi})`;
    } else {
      return { error: "Loại bó hoa không hợp lệ." };
    }

    for (const k of picks) {
      const rule = CATALOG_RULE_MAP.get(k);
      if (!rule) {
        return { error: "Không tìm thấy thông tin cành hoa trong danh mục." };
      }
      const nextDemand = (stemDemand.get(k) ?? 0) + qty;
      if (nextDemand > rule.stock) {
        return {
          error: `Số lượng cành (${k}) vượt quá tồn kho trong ngày (tối đa ${rule.stock} cành).`,
        };
      }
      stemDemand.set(k, nextDemand);
    }

    const authoritativePrice = calculatePricingFromKeys(
      picks,
      holder,
      ribbon,
    ).total;
    validated.push({
      id: typeof it.id === "string" ? it.id.slice(0, 80) : `item-${validated.length + 1}`,
      name: canonicalName,
      qty,
      unitPriceVnd: authoritativePrice,
      summary: typeof it.summary === "string" ? it.summary.trim().slice(0, 280) : "",
    });
  }

  return { items: validated };
}

async function handleCreateOrder(request: Request, env: WorkerEnv): Promise<Response> {
  const user = await getSessionUser(request, env);

  let body: CreateOrderRequest;
  try {
    body = (await request.json()) as CreateOrderRequest;
  } catch {
    return jsonResponse({ error: "Dữ liệu đơn hàng không hợp lệ." }, 400);
  }

  const itemsResult = validateAndPriceOrderItems(body.items);
  if ("error" in itemsResult) {
    return jsonResponse({ error: itemsResult.error }, 400);
  }
  const items = itemsResult.items;

  const customerName = (body.customerName || user?.name || "").trim();
  const customerEmail = (user?.email || body.customerEmail || "").trim();
  const phone = (body.phone || "").trim();
  const address = (body.address || "").trim();
  const deliveryDate = (body.deliveryDate || "").trim();
  const deliverySlot = (body.deliverySlot || DELIVERY_SLOTS[0]).trim();
  const giftNote = (body.giftNote || "").trim().slice(0, 300);

  if (!customerName || !phone || !address || !deliveryDate) {
    return jsonResponse(
      { error: "Vui lòng nhập đầy đủ Tên, SĐT, Địa chỉ và Ngày nhận hàng." },
      400,
    );
  }
  if (!/^0\d{9}$/.test(phone)) {
    return jsonResponse(
      { error: "Số điện thoại Việt Nam gồm 10 chữ số và bắt đầu bằng số 0." },
      400,
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    return jsonResponse(
      { error: "Vui lòng nhập địa chỉ email hợp lệ để nhận xác nhận đơn." },
      400,
    );
  }
  if (!isSlotAvailableForDate(deliveryDate, deliverySlot)) {
    return jsonResponse(
      {
        error:
          "Ngày hoặc khung giờ giao không hợp lệ / đã quá hạn đặt trong ngày. Vui lòng chọn khung giờ hoặc ngày khác.",
      },
      400,
    );
  }

  const totalVnd = items.reduce(
    (sum, item) => sum + Math.round(item.unitPriceVnd) * Math.round(item.qty),
    0,
  );

  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const yy = String(vnNow.getUTCFullYear()).slice(-2);
  const mm = String(vnNow.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(vnNow.getUTCDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  const orderCode = `EN${yy}${mm}${dd}${rand}`;

  const bankId = env.VIETQR_BANK_ID || "MB";
  const accountNo = env.VIETQR_ACCOUNT_NO || "000088886666";
  const accountName = env.VIETQR_ACCOUNT_NAME || "TIEM HOA EN";
  const qrUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accountNo)}-compact2.png?amount=${totalVnd}&addInfo=${encodeURIComponent(orderCode)}&accountName=${encodeURIComponent(accountName)}`;

  const reqOrigin = new URL(request.url).origin;
  const htmlContent = buildOrderEmailHtml({
    origin: reqOrigin,
    orderCode,
    customerName,
    email: customerEmail,
    phone,
    address,
    deliveryDate,
    deliverySlot,
    giftNote,
    items,
    totalVnd,
    qrUrl,
    bankId,
    accountNo,
    accountName,
  });

  let emailSent = false;
  let emailNotice = "";
  const ownerEmail = (env.SHOP_NOTIFY_EMAIL || env.BREVO_SENDER_EMAIL || "").trim();

  if (env.BREVO_API_KEY && env.BREVO_SENDER_EMAIL) {
    try {
      const brevoRes = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": env.BREVO_API_KEY,
        },
        body: JSON.stringify({
          sender: {
            email: env.BREVO_SENDER_EMAIL,
            name: env.BREVO_SENDER_NAME || "ÉN Floral Studio",
          },
          to: [{ email: customerEmail, name: customerName }],
          subject: `[ÉN] Xác nhận đơn hoa ${orderCode}`,
          htmlContent,
        }),
      });
      if (brevoRes.ok) {
        emailSent = true;
        emailNotice = `Đã gửi email xác nhận đơn tới ${customerEmail}.`;
      } else {
        const errBody = await brevoRes.text();
        logEvent("warn", "brevo_send_failed", { status: brevoRes.status, detail: errBody.slice(0, 300) });
        emailNotice = `Đơn ${orderCode} đã được tạo thành công. Vui lòng xem phiếu xác nhận bên dưới.`;
      }

      if (ownerEmail && ownerEmail.toLowerCase() !== customerEmail.toLowerCase()) {
        const notifyHtml = buildOwnerNotifyHtml({
          orderCode,
          customerName,
          email: customerEmail,
          phone,
          address,
          deliveryDate,
          deliverySlot,
          giftNote,
          items,
          totalVnd,
        });
        await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-key": env.BREVO_API_KEY,
          },
          body: JSON.stringify({
            sender: {
              email: env.BREVO_SENDER_EMAIL,
              name: env.BREVO_SENDER_NAME || "ÉN Floral Studio",
            },
            to: [{ email: ownerEmail, name: "Chủ tiệm ÉN" }],
            replyTo: { email: customerEmail, name: customerName },
            subject: `[ĐƠN MỚI #${orderCode}] ${customerName} · ${vnd(totalVnd)}`,
            htmlContent: notifyHtml,
          }),
        }).catch((err) => {
          logEvent("warn", "owner_notify_failed", { message: err instanceof Error ? err.message : String(err) });
        });
      }
    } catch (err) {
      logEvent("error", "brevo_exception", { message: err instanceof Error ? err.message : String(err) });
      emailNotice = `Đơn ${orderCode} đã được ghi nhận. Bạn có thể xem phiếu xác nhận bên dưới.`;
    }
  } else {
    emailNotice =
      `Đơn hàng ${orderCode} đã được ghi nhận. Bạn vui lòng quét VietQR hoặc mở phiếu xác nhận đơn ngay bên dưới.`;
  }

  logEvent("info", "order_created", {
    orderCode,
    email: customerEmail,
    totalVnd,
    deliveryDate,
    emailSent,
  });

  return jsonResponse({
    orderCode,
    totalVnd,
    deliveryDate,
    deliverySlot,
    customerEmail,
    qrUrl,
    bankInfo: { bankId, accountNo, accountName },
    emailSent,
    emailNotice,
    previewHtml: htmlContent,
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === "/api/config-status" && request.method === "GET") {
      return jsonResponse({
        googleOAuthConfigured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
        groqConfigured: Boolean(env.GROQ_API_KEY),
        aiConfigured: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY),
        aiProvider: env.GEMINI_API_KEY ? "gemini" : env.GROQ_API_KEY ? "groq" : null,
        brevoConfigured: Boolean(env.BREVO_API_KEY && env.BREVO_SENDER_EMAIL),
        shopNotifyConfigured: Boolean(env.BREVO_API_KEY && (env.SHOP_NOTIFY_EMAIL || env.BREVO_SENDER_EMAIL)),
        bankInfo: {
          bankId: env.VIETQR_BANK_ID || "MB",
          accountNo: env.VIETQR_ACCOUNT_NO || "000088886666",
          accountName: env.VIETQR_ACCOUNT_NAME || "TIEM HOA EN",
        },
      });
    }

    if (pathname === "/api/auth/me" && request.method === "GET") {
      const user = await getSessionUser(request, env);
      return jsonResponse({ user });
    }

    if (pathname === "/api/auth/logout" && request.method === "POST") {
      return jsonResponse(
        { ok: true },
        200,
        { "Set-Cookie": buildCookie(SESSION_COOKIE, "", url, 0) },
      );
    }

    if (pathname === "/api/auth/google/start" && request.method === "GET") {
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
        return Response.redirect(`${url.origin}/?auth_error=missing_google_config#dat-hang`, 302);
      }
      const stateBytes = new Uint8Array(18);
      crypto.getRandomValues(stateBytes);
      const state = base64UrlEncode(stateBytes);
      const signedState = await signToken(
        { state, exp: Math.floor(Date.now() / 1000) + 600 },
        getSigningSecret(env),
      );

      const redirectUri = `${url.origin}/api/auth/google/callback`;
      const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      authUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
      authUrl.searchParams.set("redirect_uri", redirectUri);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("scope", "openid email profile");
      authUrl.searchParams.set("state", state);
      authUrl.searchParams.set("prompt", "select_account");

      return new Response(null, {
        status: 302,
        headers: {
          Location: authUrl.toString(),
          "Set-Cookie": buildCookie(OAUTH_STATE_COOKIE, signedState, url, 600),
        },
      });
    }

    if (pathname === "/api/auth/google/callback" && request.method === "GET") {
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
        return Response.redirect(`${url.origin}/?auth_error=missing_google_config`, 302);
      }

      const code = url.searchParams.get("code");
      const returnedState = url.searchParams.get("state");
      const errorParam = url.searchParams.get("error");
      if (errorParam || !code || !returnedState) {
        return Response.redirect(`${url.origin}/?auth_error=google_denied`, 302);
      }

      const cookies = parseCookies(request.headers.get("Cookie"));
      const verifiedState = await verifyToken<{ state: string; exp: number }>(
        cookies[OAUTH_STATE_COOKIE],
        getSigningSecret(env),
      );
      if (
        !verifiedState ||
        verifiedState.state !== returnedState ||
        verifiedState.exp < Math.floor(Date.now() / 1000)
      ) {
        return Response.redirect(`${url.origin}/?auth_error=invalid_state`, 302);
      }

      const redirectUri = `${url.origin}/api/auth/google/callback`;
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      });

      if (!tokenRes.ok) {
        logEvent("warn", "google_token_exchange_failed", { status: tokenRes.status });
        return Response.redirect(`${url.origin}/?auth_error=token_exchange_failed`, 302);
      }

      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return Response.redirect(`${url.origin}/?auth_error=missing_access_token`, 302);
      }

      const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!profileRes.ok) {
        return Response.redirect(`${url.origin}/?auth_error=userinfo_failed`, 302);
      }

      const profile = (await profileRes.json()) as {
        sub: string;
        email: string;
        name?: string;
        picture?: string;
      };

      const sessionToken = await signToken(
        {
          sub: profile.sub,
          email: profile.email,
          name: profile.name || profile.email.split("@")[0],
          picture: profile.picture,
          exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
        } satisfies SessionUser,
        getSigningSecret(env),
      );

      const headers = new Headers();
      headers.set("Location", `${url.origin}/?auth=ok#dat-hang`);
      headers.append(
        "Set-Cookie",
        buildCookie(SESSION_COOKIE, sessionToken, url, SESSION_TTL_SECONDS),
      );
      headers.append("Set-Cookie", buildCookie(OAUTH_STATE_COOKIE, "", url, 0));
      return new Response(null, { status: 302, headers });
    }

    if (pathname === "/api/ai/recommend" && request.method === "POST") {
      return handleAiRecommend(request, env);
    }

    if (pathname === "/api/orders" && request.method === "POST") {
      return handleCreateOrder(request, env);
    }

    if (pathname.startsWith("/api/")) {
      return jsonResponse({ error: "API endpoint không tồn tại." }, 404);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not Found", { status: 404 });
  },
} satisfies ExportedHandler<WorkerEnv>;
