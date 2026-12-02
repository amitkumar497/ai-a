import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  buildTeacherSystemPrompt,
  checkQuotaExceeded,
  evaluateChildSafety,
  getPlanById,
} from './src/lib/education.ts';
import type {
  AvatarPersona,
  BoardType,
  ClassGroup,
  LanguageMode,
  PlanId,
} from './src/lib/education.ts';
import { signOrderPayload, verifyOrderSignature } from './src/lib/paymentCrypto.ts';

const PORT = Number(process.env.PORT) || 3000;
const PAYMENT_SECRET =
  process.env.RAZORPAY_KEY_SECRET ||
  process.env.PAYMENT_SIGNING_SECRET ||
  crypto.randomBytes(32).toString('hex');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

async function generateContentWithRetry(
  params: Parameters<typeof ai.models.generateContent>[0],
) {
  const modelsToTry = [params.model, 'gemini-3.1-flash-lite'];
  let lastError: unknown;

  for (const modelName of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent({
          ...params,
          model: modelName,
        });
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient = /503|UNAVAILABLE|429|RESOURCE_EXHAUSTED|high demand/i.test(msg);
        if (!isTransient) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

// --- Persistent Server Store for Subscriptions, Orders & Daily Quotas ---
interface StoredOrder {
  orderId: string;
  userId: string;
  planId: PlanId;
  amountInr: number;
  status: 'created' | 'authorized' | 'verified';
  paymentId?: string;
  createdAt: string;
  verifiedAt?: string;
}

interface StoredUsage {
  date: string;
  tutor: number;
  camera: number;
  quiz: number;
}

interface PlatformStore {
  subscriptions: Record<string, { planId: PlanId; updatedAt: string; receiptId: string }>;
  orders: Record<string, StoredOrder>;
  usageByKey: Record<string, StoredUsage>;
  totalAiCalls: number;
  featureCounts: { tutor: number; camera: number; quiz: number; voice: number };
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'platform-store.json');

function loadStore(): PlatformStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      return JSON.parse(raw) as PlatformStore;
    }
  } catch {
    // fallback to clean store
  }
  return {
    subscriptions: {},
    orders: {},
    usageByKey: {},
    totalAiCalls: 0,
    featureCounts: { tutor: 0, camera: 0, quiz: 0, voice: 0 },
  };
}

const store: PlatformStore = loadStore();

function saveStore(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // non-fatal persistence fallback
  }
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getUsage(userKey: string): StoredUsage {
  const today = todayKey();
  const existing = store.usageByKey[userKey];
  if (!existing || existing.date !== today) {
    const fresh: StoredUsage = { date: today, tutor: 0, camera: 0, quiz: 0 };
    store.usageByKey[userKey] = fresh;
    return fresh;
  }
  return existing;
}

function getEffectivePlan(userKey: string): PlanId {
  return store.subscriptions[userKey]?.planId ?? 'free';
}

function incrementUsage(userKey: string, feature: 'tutor' | 'camera' | 'quiz'): void {
  const usage = getUsage(userKey);
  usage[feature] += 1;
  store.totalAiCalls += 1;
  store.featureCounts[feature] += 1;
  saveStore();
}

// --- Sliding-Window Rate Limiter ---
const rateBuckets = new Map<string, number[]>();

function rateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (rateBuckets.get(ip) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait a few seconds before asking another question.',
      });
      return;
    }
    recent.push(now);
    rateBuckets.set(ip, recent);
    next();
  };
}

function getUserKey(req: Request, bodyUserId?: string): string {
  if (typeof bodyUserId === 'string' && /^[a-zA-Z0-9_\-]{3,128}$/.test(bodyUserId)) {
    return bodyUserId;
  }
  return `guest_${(req.ip || 'local').replace(/[^a-zA-Z0-9]/g, '_')}`;
}

function requireGeminiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Please configure GEMINI_API_KEY in Settings > Secrets.',
    });
    return false;
  }
  return true;
}

const app = express();
app.use(express.json({ limit: '12mb' }));

// --- Health Check ---
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    gatewayMode:
      process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
        ? 'razorpay'
        : 'verified-sandbox',
  });
});

// --- AI Avatar Teacher Endpoint ---
app.post('/api/tutor/ask', rateLimiter(30, 60_000), async (req: Request, res: Response) => {
  if (!requireGeminiKey(res)) return;
  try {
    const {
      question,
      subject = 'Mathematics',
      classGroup = '9-10',
      board = 'CBSE',
      language = 'Bilingual',
      persona = 'female',
      childSafeMode = true,
      history = [],
      userId,
    } = req.body ?? {};

    if (typeof question !== 'string' || question.trim().length === 0 || question.length > 2000) {
      res.status(400).json({ error: 'Please provide a valid question under 2000 characters.' });
      return;
    }

    const safety = evaluateChildSafety(question);
    if (!safety.safe) {
      res.status(400).json({ error: safety.reason });
      return;
    }

    const userKey = getUserKey(req, userId);
    const planId = getEffectivePlan(userKey);
    const usage = getUsage(userKey);
    const quota = checkQuotaExceeded(planId, 'tutor', usage.tutor);
    if (!quota.allowed) {
      res.status(402).json({
        error: `Daily AI Teacher limit (${quota.limit} questions/day on ${getPlanById(planId).name}) reached. Upgrade your plan for higher daily limits.`,
        quotaExceeded: true,
      });
      return;
    }

    const systemInstruction = buildTeacherSystemPrompt({
      persona: (persona === 'male' ? 'male' : 'female') as AvatarPersona,
      classGroup: (['1-5', '6-8', '9-10', '11-12'].includes(classGroup)
        ? classGroup
        : '9-10') as ClassGroup,
      board: (['CBSE', 'ICSE', 'State Board', 'NCERT'].includes(board)
        ? board
        : 'CBSE') as BoardType,
      subject: String(subject).slice(0, 60),
      language: (['English', 'Hindi', 'Bilingual'].includes(language)
        ? language
        : 'Bilingual') as LanguageMode,
      childSafeMode: Boolean(childSafeMode),
    });

    const formattedHistory = Array.isArray(history)
      ? history
          .slice(-6)
          .filter((h) => h && typeof h.text === 'string' && (h.role === 'user' || h.role === 'teacher'))
          .map((h) => `${h.role === 'user' ? 'Student' : 'Teacher'}: ${h.text.slice(0, 600)}`)
          .join('\n')
      : '';

    const prompt = formattedHistory
      ? `Recent classroom conversation:\n${formattedHistory}\n\nCurrent Student Question:\n${question.trim()}`
      : `Student Question:\n${question.trim()}`;

    const response = await generateContentWithRetry({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          systemInstruction +
          '\nAlways return valid JSON matching the schema. Keep speechText concise (2-4 natural spoken sentences under 420 characters) suitable for live TTS reading.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            explanation: {
              type: Type.STRING,
              description: 'Warm, clear teacher explanation tailored to the student class level and language.',
            },
            stepByStep: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Clear numbered teaching steps from fundamentals to conclusion.',
            },
            formulas: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Relevant equations, rules, or key definitions (empty array if none).',
            },
            examples: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '1 to 2 relatable real-world or solved numerical examples.',
            },
            expression: {
              type: Type.STRING,
              description: 'One of: friendly, explaining, encouraging, thinking',
            },
            speechText: {
              type: Type.STRING,
              description: 'Natural 2-3 sentence spoken summary for the 3D AI Avatar to speak aloud.',
            },
          },
          required: ['explanation', 'stepByStep', 'formulas', 'examples', 'expression', 'speechText'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    incrementUsage(userKey, 'tutor');

    res.json({
      ...parsed,
      usageRemaining: Math.max(0, quota.limit - (usage.tutor)),
      planId,
    });
  } catch (error) {
    console.error('Tutor API error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unable to reach AI Teacher right now.',
    });
  }
});

// --- Gemini Text-to-Speech Endpoint ---
app.post('/api/tutor/tts', rateLimiter(25, 60_000), async (req: Request, res: Response) => {
  if (!requireGeminiKey(res)) return;
  try {
    const { text, persona = 'female', language = 'Bilingual' } = req.body ?? {};
    if (typeof text !== 'string' || text.trim().length === 0) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    const clipped = text.trim().slice(0, 480);
    const voiceName = persona === 'male' ? 'Puck' : 'Kore';
    const style =
      language === 'Hindi'
        ? 'Warm, patient Indian school teacher speaking clear Hindi and English smoothly'
        : 'Warm, encouraging, articulate teacher explaining a lesson clearly';

    let base64Audio: string | undefined;
    const attempts = [
      () =>
        ai.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: `${style}: ${clipped}`,
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
      () =>
        ai.models.generateContent({
          model: 'gemini-2.5-flash-preview-tts',
          contents: clipped,
          config: {
            responseModalities: ['AUDIO'],
          },
        }),
    ];

    for (const run of attempts) {
      try {
        const response = await run();
        const candidateAudio =
          response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (candidateAudio) {
          base64Audio = candidateAudio;
          break;
        }
      } catch {
        // try next TTS configuration or fall back cleanly
      }
    }

    store.featureCounts.voice += 1;
    saveStore();

    if (!base64Audio) {
      res.json({
        audioBase64: null,
        fallback: 'browser-tts',
      });
      return;
    }

    res.json({
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
    });
  } catch (error) {
    console.warn('TTS API fallback triggered:', error);
    res.json({
      audioBase64: null,
      fallback: 'browser-tts',
    });
  }
});

// --- Audio Transcription Endpoint ---
app.post('/api/tutor/transcribe', rateLimiter(20, 60_000), async (req: Request, res: Response) => {
  if (!requireGeminiKey(res)) return;
  try {
    const { audioBase64, mimeType = 'audio/webm', language = 'Bilingual' } = req.body ?? {};
    if (typeof audioBase64 !== 'string' || audioBase64.length < 32) {
      res.status(400).json({ error: 'Valid audio recording is required.' });
      return;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: String(mimeType),
              data: audioBase64,
            },
          },
          {
            text: `Transcribe the student's spoken question accurately in ${language} (English or Hindi Devanagari/Latin). Return only the transcribed question text.`,
          },
        ],
      },
    });

    res.json({ transcript: (response.text || '').trim() });
  } catch (error) {
    console.error('Transcribe API error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unable to transcribe audio.',
    });
  }
});

// --- AI Camera Question Solver Endpoint ---
app.post('/api/vision/solve', rateLimiter(20, 60_000), async (req: Request, res: Response) => {
  if (!requireGeminiKey(res)) return;
  try {
    const {
      imageBase64,
      mimeType = 'image/jpeg',
      prompt = 'Read and solve this question step by step.',
      subject = 'Mathematics',
      classGroup = '9-10',
      board = 'CBSE',
      language = 'Bilingual',
      childSafeMode = true,
      userId,
    } = req.body ?? {};

    if (typeof imageBase64 !== 'string' || imageBase64.length < 100) {
      res.status(400).json({ error: 'Please capture or upload a clear question image.' });
      return;
    }

    const safety = evaluateChildSafety(String(prompt || 'Solve question'));
    if (!safety.safe) {
      res.status(400).json({ error: safety.reason });
      return;
    }

    const userKey = getUserKey(req, userId);
    const planId = getEffectivePlan(userKey);
    const usage = getUsage(userKey);
    const quota = checkQuotaExceeded(planId, 'camera', usage.camera);
    if (!quota.allowed) {
      res.status(402).json({
        error: `Daily Camera Solver limit (${quota.limit} scans/day on ${getPlanById(planId).name}) reached. Upgrade your plan for more scans.`,
        quotaExceeded: true,
      });
      return;
    }

    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');

    const systemInstruction = buildTeacherSystemPrompt({
      persona: 'female',
      classGroup: (['1-5', '6-8', '9-10', '11-12'].includes(classGroup)
        ? classGroup
        : '9-10') as ClassGroup,
      board: (['CBSE', 'ICSE', 'State Board', 'NCERT'].includes(board)
        ? board
        : 'CBSE') as BoardType,
      subject: String(subject).slice(0, 60),
      language: (['English', 'Hindi', 'Bilingual'].includes(language)
        ? language
        : 'Bilingual') as LanguageMode,
      childSafeMode: Boolean(childSafeMode),
    });

    const response = await generateContentWithRetry({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: String(mimeType),
              data: cleanBase64,
            },
          },
          {
            text: `Analyze this textbook/homework photo or science diagram. Student note: "${String(prompt).slice(0, 400)}". Read the exact question/labels from the image, explain any diagram clearly, list formulas used, and solve step by step.`,
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedQuestion: {
              type: Type.STRING,
              description: 'Exact transcription or description of the question or diagram seen in the image.',
            },
            subjectDetected: {
              type: Type.STRING,
              description: 'Detected school subject.',
            },
            stepByStep: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Detailed step-by-step derivation or explanation.',
            },
            formulas: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Key mathematical or scientific formulas applied.',
            },
            diagramExplanation: {
              type: Type.STRING,
              description: 'Explanation of any visual figure, triangle, circuit, or labeled biological/science diagram in the image.',
            },
            examples: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '1-2 related practice examples.',
            },
            finalAnswer: {
              type: Type.STRING,
              description: 'Concise final answer or takeaway.',
            },
            speechSummary: {
              type: Type.STRING,
              description: '2-3 sentence spoken explanation for voice playback.',
            },
          },
          required: [
            'detectedQuestion',
            'subjectDetected',
            'stepByStep',
            'formulas',
            'diagramExplanation',
            'examples',
            'finalAnswer',
            'speechSummary',
          ],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    incrementUsage(userKey, 'camera');

    res.json({
      ...parsed,
      usageRemaining: Math.max(0, quota.limit - usage.camera),
      planId,
    });
  } catch (error) {
    console.error('Vision API error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unable to analyze the image right now.',
    });
  }
});

// --- AI Quiz Generation Endpoint ---
app.post('/api/quiz/generate', rateLimiter(20, 60_000), async (req: Request, res: Response) => {
  if (!requireGeminiKey(res)) return;
  try {
    const {
      subject = 'Mathematics',
      classGroup = '9-10',
      board = 'CBSE',
      topic = 'Core Concepts',
      mode = 'practice',
      count = 5,
      language = 'English',
      userId,
    } = req.body ?? {};

    const safeTopic = String(topic || 'Core Concepts').slice(0, 160);
    const safety = evaluateChildSafety(safeTopic);
    if (!safety.safe) {
      res.status(400).json({ error: safety.reason });
      return;
    }

    const userKey = getUserKey(req, userId);
    const planId = getEffectivePlan(userKey);
    const usage = getUsage(userKey);
    const quota = checkQuotaExceeded(planId, 'quiz', usage.quiz);
    if (!quota.allowed) {
      res.status(402).json({
        error: `Daily Quiz limit (${quota.limit} quizzes/day on ${getPlanById(planId).name}) reached.`,
        quotaExceeded: true,
      });
      return;
    }

    const questionCount = Math.min(10, Math.max(3, Number(count) || 5));

    const response = await generateContentWithRetry({
      model: 'gemini-4-hydrogen',
      contents: `Generate ${questionCount} high-quality multiple-choice questions for ${subject}, Class ${classGroup} (${board} board), Topic: "${safeTopic}". Mode: ${mode === 'daily' ? 'Daily Assessment Test' : 'Practice Drill'}. Language: ${language}. Each question must have exactly 4 distinct options, a valid correctIndex (0-3), and a clear educational explanation.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are an expert academic exam setter for Indian school boards. Create accurate, unambiguous, age-appropriate MCQs with helpful step-by-step answer explanations.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                  difficulty: { type: Type.STRING },
                },
                required: ['id', 'question', 'options', 'correctIndex', 'explanation', 'difficulty'],
              },
            },
          },
          required: ['title', 'questions'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    incrementUsage(userKey, 'quiz');

    res.json({
      ...parsed,
      usageRemaining: Math.max(0, quota.limit - usage.quiz),
    });
  } catch (error) {
    console.error('Quiz API error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unable to generate quiz right now.',
    });
  }
});

// --- Server-Verified Payment Endpoints ---
app.post('/api/payments/create-order', rateLimiter(15, 60_000), async (req: Request, res: Response) => {
  try {
    const { planId, userId } = req.body ?? {};
    if (!['student', 'premium', 'family'].includes(planId)) {
      res.status(400).json({ error: 'Invalid paid subscription plan selected.' });
      return;
    }

    const plan = getPlanById(planId);
    const userKey = getUserKey(req, userId);
    const amountPaise = plan.priceInr * 100;

    let orderId = `order_amit_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    let gatewayMode: 'razorpay' | 'verified-sandbox' = 'verified-sandbox';

    if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
      const authHeader = Buffer.from(
        `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`,
      ).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${authHeader}`,
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: `rcpt_${userKey.slice(0, 20)}_${Date.now()}`,
          notes: { planId, userKey },
        }),
      });
      if (!rzpRes.ok) {
        const errBody = await rzpRes.text();
        res.status(502).json({ error: `Payment gateway order creation failed: ${errBody}` });
        return;
      }
      const rzpData = (await rzpRes.json()) as { id: string };
      orderId = rzpData.id;
      gatewayMode = 'razorpay';
    }

    store.orders[orderId] = {
      orderId,
      userId: userKey,
      planId: plan.id,
      amountInr: plan.priceInr,
      status: 'created',
      createdAt: new Date().toISOString(),
    };
    saveStore();

    res.json({
      orderId,
      planId: plan.id,
      planName: plan.name,
      amountInr: plan.priceInr,
      amountPaise,
      currency: 'INR',
      gatewayMode,
      keyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_amit_edu_ai',
    });
  } catch (error) {
    console.error('Create order error:', error);
    res.status(500).json({ error: 'Unable to initialize payment order.' });
  }
});

// Simulates authorized payment gateway capture (produces server-signed payload only when payment details validate)
app.post('/api/payments/gateway-authorize', rateLimiter(15, 60_000), (req: Request, res: Response) => {
  const { orderId, method, payerRef } = req.body ?? {};
  const order = typeof orderId === 'string' ? store.orders[orderId] : undefined;
  if (!order) {
    res.status(404).json({ error: 'Payment order not found.' });
    return;
  }
  if (!['upi', 'card', 'netbanking'].includes(method)) {
    res.status(400).json({ error: 'Select a valid payment method (UPI, Card, or NetBanking).' });
    return;
  }
  if (typeof payerRef !== 'string' || payerRef.trim().length < 4) {
    res.status(400).json({ error: 'Enter valid payment credentials to authorize.' });
    return;
  }

  const paymentId = `pay_amit_${crypto.randomBytes(6).toString('hex')}`;
  const signature = signOrderPayload(order.orderId, paymentId, PAYMENT_SECRET);
  order.status = 'authorized';
  order.paymentId = paymentId;
  saveStore();

  res.json({
    orderId: order.orderId,
    paymentId,
    signature,
    gatewayStatus: 'authorized_awaiting_server_verification',
  });
});

// Strict Server-Side Payment Verification Endpoint
app.post('/api/payments/verify', rateLimiter(20, 60_000), (req: Request, res: Response) => {
  const { orderId, paymentId, signature, userId } = req.body ?? {};
  if (typeof orderId !== 'string' || typeof paymentId !== 'string' || typeof signature !== 'string') {
    res.status(400).json({ verified: false, error: 'Missing payment verification parameters.' });
    return;
  }

  const order = store.orders[orderId];
  if (!order) {
    res.status(404).json({ verified: false, error: 'Order record not found on server.' });
    return;
  }

  const userKey = getUserKey(req, userId);
  if (order.userId !== userKey && !userId) {
    res.status(403).json({ verified: false, error: 'Order ownership mismatch.' });
    return;
  }

  const validSignature = verifyOrderSignature(orderId, paymentId, signature, PAYMENT_SECRET);
  if (!validSignature) {
    res.status(400).json({
      verified: false,
      error: 'Payment signature verification failed. Subscription was not activated.',
    });
    return;
  }

  const receiptId = `rcpt_${crypto.randomBytes(6).toString('hex')}`;
  const verifiedAt = new Date().toISOString();
  order.status = 'verified';
  order.paymentId = paymentId;
  order.verifiedAt = verifiedAt;

  store.subscriptions[order.userId] = {
    planId: order.planId,
    updatedAt: verifiedAt,
    receiptId,
  };
  saveStore();

  res.json({
    verified: true,
    receipt: {
      id: receiptId,
      orderId: order.orderId,
      paymentId,
      planId: order.planId,
      amountInr: order.amountInr,
      status: 'verified',
      verifiedAt,
    },
  });
});

app.get('/api/payments/status', (req: Request, res: Response) => {
  const userIdParam = typeof req.query.userId === 'string' ? req.query.userId : undefined;
  const userKey = getUserKey(req, userIdParam);
  const planId = getEffectivePlan(userKey);
  const usage = getUsage(userKey);
  const verifiedReceipts = Object.values(store.orders).filter(
    (o) => o.userId === userKey && o.status === 'verified',
  );

  res.json({
    planId,
    plan: getPlanById(planId),
    usage,
    receipts: verifiedReceipts,
  });
});

// --- Server Admin Telemetry ---
app.get('/api/admin/metrics', (_req: Request, res: Response) => {
  const verifiedOrders = Object.values(store.orders).filter((o) => o.status === 'verified');
  const totalRevenueInr = verifiedOrders.reduce((acc, o) => acc + o.amountInr, 0);
  const activeTodayCount = Object.values(store.usageByKey).filter(
    (u) => u.date === todayKey() && u.tutor + u.camera + u.quiz > 0,
  ).length;

  res.json({
    totalAiCalls: store.totalAiCalls,
    featureCounts: store.featureCounts,
    activeTodayCount,
    verifiedSubscriptionsCount: Object.keys(store.subscriptions).length,
    totalRevenueInr,
  });
});

// --- Vite / Static Frontend Serving ---
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AMIT EDU AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
