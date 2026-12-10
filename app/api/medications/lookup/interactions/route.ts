import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/prisma";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

function getClinicalFallback(
    medicationName: string,
    otherMedNames: string[]
): {
    hasInteraction: boolean;
    severity: "none" | "mild" | "moderate";
    summary: string;
    foodTimingTip: string;
} {
    const lower = medicationName.toLowerCase();
    const activeLower = otherMedNames.join(" ").toLowerCase();

    // Common clinical food & interaction checks
    if (lower.includes("thyronorm") || lower.includes("eltroxin") || lower.includes("levothyroxine")) {
        const hasCalciumOrIron =
            activeLower.includes("calcium") ||
            activeLower.includes("shelcal") ||
            activeLower.includes("iron") ||
            activeLower.includes("pantop") ||
            activeLower.includes("pan ");
        return {
            hasInteraction: hasCalciumOrIron,
            severity: hasCalciumOrIron ? "moderate" : "none",
            summary: hasCalciumOrIron
                ? "Calcium, iron, or antacids in your cabinet can block Thyronorm absorption—space them at least 4 hours apart."
                : "",
            foodTimingTip:
                "Take on an empty stomach 30–60 minutes before breakfast with plain water; avoid tea, coffee, or milk right after.",
        };
    }

    if (lower.includes("ibuprofen") || lower.includes("brufen") || lower.includes("combiflam") || lower.includes("diclofenac")) {
        const hasBpOrBloodThinner =
            activeLower.includes("telma") ||
            activeLower.includes("amlodipine") ||
            activeLower.includes("ecosprin") ||
            activeLower.includes("aspirin") ||
            activeLower.includes("losartan");
        return {
            hasInteraction: hasBpOrBloodThinner,
            severity: hasBpOrBloodThinner ? "moderate" : "none",
            summary: hasBpOrBloodThinner
                ? "NSAID painkillers like this can reduce blood-pressure medicine effectiveness and increase stomach irritation with blood thinners."
                : "",
            foodTimingTip:
                "Take with food or immediately after a meal with a full glass of water to protect your stomach lining.",
        };
    }

    if (lower.includes("dolo") || lower.includes("paracetamol") || lower.includes("crocin") || lower.includes("calpol")) {
        const hasOtherParacetamol =
            activeLower.includes("dolo") ||
            activeLower.includes("paracetamol") ||
            activeLower.includes("combiflam") ||
            activeLower.includes("crocin");
        return {
            hasInteraction: hasOtherParacetamol,
            severity: hasOtherParacetamol ? "moderate" : "none",
            summary: hasOtherParacetamol
                ? "Another paracetamol-containing medicine is already in your cabinet—avoid doubling up to stay within safe daily limits."
                : "",
            foodTimingTip:
                "Can be taken with or after food with water; avoid alcohol while taking paracetamol.",
        };
    }

    if (lower.includes("atorva") || lower.includes("rosuvas") || lower.includes("statin")) {
        return {
            hasInteraction: false,
            severity: "none",
            summary: "",
            foodTimingTip:
                "Take at the same time each day (commonly evening) with water; avoid grapefruit or large amounts of grapefruit juice.",
        };
    }

    if (lower.includes("augmentin") || lower.includes("amox") || lower.includes("azithral") || lower.includes("antibiotic")) {
        return {
            hasInteraction: false,
            severity: "none",
            summary: "",
            foodTimingTip:
                "Take at the start of a meal to improve absorption and prevent mild stomach upset; complete the full prescribed course.",
        };
    }

    return {
        hasInteraction: false,
        severity: "none",
        summary: "",
        foodTimingTip:
            "Take with a full glass of water following your selected meal relation, and keep a consistent daily schedule.",
    };
}

export async function POST(req: NextRequest) {
    let medicationName = "";
    let dosage = "";
    let otherMedNames: string[] = [];

    try {
        const body = await req.json();
        medicationName = String(body?.medicationName || "").trim();
        dosage = String(body?.dosage || "").trim();

        if (!medicationName || medicationName.length < 2) {
            return NextResponse.json({
                hasInteraction: false,
                severity: "none",
                summary: "",
                foodTimingTip: "",
            });
        }

        const existingMeds = await prisma.medication.findMany({
            select: { name: true, dosage: true },
            take: 30,
        });

        otherMedNames = existingMeds
            .map((m) => `${m.name}${m.dosage ? ` (${m.dosage})` : ""}`)
            .filter((entry) => !entry.toLowerCase().startsWith(medicationName.toLowerCase()));

        const activeListText =
            otherMedNames.length > 0 ? otherMedNames.join(", ") : "No other active medications";

        const prompt = `You are a clinical pharmacist assistant helping a self-managing patient check a newly added medication against their current medication cabinet.
New medication: ${medicationName}${dosage ? ` (${dosage})` : ""}
Current active medications in cabinet: ${activeListText}

Respond ONLY with valid JSON matching this exact schema (no markdown fences):
{
  "hasInteraction": boolean,
  "severity": "none" | "mild" | "moderate",
  "summary": "1 concise, calm, plain-English sentence explaining any notable drug-to-drug interaction with their active cabinet, or empty string if none.",
  "foodTimingTip": "1 concise, practical sentence on food/drink/time-of-day guidance (e.g. 'Take 30-60 minutes before breakfast with water; avoid coffee or dairy right after')."
}`;

        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                temperature: 0.2,
            },
        });

        const rawText = response.text || "{}";
        const parsed = JSON.parse(rawText);

        const fallback = getClinicalFallback(medicationName, otherMedNames);

        return NextResponse.json({
            hasInteraction: Boolean(parsed.hasInteraction),
            severity: ["none", "mild", "moderate"].includes(parsed.severity) ? parsed.severity : "none",
            summary: typeof parsed.summary === "string" && parsed.summary.trim() ? parsed.summary : fallback.summary,
            foodTimingTip:
                typeof parsed.foodTimingTip === "string" && parsed.foodTimingTip.trim()
                    ? parsed.foodTimingTip
                    : fallback.foodTimingTip,
        });
    } catch (error) {
        console.error("Interaction check using clinical fallback:", error);
        const fallback = getClinicalFallback(medicationName, otherMedNames);
        return NextResponse.json(fallback, { status: 200 });
    }
}