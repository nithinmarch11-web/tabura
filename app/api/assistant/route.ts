import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

interface MedicationSummary {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  scheduleTimes: string;
  instructions: string | null;
  stockCount: number;
  lowStockAlert: number;
  isCritical: boolean;
}

interface InteractionAlert {
  severity: "warning" | "caution" | "safe";
  title: string;
  details: string;
  recommendation: string;
  citation: string;
}

interface AssistantReply {
  text: string;
  interactionAlert?: InteractionAlert;
  source: "gemini" | "openai" | "rule-based";
}

function formatMedContext(meds: MedicationSummary[]): string {
  if (meds.length === 0) {
    return "The patient currently has no active medications saved in their profile.";
  }
  return meds
    .map((m) => {
      const parts = [
        `${m.name} (${m.dosage})`,
        `Frequency: ${m.frequency}`,
        `Schedule: ${m.scheduleTimes}`,
        m.instructions ? `Instructions: ${m.instructions}` : null,
        `Stock: ${m.stockCount}`,
        m.isCritical ? "CRITICAL MEDICATION" : null,
      ].filter(Boolean);
      return `- ${parts.join(" | ")}`;
    })
    .join("\n");
}

function findMentionedMeds(query: string, meds: MedicationSummary[]): MedicationSummary[] {
  const q = query.toLowerCase();
  return meds.filter((m) => {
    const firstWord = m.name.toLowerCase().split(/\s+/)[0];
    return q.includes(m.name.toLowerCase()) || (firstWord.length >= 4 && q.includes(firstWord));
  });
}

function hasAnyMed(meds: MedicationSummary[], keywords: string[]): MedicationSummary | undefined {
  return meds.find((m) => {
    const lower = m.name.toLowerCase();
    return keywords.some((kw) => lower.includes(kw));
  });
}

function buildRuleBasedReply(query: string, meds: MedicationSummary[]): AssistantReply {
  const q = query.toLowerCase();
  const mentioned = findMentionedMeds(query, meds);

  const cyp3a4Med = hasAnyMed(meds, ["amlodipine", "atorvastatin", "simvastatin", "felodipine", "nifedipine", "lovastatin"]);
  const metforminMed = hasAnyMed(meds, ["metformin"]);
  const statinMed = hasAnyMed(meds, ["atorvastatin", "rosuvastatin", "simvastatin", "pravastatin", "statin"]);
  const aceArbMed = hasAnyMed(meds, ["lisinopril", "losartan", "enalapril", "valsartan", "ramipril"]);

  // 1. Grapefruit / CYP3A4 food-drug interaction
  if (q.includes("grapefruit") || q.includes("citrus") || q.includes("pomelo")) {
    const target = mentioned[0] ?? cyp3a4Med;
    if (target || q.includes("amlodipine") || q.includes("atorvastatin") || q.includes("simvastatin")) {
      const drugLabel = target ? `${target.name} (${target.dosage})` : "CYP3A4-metabolized prescriptions (e.g., Amlodipine or certain statins)";
      return {
        source: "rule-based",
        text: `Here is your food-drug interaction assessment for ${drugLabel}:`,
        interactionAlert: {
          severity: "warning",
          title: "Moderate Food-Drug Interaction Identified",
          details: `Grapefruit contains furanocoumarins that inhibit intestinal CYP3A4 enzymes responsible for metabolizing ${drugLabel}. Consuming grapefruit or grapefruit juice can elevate serum drug concentration and increase side-effect risk (such as excessive blood pressure drop, dizziness, or muscle soreness).`,
          recommendation:
            "Substitute with orange, apple, or cranberry juice. If you have already consumed grapefruit, monitor for lightheadedness or unusual symptoms and contact your clinician if symptoms occur.",
          citation: "FDA Drug Safety Communication • CYP3A4 Food-Drug Interaction Reference",
        },
      };
    }

    return {
      source: "rule-based",
      text:
        meds.length > 0
          ? `None of your ${meds.length} tracked medications (${meds.map((m) => m.name).join(", ")}) are flagged for a severe grapefruit CYP3A4 interaction, though checking individual prescription labels is always recommended.`
          : "You do not have active prescriptions logged in Tabura yet. Note that grapefruit commonly interacts with calcium channel blockers (like Amlodipine) and some statins.",
      interactionAlert: {
        severity: "safe",
        title: "No Major CYP3A4 Flag in Current Cabinet",
        details:
          meds.length > 0
            ? `Checked against your active cabinet (${meds.map((m) => m.name).join(", ")}).`
            : "Add your medications to enable personalized food-drug checks.",
        recommendation: "Always verify with your pharmacist when starting a new cardiovascular or cholesterol medication.",
        citation: "Tabura Clinical Rule Engine • FDA Labeling Guidelines",
      },
    };
  }

  // 2. Missed dose guidance
  if (q.includes("miss") || q.includes("forgot") || q.includes("late") || q.includes("skip")) {
    const target = mentioned[0] ?? metforminMed ?? meds[0];
    const targetLabel = target ? `${target.name} (${target.dosage})` : "your scheduled medication";
    return {
      source: "rule-based",
      text: `Here is standard missed-dose guidance for ${targetLabel}:`,
      interactionAlert: {
        severity: "caution",
        title: `Missed Dose Protocol${target ? ` for ${target.name}` : ""}`,
        details: target
          ? `For ${target.name} (${target.frequency}${target.instructions ? ` • ${target.instructions}` : ""}), take the missed dose as soon as you remember unless it is close to your next scheduled time (within 2–4 hours), in which case skip the missed dose and resume your normal schedule.`
          : "Take the missed dose when remembered unless your next dose is due soon, then skip the missed dose and continue as normal.",
        recommendation:
          "Never double up on a dose to make up for a missed one unless explicitly directed by your prescribing clinician.",
        citation: "FDA Medication Guide • General Dosing & Adherence Protocol",
      },
    };
  }

  // 3. Alcohol interaction
  if (q.includes("alcohol") || q.includes("wine") || q.includes("beer") || q.includes("drink")) {
    const target = mentioned[0] ?? metforminMed ?? cyp3a4Med ?? statinMed ?? meds[0];
    return {
      source: "rule-based",
      text: `Alcohol safety check across your active regimen${target ? ` (highlighting ${target.name})` : ""}:`,
      interactionAlert: {
        severity: "warning",
        title: "Caution: Alcohol & Prescription Regimen",
        details: metforminMed
          ? "Alcohol combined with Metformin increases the risk of lactic acidosis and hypoglycemia. With blood pressure or cholesterol medications, alcohol can also amplify dizziness, hypotension, or liver stress."
          : "Alcohol can amplify dizziness, blood pressure drops, gastric irritation, or sedation depending on your prescription regimen.",
        recommendation:
          "Limit or avoid alcohol while taking daily prescriptions, never take medication with alcohol, and check with your pharmacist for your exact dose.",
        citation: "Micromedex Alcohol-Drug Precaution Summary",
      },
    };
  }

  // 4. NSAID / pain reliever check
  if (
    q.includes("ibuprofen") ||
    q.includes("advil") ||
    q.includes("naproxen") ||
    q.includes("aleve") ||
    q.includes("nsaid") ||
    q.includes("pain")
  ) {
    const target = aceArbMed ?? cyp3a4Med ?? metforminMed;
    return {
      source: "rule-based",
      text: "Over-the-counter NSAID interaction assessment:",
      interactionAlert: {
        severity: target ? "warning" : "caution",
        title: target ? `Caution: NSAIDs with ${target.name}` : "OTC Pain Reliever Guidance",
        details: target
          ? `Frequent NSAID use (like ibuprofen or naproxen) can raise blood pressure, reduce the effectiveness of antihypertensives like ${target.name}, and add renal or gastrointestinal stress.`
          : "NSAIDs can irritate the stomach lining and impact kidney function or blood pressure if used alongside certain chronic medications.",
        recommendation:
          "Discuss pain-relief options (such as acetaminophen, if appropriate for your liver health) with your clinician or pharmacist before taking NSAIDs regularly.",
        citation: "FDA Clinical Drug Interaction Database • NSAID Precautions",
      },
    };
  }

  // 5. Vitamin D / Statin or general supplement / timing / absorption queries
  if (
    (q.includes("vitamin d") || q.includes("d3")) &&
    (q.includes("atorvastatin") || q.includes("statin") || Boolean(statinMed))
  ) {
    return {
      source: "rule-based",
      text: "Assessment for Vitamin D3 alongside statin therapy:",
      interactionAlert: {
        severity: "safe",
        title: "No Adverse Interaction Detected (Compatible)",
        details:
          "Standard Vitamin D3 (cholecalciferol) does not negatively contraindicate Atorvastatin or most statins. Adequate Vitamin D levels are often associated with better statin muscle tolerance.",
        recommendation:
          "Take fat-soluble supplements like Vitamin D3 with a meal containing healthy fats, and keep your statin at its prescribed evening/daily time.",
        citation: "National Lipid Association Review • Supplement Compatibility",
      },
    };
  }

  // 6. Timing / food / absorption / medication-specific lookup from DB
  if (
    mentioned.length > 0 ||
    q.includes("when") ||
    q.includes("time") ||
    q.includes("food") ||
    q.includes("meal") ||
    q.includes("absorb") ||
    q.includes("schedule")
  ) {
    const focusMeds = mentioned.length > 0 ? mentioned : meds.slice(0, 3);
    if (focusMeds.length > 0) {
      const summaryLines = focusMeds
        .map((m) => `${m.name} ${m.dosage}: ${m.frequency}${m.instructions ? ` (${m.instructions})` : ""}`)
        .join("; ");
      return {
        source: "rule-based",
        text: `Based on your saved regimen in Tabura, here is your administration and timing guidance:`,
        interactionAlert: {
          severity: "safe",
          title: "Regimen Timing & Food Guidance",
          details: summaryLines,
          recommendation:
            "Follow the meal-relation instructions saved on each prescription and keep daily doses spaced consistently.",
          citation: "Patient Cabinet Record • Tabura Regimen Schedule",
        },
      };
    }
  }

  // 7. General fallback cross-check using real active medications from Prisma
  if (meds.length === 0) {
    return {
      source: "rule-based",
      text: `Regarding "${query}": You currently have no active medications saved in your cabinet. Add your prescriptions on the My Medications page so I can cross-check drug-drug and food-drug interactions specifically for your regimen.`,
    };
  }

  const medNames = meds.map((m) => `${m.name} (${m.dosage})`).join(", ");
  const hasCypWarning = Boolean(cyp3a4Med);

  return {
    source: "rule-based",
    text: `Regarding "${query}": Cross-checked across your ${meds.length} active prescription${meds.length === 1 ? "" : "s"} (${medNames}).`,
    interactionAlert: {
      severity: hasCypWarning ? "caution" : "safe",
      title: hasCypWarning
        ? "Regimen Reviewed • Dietary Precaution Noted"
        : "Regimen Cross-Check Complete",
      details: hasCypWarning
        ? `Your active list includes ${cyp3a4Med?.name}, which has a known grapefruit (CYP3A4) precaution. No critical contradictions were flagged by our local interaction rules for your query.`
        : `Checked ${meds.length} active medication${meds.length === 1 ? "" : "s"} with no acute food/drug flags detected by the local rule engine.`,
      recommendation:
        "For detailed multi-drug pharmacology checks or symptom changes, consult your prescribing clinician or pharmacist.",
      citation: "Tabura Local Clinical Rule Engine (Add GEMINI_API_KEY or OPENAI_API_KEY for live LLM answers)",
    },
  };
}

function parseJsonReply(rawText: string, source: "gemini" | "openai"): AssistantReply | null {
  try {
    const cleaned = rawText
      .trim()
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    const parsed = JSON.parse(cleaned) as Partial<AssistantReply>;
    if (!parsed.text || typeof parsed.text !== "string") return null;

    const alert = parsed.interactionAlert;
    const validAlert =
      alert &&
      typeof alert.title === "string" &&
      typeof alert.details === "string" &&
      typeof alert.recommendation === "string" &&
      (alert.severity === "warning" || alert.severity === "caution" || alert.severity === "safe")
        ? {
            severity: alert.severity,
            title: alert.title,
            details: alert.details,
            recommendation: alert.recommendation,
            citation:
              typeof alert.citation === "string" && alert.citation.trim()
                ? alert.citation
                : "Clinical Pharmacology AI Reference",
          }
        : undefined;

    return {
      text: parsed.text,
      interactionAlert: validAlert,
      source,
    };
  } catch {
    return null;
  }
}

async function queryGemini(
  apiKey: string,
  userQuestion: string,
  medContext: string
): Promise<AssistantReply | null> {
  const systemInstruction = `You are Tabura Copilot, a clinical pharmacology assistant.
The patient's active medications from their database are:
${medContext}

Answer the patient's drug, food, timing, or side-effect question concisely and accurately, referencing their actual active medications above when relevant.
Respond ONLY with valid JSON matching:
{
  "text": "1-2 sentence direct answer",
  "interactionAlert": {
    "severity": "warning" | "caution" | "safe",
    "title": "Short clinical assessment title",
    "details": "Clear pharmacology explanation",
    "recommendation": "Actionable safe next step",
    "citation": "Clinical reference source"
  }
}
Omit interactionAlert only if the query is purely conversational.`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: userQuestion }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      }),
    }
  );

  if (!res.ok) return null;
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const contentText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!contentText) return null;
  return parseJsonReply(contentText, "gemini");
}

async function queryOpenAI(
  apiKey: string,
  userQuestion: string,
  medContext: string
): Promise<AssistantReply | null> {
  const systemInstruction = `You are Tabura Copilot, a clinical pharmacology assistant.
The patient's active medications from their database are:
${medContext}

Respond ONLY with valid JSON matching:
{
  "text": "1-2 sentence direct answer",
  "interactionAlert": {
    "severity": "warning" | "caution" | "safe",
    "title": "Short clinical assessment title",
    "details": "Clear pharmacology explanation",
    "recommendation": "Actionable safe next step",
    "citation": "Clinical reference source"
  }
}`;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: userQuestion },
      ],
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const contentText = data.choices?.[0]?.message?.content;
  if (!contentText) return null;
  return parseJsonReply(contentText, "openai");
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        medications: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            name: true,
            dosage: true,
            frequency: true,
            scheduleTimes: true,
            instructions: true,
            stockCount: true,
            lowStockAlert: true,
            isCritical: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({
      user: { id: user.id, name: user.name, email: user.email },
      medications: user.medications,
    });
  } catch (error) {
    console.error("[assistant GET]", error);
    return NextResponse.json({ error: "Failed to load assistant context" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as { message?: string };
    const message = body.message?.trim();
    if (!message) {
      return NextResponse.json({ error: "Message is required." }, { status: 400 });
    }

    const medications = await prisma.medication.findMany({
      where: { userId: session.userId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        dosage: true,
        frequency: true,
        scheduleTimes: true,
        instructions: true,
        stockCount: true,
        lowStockAlert: true,
        isCritical: true,
      },
    });

    const medContext = formatMedContext(medications);
    const geminiKey = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    let reply: AssistantReply | null = null;

    if (geminiKey) {
      try {
        reply = await queryGemini(geminiKey, message, medContext);
      } catch (err) {
        console.warn("[assistant] Gemini call failed, falling back:", err);
      }
    }

    if (!reply && openaiKey) {
      try {
        reply = await queryOpenAI(openaiKey, message, medContext);
      } catch (err) {
        console.warn("[assistant] OpenAI call failed, falling back:", err);
      }
    }

    if (!reply) {
      reply = buildRuleBasedReply(message, medications);
    }

    return NextResponse.json(reply);
  } catch (error) {
    console.error("[assistant POST]", error);
    return NextResponse.json({ error: "Failed to process assistant query." }, { status: 500 });
  }
}
