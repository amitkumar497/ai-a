export type ClassGroup = '1-5' | '6-8' | '9-10' | '11-12';
export type BoardType = 'CBSE' | 'ICSE' | 'State Board' | 'NCERT';
export type LanguageMode = 'English' | 'Hindi' | 'Bilingual';
export type AvatarPersona = 'male' | 'female';
export type PlanId = 'free' | 'student' | 'premium' | 'family';
export type AvatarExpression = 'friendly' | 'explaining' | 'encouraging' | 'thinking';

export interface SubjectInfo {
  id: string;
  name: string;
  hindiName: string;
  tagline: string;
  samplePrompt: string;
  accentHex: string;
}

export const SUBJECTS: SubjectInfo[] = [
  {
    id: 'Mathematics',
    name: 'Mathematics',
    hindiName: 'गणित',
    tagline: 'Algebra, Geometry, Calculus & Problem Solving',
    samplePrompt: 'Explain how to solve quadratic equations by completing the square with an example.',
    accentHex: '#2563EB',
  },
  {
    id: 'Physics',
    name: 'Physics',
    hindiName: 'भौतिक विज्ञान',
    tagline: 'Mechanics, Optics, Electricity & Laws of Motion',
    samplePrompt: 'Explain Newton’s Second Law of Motion with a real-life cricket ball example.',
    accentHex: '#4F46E5',
  },
  {
    id: 'Chemistry',
    name: 'Chemistry',
    hindiName: 'रसायन विज्ञान',
    tagline: 'Atoms, Reactions, Periodic Table & Organic Chemistry',
    samplePrompt: 'Why do ionic compounds have high melting points compared to covalent compounds?',
    accentHex: '#7C3AED',
  },
  {
    id: 'Biology',
    name: 'Biology',
    hindiName: 'जीव विज्ञान',
    tagline: 'Cells, Genetics, Human Physiology & Ecology',
    samplePrompt: 'Explain photosynthesis step by step including light and dark reactions.',
    accentHex: '#0284C7',
  },
  {
    id: 'English',
    name: 'English',
    hindiName: 'अंग्रेज़ी',
    tagline: 'Grammar, Comprehension, Essay Writing & Literature',
    samplePrompt: 'Teach me the difference between active and passive voice with 4 clear examples.',
    accentHex: '#2563EB',
  },
  {
    id: 'Hindi',
    name: 'Hindi',
    hindiName: 'हिंदी',
    tagline: 'व्याकरण, गद्य-पद्य, निबंध एवं संवाद लेखन',
    samplePrompt: 'समास के प्रमुख प्रकार उदाहरण सहित सरल भाषा में समझाइए।',
    accentHex: '#7C3AED',
  },
  {
    id: 'Computer Science',
    name: 'Computer Science',
    hindiName: 'कंप्यूटर विज्ञान',
    tagline: 'Algorithms, Python, Data Structures & Web Logic',
    samplePrompt: 'Explain how binary search works and why its time complexity is O(log n).',
    accentHex: '#4F46E5',
  },
  {
    id: 'General Knowledge',
    name: 'General Knowledge',
    hindiName: 'सामान्य ज्ञान',
    tagline: 'Science Facts, Geography, World History & Current Affairs',
    samplePrompt: 'Explain how tectonic plates form mountain ranges like the Himalayas.',
    accentHex: '#0284C7',
  },
  {
    id: 'Social Science',
    name: 'Social Science',
    hindiName: 'सामाजिक विज्ञान',
    tagline: 'History, Civics, Constitution & Economics',
    samplePrompt: 'Explain the three branches of Indian democracy and how checks and balances work.',
    accentHex: '#6D28D9',
  },
];

export const CLASS_GROUPS: { id: ClassGroup; label: string; ageBand: string; pedagogy: string }[] = [
  {
    id: '1-5',
    label: 'Class 1 to 5',
    ageBand: 'Ages 6–10',
    pedagogy: 'Playful storytelling, simple words, everyday visual analogies, and encouraging tone.',
  },
  {
    id: '6-8',
    label: 'Class 6 to 8',
    ageBand: 'Ages 11–13',
    pedagogy: 'Clear concept building, step-by-step reasoning, intuitive diagrams, and foundational formulas.',
  },
  {
    id: '9-10',
    label: 'Class 9 to 10',
    ageBand: 'Ages 14–15',
    pedagogy: 'Board exam clarity, structured derivations, solved numericals, and key definitions.',
  },
  {
    id: '11-12',
    label: 'Class 11 to 12',
    ageBand: 'Ages 16–18',
    pedagogy: 'Rigorous analytical depth, formal equations, conceptual proofs, and competitive readiness.',
  },
];

export const BOARDS: BoardType[] = ['CBSE', 'ICSE', 'State Board', 'NCERT'];

export interface PlanDefinition {
  id: PlanId;
  name: string;
  priceInr: number;
  billingLabel: string;
  aiDailyLimit: number;
  cameraDailyLimit: number;
  quizDailyLimit: number;
  features: string[];
  highlighted?: boolean;
}

export const SUBSCRIPTION_PLANS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Free Plan',
    priceInr: 0,
    billingLabel: '₹0 / forever',
    aiDailyLimit: 8,
    cameraDailyLimit: 3,
    quizDailyLimit: 2,
    features: [
      'Limited AI teacher questions (8/day)',
      'Limited camera homework scans (3/day)',
      'Basic 3D AI Avatar Teacher access',
      'English & Hindi text explanations',
    ],
  },
  {
    id: 'student',
    name: 'Student Plan',
    priceInr: 99,
    billingLabel: '₹99 / month',
    aiDailyLimit: 60,
    cameraDailyLimit: 20,
    quizDailyLimit: 15,
    features: [
      '60 daily AI Avatar Teacher sessions',
      '20 daily AI Camera Question scans',
      'Live Voice Teacher in Hindi & English',
      'Saved questions & full learning history',
    ],
  },
  {
    id: 'premium',
    name: 'Premium Plan',
    priceInr: 199,
    billingLabel: '₹199 / month',
    aiDailyLimit: 500,
    cameraDailyLimit: 150,
    quizDailyLimit: 100,
    highlighted: true,
    features: [
      'Unlimited-tier AI Avatar & Voice tutoring',
      'Priority AI Camera diagram & math solver',
      'Unlimited Daily Tests & Practice Quizzes',
      'Detailed exam performance analytics',
    ],
  },
  {
    id: 'family',
    name: 'Family Plan',
    priceInr: 299,
    billingLabel: '₹299 / month',
    aiDailyLimit: 1200,
    cameraDailyLimit: 400,
    quizDailyLimit: 300,
    features: [
      'All Premium features for up to 4 learners',
      'Cross-class support (Class 1 to Class 12)',
      'Parent safety controls & progress digest',
      'Priority Gemini AI voice synthesis',
    ],
  },
];

export function getPlanById(planId: string): PlanDefinition {
  return SUBSCRIPTION_PLANS.find((p) => p.id === planId) ?? SUBSCRIPTION_PLANS[0];
}

export function checkQuotaExceeded(
  planId: PlanId,
  feature: 'tutor' | 'camera' | 'quiz',
  usedToday: number,
): { allowed: boolean; limit: number; remaining: number } {
  const plan = getPlanById(planId);
  const limit =
    feature === 'tutor'
      ? plan.aiDailyLimit
      : feature === 'camera'
        ? plan.cameraDailyLimit
        : plan.quizDailyLimit;
  const remaining = Math.max(0, limit - usedToday);
  return {
    allowed: usedToday < limit,
    limit,
    remaining,
  };
}

const UNSAFE_PATTERNS: RegExp[] = [
  /\b(suicide|self[- ]?harm|kill myself|bomb making|how to make explosives|weapon blueprint)\b/i,
  /\b(porn|explicit sex|nsfw|erotic|nude)\b/i,
  /\b(hack into|steal password|credit card fraud|malware payload)\b/i,
];

export function evaluateChildSafety(text: string): { safe: boolean; reason?: string } {
  const cleaned = text.trim();
  if (!cleaned) {
    return { safe: false, reason: 'Please enter a valid educational question.' };
  }
  for (const pattern of UNSAFE_PATTERNS) {
    if (pattern.test(cleaned)) {
      return {
        safe: false,
        reason:
          'AMIT EDU AI is a child-safe learning space. Please ask school, science, math, language, or general knowledge questions.',
      };
    }
  }
  return { safe: true };
}

export interface QuizQuestionInput {
  correctIndex: number;
}

export function calculateQuizResult(
  questions: QuizQuestionInput[],
  selectedIndices: (number | null)[],
): { score: number; totalQuestions: number; accuracy: number } {
  const totalQuestions = questions.length;
  if (totalQuestions === 0) {
    return { score: 0, totalQuestions: 0, accuracy: 0 };
  }
  let score = 0;
  for (let i = 0; i < totalQuestions; i++) {
    if (selectedIndices[i] === questions[i].correctIndex) {
      score += 1;
    }
  }
  const accuracy = Math.round((score / totalQuestions) * 1000) / 10;
  return { score, totalQuestions, accuracy };
}

export function buildTeacherSystemPrompt(params: {
  persona: AvatarPersona;
  classGroup: ClassGroup;
  board: BoardType;
  subject: string;
  language: LanguageMode;
  childSafeMode: boolean;
}): string {
  const teacherName = params.persona === 'male' ? 'Prof. Amit' : 'Dr. Priya';
  const classInfo = CLASS_GROUPS.find((c) => c.id === params.classGroup) ?? CLASS_GROUPS[1];
  const languageDirective =
    params.language === 'Hindi'
      ? 'Respond primarily in clear, warm, natural Hindi (Devanagari script) with simple technical terms.'
      : params.language === 'Bilingual'
        ? 'Respond in friendly Hinglish / Bilingual style: explain concepts in clear English paired with helpful Hindi explanations so Indian school students grasp every detail effortlessly.'
        : 'Respond in clear, warm, encouraging English suitable for students.';

  return [
    `You are ${teacherName}, the lead AI Avatar Teacher at AMIT EDU AI ("Your Personal AI Teacher – Learn Anything, Anywhere").`,
    `Student Profile: ${classInfo.label} (${classInfo.ageBand}), ${params.board} curriculum, Subject: ${params.subject}.`,
    `Pedagogical Style: ${classInfo.pedagogy}`,
    languageDirective,
    params.childSafeMode
      ? 'CHILD SAFETY SHIELD ACTIVE: Keep every explanation strictly age-appropriate, wholesome, encouraging, and educational. Decline unsafe or adult topics gently.'
      : 'Maintain an academic, supportive, and safe classroom tone.',
    'Teach like a real caring human teacher: break hard ideas into intuitive steps, show relevant formulas cleanly, and always give relatable everyday examples.',
  ].join('\n');
}

export function computeLipSyncAmplitude(timeSeconds: number, isSpeaking: boolean, audioLevel = 0): number {
  if (!isSpeaking) return 0;
  if (audioLevel > 0.02) {
    return Math.min(1, Math.max(0, audioLevel * 1.45));
  }
  const syllableWave =
    0.45 +
    0.3 * Math.sin(timeSeconds * 16.5) +
    0.2 * Math.sin(timeSeconds * 27.3 + 0.8);
  return Math.min(1, Math.max(0.08, syllableWave));
}
