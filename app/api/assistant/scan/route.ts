import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getSession } from "@/lib/auth";
import type { ScannedMedicationDraft } from "@/lib/scan-types";

interface ScanResponsePayload {
  summary: string;
  medications: ScannedMedicationDraft[];
}

const SCAN_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      type: "string",
      description:
        "Brief 1-2 sentence summary of what was detected in the image and any visual clarity caveats.",
    },
    medications: {
      type: "array",
      description:
        "All distinct medications found on the tablet strip, bottle, or prescription.",
      items: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: "Medication or tablet name (e.g., Cetirizine, Amoxicillin).",
          },
          dosage: {
            type: "string",
            description:
              "Strength/dosage (e.g., 10mg, 500mg). Use 'Verify dosage' if unclear.",
          },
          frequency: {
            type: "string",
            description:
              "Dosing frequency (e.g., Once Daily, Twice Daily, Every 8 Hours, As Needed).",
          },
          scheduleTimes: {
            type: "array",
            items: { type: "string" },
            description:
              "Suggested 24h HH:MM times matching frequency, e.g. ['08:00'] or ['08:00', '20:00'].",
          },
          instructions: {
            type: "string",
            description:
              "Administration instructions (e.g., After food, Before sleep, With water).",
          },
          stockCount: {
            type: "integer",
            description:
              "Counted tablets/units in the strip/pack if visible, otherwise 10.",
          },
          lowStockAlert: {
            type: "integer",
            description: "Low stock alert threshold, default 3.",
          },
          isCritical: {
            type: "boolean",
            description:
              "True only if high-alert/critical therapy is clearly indicated; otherwise false.",
          },
          uncertainFields: {
            type: "array",
            items: {
              type: "string",
              enum: [
                "name",
                "dosage",
                "frequency",
                "scheduleTimes",
                "instructions",
                "stockCount",
              ],
            },
            description:
              "List every field that is blurry, partially obscured, abbreviated, or guessed so the user must manually check it.",
          },
          notesForUser: {
            type: "string",
            description:
              "Short explanation of why any field was marked uncertain or what to double-check.",
          },
        },
        required: [
          "name",
          "dosage",
          "frequency",
          "scheduleTimes",
          "instructions",
          "stockCount",
          "lowStockAlert",
          "isCritical",
          "uncertainFields",
          "notesForUser",
        ],
      },
    },
  },
  required: ["summary", "medications"],
};

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is missing in your .env file." },
        { status: 500 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("image");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please upload a tablet or prescription image." },
        { status: 400 }
      );
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Only image files (JPG, PNG, WEBP) are supported." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64Data = Buffer.from(arrayBuffer).toString("base64");

    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        {
          inlineData: {
            mimeType: file.type,
            data: base64Data,
          },
        },
        `You are Tabura's clinical medication scanner. Inspect this image of a tablet strip, medicine bottle, or prescription.
Extract EVERY medication visible into the structured schema.
CRITICAL SAFETY RULE:
- Never guess silently when print is blurry, reflected, cut off, or ambiguous.
- Add any blurry, inferred, or ambiguous field name ("name", "dosage", "frequency", "scheduleTimes", "instructions", "stockCount") to uncertainFields and explain what to verify in notesForUser.
- If no medications are readable, return medications: [] and explain why in summary.`,
      ],
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: SCAN_RESPONSE_SCHEMA,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json(
        { error: "Empty response from vision scanner." },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(rawText) as ScanResponsePayload;
    const medications = Array.isArray(parsed.medications)
      ? parsed.medications.map((med) => ({
        name: String(med.name ?? "").trim(),
        dosage: String(med.dosage ?? "").trim(),
        frequency: String(med.frequency ?? "Once Daily").trim(),
        scheduleTimes:
          Array.isArray(med.scheduleTimes) && med.scheduleTimes.length > 0
            ? med.scheduleTimes.map((t) => String(t).trim()).filter(Boolean)
            : ["08:00"],
        instructions: String(med.instructions ?? "Take as directed").trim(),
        stockCount: Number.isFinite(Number(med.stockCount))
          ? Math.max(1, Math.floor(Number(med.stockCount)))
          : 10,
        lowStockAlert: Number.isFinite(Number(med.lowStockAlert))
          ? Math.max(1, Math.floor(Number(med.lowStockAlert)))
          : 3,
        isCritical: Boolean(med.isCritical),
        uncertainFields: Array.isArray(med.uncertainFields)
          ? med.uncertainFields
          : [],
        notesForUser: String(med.notesForUser ?? "").trim(),
      }))
      : [];

    return NextResponse.json({
      summary: String(parsed.summary ?? "Scan complete.").trim(),
      medications,
    });
  } catch (err) {
    console.error("Medication image scan failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to scan image." },
      { status: 500 }
    );
  }
}