import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { checkShopAiCredits, consumeShopAiCredits } from '@/lib/ai-credits';
import { normalizeSpokenUnit } from '@/lib/intent';
import {
  isDiscreteProductUnit,
  PRODUCT_UNITS,
  suggestProductUnit,
  type ProductUnit,
} from '@/lib/product-units';
import { ensureActiveShop, forbiddenForWorkersResponse, isShopOwner, readShopSession } from '@/lib/shop-session';
import { supabase } from '@/lib/supabase';
import { recordUsageEvent } from '@/lib/telemetry';

export const runtime = 'nodejs';

const GROQ_API_BASE = 'https://api.groq.com/openai/v1';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_TEXT_CHARS = 30_000;

const ACCEPTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const CANDIDATE_VISION_MODELS = [
  process.env.GROQ_VISION_MODEL,
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'meta-llama/llama-4-scout-17b-16e-instruct',
].filter(Boolean) as string[];

const CANDIDATE_TEXT_MODELS = [
  process.env.GROQ_CHAT_MODEL,
  process.env.GROQ_LLAMA_MODEL,
  'llama-3.3-70b-versatile',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
].filter(Boolean) as string[];

let cachedWorkingVisionModel: string | null = null;
let cachedWorkingTextModel: string | null = null;

const ExtractedItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  quantity: z.number().finite().nonnegative().nullable().optional(),
  unit: z.string().trim().max(40).nullable().optional(),
  buying_price: z.number().finite().nonnegative().nullable().optional(),
  selling_price: z.number().finite().nonnegative().nullable().optional(),
  total_cost: z.number().finite().nonnegative().nullable().optional(),
  low_stock_threshold: z.number().finite().nonnegative().nullable().optional(),
  category: z.string().trim().max(60).nullable().optional(),
  brand: z.string().trim().max(60).nullable().optional(),
  sku: z.string().trim().max(60).nullable().optional(),
  notes: z.string().trim().max(160).nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
  raw_line: z.string().trim().max(180).nullable().optional(),
});

const ScannerResponseSchema = z.object({
  detected_structure: z.string().trim().max(60).nullable().optional(),
  document_summary: z.string().trim().max(240).nullable().optional(),
  items: z.array(ExtractedItemSchema).max(100).default([]),
  unreadable_reason: z.string().trim().max(240).nullable().optional(),
});

function sanitizeUnit(rawUnit: string | null | undefined, productName: string): ProductUnit {
  if (rawUnit) {
    const cleaned = rawUnit.trim().toLowerCase().replace(/[^a-z]/g, '');
    if ((PRODUCT_UNITS as readonly string[]).includes(cleaned)) {
      return cleaned as ProductUnit;
    }
    const mapped = normalizeSpokenUnit(rawUnit);
    if (mapped) return mapped;
    if (cleaned === 'pc' || cleaned === 'pcs' || cleaned === 'ea' || cleaned === 'item' || cleaned === 'items' || cleaned === 'u') {
      return 'piece';
    }
    if (cleaned === 'lt' || cleaned === 'ltr' || cleaned === 'ltrs') {
      return 'l';
    }
    if (cleaned === 'pkt' || cleaned === 'pkts' || cleaned === 'sachet' || cleaned === 'sachets') {
      return 'pack';
    }
    if (cleaned === 'btl' || cleaned === 'btls') {
      return 'bottle';
    }
    if (cleaned === 'dz' || cleaned === 'doz') {
      return 'dozen';
    }
    if (cleaned === 'bx' || cleaned === 'carton' || cleaned === 'cartons' || cleaned === 'ikarito' || cleaned === 'ctn') {
      return 'box';
    }
    if (cleaned === 'sack' || cleaned === 'sacks' || cleaned === 'umufuka' || cleaned === 'imifuka') {
      return 'bag';
    }
    if (cleaned === 'ikesi' || cleaned === 'amakesi' || cleaned === 'crt') {
      return 'crate';
    }
  }
  return suggestProductUnit(productName);
}

function normalizeNumber(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

type ParsedInput = {
  mode: 'image' | 'text';
  dataUrl?: string;
  textData?: string;
  village?: string;
  lang?: string;
  error?: string;
  status?: number;
};

async function parseRequestInput(request: NextRequest): Promise<ParsedInput> {
  const contentType = request.headers.get('content-type') ?? '';

  if (contentType.includes('multipart/form-data')) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return { mode: 'image', error: 'Invalid form upload. Please select or capture an image again.', status: 400 };
    }

    const textEntry = form.get('textData') ?? form.get('text');
    if (typeof textEntry === 'string' && textEntry.trim()) {
      return {
        mode: 'text',
        textData: textEntry.trim().slice(0, MAX_TEXT_CHARS),
        village: typeof form.get('village') === 'string' ? String(form.get('village')) : undefined,
        lang: typeof form.get('lang') === 'string' ? String(form.get('lang')) : undefined,
      };
    }

    const fileEntry = form.get('image') ?? form.get('file');
    if (!(fileEntry instanceof File)) {
      return { mode: 'image', error: 'An image file or shop text is required.', status: 400 };
    }

    const rawMime = fileEntry.type.toLowerCase().split(';')[0].trim();
    const isTextUpload =
      rawMime.startsWith('text/') ||
      rawMime === 'application/csv' ||
      rawMime === 'application/vnd.ms-excel' ||
      /\.(txt|csv|tsv)$/i.test(fileEntry.name);

    if (isTextUpload) {
      if (!fileEntry.size || fileEntry.size > 1024 * 1024) {
        return { mode: 'text', error: 'Text/CSV file must be between 1 byte and 1 MB.', status: 413 };
      }
      const textContent = (await fileEntry.text()).trim();
      if (!textContent) {
        return { mode: 'text', error: 'The uploaded file is empty.', status: 400 };
      }
      return {
        mode: 'text',
        textData: textContent.slice(0, MAX_TEXT_CHARS),
        village: typeof form.get('village') === 'string' ? String(form.get('village')) : undefined,
        lang: typeof form.get('lang') === 'string' ? String(form.get('lang')) : undefined,
      };
    }

    if (!fileEntry.size || fileEntry.size > MAX_IMAGE_BYTES) {
      return { mode: 'image', error: 'Image size must be between 1 byte and 10 MB.', status: 413 };
    }

    const mimeType = ACCEPTED_IMAGE_TYPES.has(rawMime)
      ? (rawMime === 'image/jpg' ? 'image/jpeg' : rawMime)
      : /\.(png)$/i.test(fileEntry.name)
      ? 'image/png'
      : /\.(webp)$/i.test(fileEntry.name)
      ? 'image/webp'
      : /\.(jpe?g)$/i.test(fileEntry.name)
      ? 'image/jpeg'
      : '';

    if (!mimeType) {
      return { mode: 'image', error: 'Please provide a valid JPG, PNG, WebP image or CSV/TXT file.', status: 415 };
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
    return {
      mode: 'image',
      dataUrl,
      village: typeof form.get('village') === 'string' ? String(form.get('village')) : undefined,
      lang: typeof form.get('lang') === 'string' ? String(form.get('lang')) : undefined,
    };
  }

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return { mode: 'image', error: 'Invalid request body. Please capture, upload, or paste shop data.', status: 400 };
  }

  const rawText = typeof payload.textData === 'string'
    ? payload.textData.trim()
    : typeof payload.text === 'string'
    ? payload.text.trim()
    : '';

  if (rawText) {
    return {
      mode: 'text',
      textData: rawText.slice(0, MAX_TEXT_CHARS),
      village: typeof payload.village === 'string' ? payload.village : undefined,
      lang: typeof payload.lang === 'string' ? payload.lang : undefined,
    };
  }

  const rawDataUrl = typeof payload.imageDataUrl === 'string'
    ? payload.imageDataUrl.trim()
    : typeof payload.image === 'string'
    ? payload.image.trim()
    : '';

  if (!rawDataUrl) {
    return { mode: 'image', error: 'Please capture a photo, upload a file, or paste shop product data before scanning.', status: 400 };
  }

  const match = rawDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    return { mode: 'image', error: 'Image must be a valid base64-encoded JPG, PNG, or WebP data URL.', status: 415 };
  }

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Clean = match[2].replace(/\s+/g, '');
  const estimatedBytes = Math.floor((base64Clean.length * 3) / 4);
  if (!estimatedBytes || estimatedBytes > MAX_IMAGE_BYTES) {
    return { mode: 'image', error: 'Image size must be under 10 MB.', status: 413 };
  }

  return {
    mode: 'image',
    dataUrl: `data:${mimeType};base64,${base64Clean}`,
    village: typeof payload.village === 'string' ? payload.village : undefined,
    lang: typeof payload.lang === 'string' ? payload.lang : undefined,
  };
}

async function requestGroqCompletion(options: {
  models: string[];
  cachedModel: string | null;
  setCachedModel: (model: string) => void;
  systemPrompt: string;
  userContent: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
}): Promise<{ ok: true; response: Response; model: string } | { ok: false; response: Response | null; errorText: string }> {
  const modelsToTry = options.cachedModel
    ? [options.cachedModel, ...options.models.filter((m) => m !== options.cachedModel)]
    : options.models;

  let lastResponse: Response | null = null;
  let lastErrorText = '';

  for (const model of modelsToTry) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 55_000);
    try {
      const response = await fetch(`${GROQ_API_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 3072,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: options.systemPrompt },
            { role: 'user', content: options.userContent },
          ],
        }),
        signal: controller.signal,
        cache: 'no-store',
      });

      if (response.ok) {
        options.setCachedModel(model);
        return { ok: true, response, model };
      }

      lastResponse = response;
      lastErrorText = await response.text().catch(() => '');

      const isModelUnavailable =
        response.status === 404 ||
        lastErrorText.includes('model_not_found') ||
        lastErrorText.includes('does not exist') ||
        lastErrorText.includes('do not have access');

      if (isModelUnavailable) {
        console.warn(`Groq model "${model}" unavailable (${response.status}), trying next candidate...`);
        continue;
      }

      break;
    } finally {
      clearTimeout(timeout);
    }
  }

  return { ok: false, response: lastResponse, errorText: lastErrorText };
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const session = readShopSession(request);
  const response = await handleFromImagePost(request, session);
  const status = response.ok ? 'success' : response.status === 422 ? 'fallback' : 'error';
  await recordUsageEvent({
    shopId: session?.shopId ?? null,
    channel: 'api',
    status,
    latencyMs: Date.now() - startedAt,
    detail: `products_from_image_${response.status}`,
  });
  return response;
}

async function handleFromImagePost(
  request: NextRequest,
  session: ReturnType<typeof readShopSession>
) {
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Session expired. Please sign in again.' }, { status: 401 });
  }
  if (!isShopOwner(session)) {
    return forbiddenForWorkersResponse();
  }

  const activeCheck = await ensureActiveShop(session.shopId);
  if (!activeCheck.ok) return activeCheck.response;

  if (!process.env.GROQ_API_KEY?.trim()) {
    return NextResponse.json(
      {
        ok: false,
        message: 'AI Scanner is not configured on the server (missing GROQ_API_KEY).',
      },
      { status: 503 }
    );
  }

  const parsedInput = await parseRequestInput(request);
  if (parsedInput.error || (parsedInput.mode === 'image' && !parsedInput.dataUrl) || (parsedInput.mode === 'text' && !parsedInput.textData)) {
    return NextResponse.json(
      { ok: false, message: parsedInput.error ?? 'Invalid scanner input.' },
      { status: parsedInput.status ?? 400 }
    );
  }

  const feature = parsedInput.mode === 'image' ? 'ai_scanner_image' : 'ai_scanner_text';
  const creditCheck = await checkShopAiCredits(session.shopId, feature);
  if (!creditCheck.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: 'INSUFFICIENT_CREDITS',
        credits_required: creditCheck.required,
        credits_remaining: creditCheck.remaining,
        message: creditCheck.message,
      },
      { status: creditCheck.status }
    );
  }

  let existingProductNames: string[] = [];
  if (supabase) {
    try {
      const { data: rows } = await supabase
        .from('products')
        .select('name')
        .eq('shop_id', session.shopId)
        .limit(200);
      existingProductNames = (rows ?? []).map((row) => String(row.name ?? '').trim()).filter(Boolean);
    } catch {
      // Optional context only; continue without blocking scan
    }
  }

  const systemPrompt = `You are a universal retail inventory extraction engine for Rwandan and East African shops (duka / boutique / supermarket / pharmacy).
Your job is to inspect ANY structure of shop data (photos of tables in any column order, messy handwritten notebooks, freeform bullet/numbered lists, supplier invoices, delivery notes, WhatsApp stock messages, CSV/TSV exports, or shelf price tags) and automatically extract structured product inventory records.

SUPPORTED STRUCTURES & PATTERNS:
- Tables with ANY column order or missing/abbreviated headers (Kinyarwanda, French, English, Swahili).
- Inline/freeform notes like: "Umuceri 25kg 1200/1500", "2 crates Fanta buy 18000 sell 21000", "Isabune x 20 @ 400 -> 500", "Ibirayi 50kg ranguye 450 kugurisha 600 min 10".
- Supplier invoices / receipts with line totals (e.g. "Sugar 10 kg Total 12,000"): extract "quantity": 10, "total_cost": 12000, and compute unit "buying_price": 1200 (12000 / 10).
- Shelf labels / price tags showing product name + size + retail price -> put retail price in "selling_price".
- CSV / TSV / semicolon-separated or multi-line key-value records.

STRICT RULES:
1. ONLY extract products genuinely present in the input. NEVER invent or hallucinate products.
2. If nothing readable is found, return {"detected_structure": "unreadable", "document_summary": null, "items": [], "unreadable_reason": "Clear explanation"}.
3. For each detected product, extract:
   - "name": Clean product name (include size/variant if part of identity, e.g. "Omo 500g", "Fanta Citron 300ml").
   - "quantity": Numeric stock quantity (null if not stated). Convert written words ("ibiro icumi" -> 10, "deux" -> 2).
   - "unit": One of [${PRODUCT_UNITS.join(', ')}]. Infer from text markers (kg, ibiro, g, L, litiro, ml, pcs, piece, pack, ipaki, bottle, icupa, bag, umufuka, crate, ikesi, tray, box, ikarito, carton, dozen, loaf, pair, cup, slice, bunch) or null if unclear.
   - "buying_price": Unit buying/cost price in RWF (handle "1,500", "1.500", "1500 Frw", "1500 RWF", "1.5k"). If only line total + quantity exist, compute total / quantity. Set null if absent.
   - "selling_price": Unit selling/retail price in RWF. If only one price is written on a shelf tag or retail list, put it in "selling_price". If only wholesale/cost price is on an invoice, put it in "buying_price" and leave "selling_price" null.
   - "total_cost": Line total cost if explicitly written on an invoice/receipt (else null).
   - "low_stock_threshold": Reorder/minimum stock alert level if written (e.g. "min 5", "alert 3", "reorder 10"), else null.
   - "category": Short product category inferred or stated (e.g. "Grains", "Beverages", "Cooking Oil", "Toiletries", "Bakery", "Dairy", "Electronics", "General") if clear, else null.
   - "brand": Brand name if explicitly written (e.g. "Azam", "Inyange", "Bralirwa", "Omo", "Movit"), else null.
   - "sku": Barcode / item code / ref number if written, else null.
   - "notes": Any extra useful detail from the entry (expiry date, supplier name, pack breakdown like "24 bottles/crate", discount note), else null.
   - "confidence": Number 0.0 to 1.0.
   - "raw_line": Brief verbatim snippet of the source line/row.
4. Also set:
   - "detected_structure": Short label such as "table", "handwritten_list", "supplier_invoice", "shelf_tags", "csv_tsv", or "freeform_notes".
   - "document_summary": 1 concise sentence summarizing what was detected (e.g., supplier/date/currency or layout notes, max 200 chars).
5. Multilingual column clues:
   - Name: Name, Product, Item, Description, Designation, Izina, Igicuruzwa, Produit
   - Quantity: Qty, Qte, Quantity, Stock, Count, Ingano, Umubare
   - Buying: Buy, Buying, Cost, BP, Unit Cost, Ranguye, Ikiguzi, Kugura, PA, Prix d'achat
   - Selling: Sell, Selling, Price, SP, Retail, Kugurisha, Igiciro, PV, Prix de vente
   - Extra: Min, Threshold, Reorder, Alert, Category, Brand, SKU, Code, Barcode, Expiry, Exp, Note

Return ONLY valid JSON:
{
  "detected_structure": "string",
  "document_summary": "string | null",
  "items": [...],
  "unreadable_reason": "string | null"
}`;

  const contextHint = existingProductNames.length > 0
    ? `Existing shop product names (use for spelling reference only if clearly matching an entry): ${existingProductNames.slice(0, 80).join(', ')}`
    : '';

  try {
    const completionResult =
      parsedInput.mode === 'image'
        ? await requestGroqCompletion({
            models: CANDIDATE_VISION_MODELS,
            cachedModel: cachedWorkingVisionModel,
            setCachedModel: (m) => {
              cachedWorkingVisionModel = m;
            },
            systemPrompt,
            userContent: [
              {
                type: 'text',
                text: [
                  `Automatically detect the layout and extract all products, quantities, units, buying prices, selling prices, and any additional details for shop in ${parsedInput.village || 'Rwanda'}.`,
                  contextHint,
                ]
                  .filter(Boolean)
                  .join('\n'),
              },
              { type: 'image_url', image_url: { url: parsedInput.dataUrl! } },
            ],
          })
        : await requestGroqCompletion({
            models: CANDIDATE_TEXT_MODELS,
            cachedModel: cachedWorkingTextModel,
            setCachedModel: (m) => {
              cachedWorkingTextModel = m;
            },
            systemPrompt,
            userContent: [
              `Shop location: ${parsedInput.village || 'Rwanda'}`,
              contextHint,
              '--- SHOP DATA INPUT START ---',
              parsedInput.textData!,
              '--- SHOP DATA INPUT END ---',
            ]
              .filter(Boolean)
              .join('\n'),
          });

    if (!completionResult.ok) {
      console.error('Groq scanner failed', {
        mode: parsedInput.mode,
        status: completionResult.response?.status,
        body: completionResult.errorText,
      });
      return NextResponse.json(
        {
          ok: false,
          message:
            completionResult.response?.status === 429
              ? 'AI Scanner is temporarily busy. Please wait a few seconds and try again.'
              : 'Could not analyze the shop data right now. Please try again.',
        },
        { status: completionResult.response?.status === 429 ? 503 : 502 }
      );
    }

    const completion = (await completionResult.response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const rawContent = completion.choices?.[0]?.message?.content;
    if (typeof rawContent !== 'string' || !rawContent.trim()) {
      return NextResponse.json(
        { ok: false, message: 'AI Scanner returned an empty response. Please try again.' },
        { status: 502 }
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawContent);
    } catch {
      console.error('Groq scanner returned invalid JSON', rawContent);
      return NextResponse.json(
        { ok: false, message: 'Could not parse AI output. Please try again with clearer input.' },
        { status: 502 }
      );
    }

    const validated = ScannerResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      console.error('Groq scanner schema mismatch', validated.error);
      return NextResponse.json(
        { ok: false, message: 'AI response format was invalid. Please try again.' },
        { status: 502 }
      );
    }

    const items = validated.data.items.map((item) => {
      const unit = sanitizeUnit(item.unit, item.name);
      let quantity = normalizeNumber(item.quantity);
      if (quantity !== null && isDiscreteProductUnit(unit)) {
        quantity = Math.max(0, Math.round(quantity));
      }

      const rawTotalCost = normalizeNumber(item.total_cost);
      let rawBuying = normalizeNumber(item.buying_price);
      if (rawBuying === null && rawTotalCost !== null && quantity !== null && quantity > 0) {
        rawBuying = rawTotalCost / quantity;
      }
      const rawSelling = normalizeNumber(item.selling_price);
      const rawThreshold = normalizeNumber(item.low_stock_threshold);

      const buying_price = rawBuying !== null ? Math.round(rawBuying) : null;
      const selling_price = rawSelling !== null ? Math.round(rawSelling) : null;
      const low_stock_threshold = rawThreshold !== null ? Math.round(rawThreshold) : null;

      return {
        name: item.name.trim(),
        quantity,
        unit,
        buying_price,
        selling_price,
        total_cost: rawTotalCost !== null ? Math.round(rawTotalCost) : null,
        low_stock_threshold,
        category: item.category || null,
        brand: item.brand || null,
        sku: item.sku || null,
        notes: item.notes || null,
        estimated_price: selling_price ?? buying_price ?? 0,
        confidence: typeof item.confidence === 'number' ? Number(item.confidence.toFixed(2)) : 0.85,
        raw_line: item.raw_line ?? null,
      };
    });

    const creditUsage = items.length > 0
      ? await consumeShopAiCredits(session.shopId, feature)
      : { credits_used: 0, credits_remaining: creditCheck.remaining };

    return NextResponse.json({
      ok: true,
      mode: parsedInput.mode,
      model: completionResult.model,
      detected_structure: validated.data.detected_structure ?? null,
      document_summary: validated.data.document_summary ?? null,
      credits_used: creditUsage.credits_used,
      credits_remaining: creditUsage.credits_remaining,
      items,
      unreadable_reason: items.length === 0 ? (validated.data.unreadable_reason ?? null) : null,
    });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'AbortError';
    console.error('Scanner parse failed', isTimeout ? 'timeout' : error);
    return NextResponse.json(
      {
        ok: false,
        message: isTimeout
          ? 'Scan timed out. Please try again.'
          : 'Shop data analysis failed. Please try again.',
      },
      { status: isTimeout ? 504 : 500 }
    );
  }
}
