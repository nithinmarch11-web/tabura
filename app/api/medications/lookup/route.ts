import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
    searchMedicationPresets,
    type MedicationPreset,
} from "@/lib/medication-catalog";

function mapFormType(rawForm: string): MedicationPreset["type"] {
    const f = rawForm.toLowerCase();
    if (f.includes("capsule")) return "Capsule";
    if (
        f.includes("liquid") ||
        f.includes("solution") ||
        f.includes("syrup") ||
        f.includes("suspension") ||
        f.includes("drops")
    ) {
        return "Liquid";
    }
    if (f.includes("softgel")) return "Softgel";
    if (f.includes("inject")) return "Injection";
    return "Tablet";
}

function inferFrequencyAndInstruction(name: string, form: MedicationPreset["type"]) {
    const lower = name.toLowerCase();
    if (
        lower.includes("pantoprazole") ||
        lower.includes("omeprazole") ||
        lower.includes("rabeprazole") ||
        lower.includes("esomeprazole") ||
        lower.includes("levothyroxine") ||
        lower.includes("thyronorm")
    ) {
        return {
            frequency: "Once Daily" as const,
            instruction: "Empty Stomach" as const,
            defaultTime: "07:30",
            totalPills: 15,
        };
    }
    if (
        lower.includes("metformin") ||
        lower.includes("amoxicillin") ||
        lower.includes("clavulanate") ||
        lower.includes("cefuroxime") ||
        lower.includes("cefixime")
    ) {
        return {
            frequency: "Twice Daily" as const,
            instruction: "After Food" as const,
            defaultTime: "09:00",
            totalPills: 10,
        };
    }
    if (
        lower.includes("atorvastatin") ||
        lower.includes("rosuvastatin") ||
        lower.includes("cetirizine") ||
        lower.includes("levocetirizine") ||
        lower.includes("montelukast")
    ) {
        return {
            frequency: "Once Daily" as const,
            instruction: "Before Bedtime" as const,
            defaultTime: "21:30",
            totalPills: 15,
        };
    }
    if (
        lower.includes("paracetamol") ||
        lower.includes("acetaminophen") ||
        lower.includes("ibuprofen") ||
        lower.includes("diclofenac") ||
        lower.includes("aceclofenac")
    ) {
        return {
            frequency: "As Needed (PRN)" as const,
            instruction: "After Food" as const,
            defaultTime: "09:00",
            totalPills: 15,
        };
    }
    return {
        frequency: "Once Daily" as const,
        instruction: "After Food" as const,
        defaultTime: "08:30",
        totalPills: form === "Liquid" ? 100 : 15,
    };
}

function parseRxNormConceptName(conceptName: string): {
    cleanName: string;
    dosage: string;
    type: MedicationPreset["type"];
} | null {
    const bracketMatch = conceptName.match(/\[([^\]]+)\]/);
    const brandName = bracketMatch ? bracketMatch[1].trim() : null;
    const withoutBrand = conceptName.replace(/\[[^\]]+\]/g, "").trim();

    const doseMatch = withoutBrand.match(
        /(\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?\s*(?:MG|MCG|G|ML|IU|MEQ|%)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:ML|MG))?)/i
    );
    if (!doseMatch) return null;

    const dosage = doseMatch[1].replace(/\s+/g, " ").toLowerCase();
    const baseIngredient = withoutBrand.slice(0, doseMatch.index).trim();
    const formPart = withoutBrand.slice((doseMatch.index ?? 0) + doseMatch[0].length).trim();

    const titleIngredient = baseIngredient
        .split(" ")
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(" ");

    const cleanName = brandName || titleIngredient;
    if (!cleanName) return null;

    return {
        cleanName,
        dosage,
        type: mapFormType(formPart),
    };
}

async function fetchFromRxNorm(query: string): Promise<MedicationPreset[]> {
    try {
        const res = await fetch(
            `https://rxnav.nlm.nih.gov/REST/drugs.json?name=${encodeURIComponent(query)}`,
            { next: { revalidate: 3600 } }
        );
        if (!res.ok) return [];
        const data = await res.json();
        const groups = data?.drugGroup?.conceptGroup;
        if (!Array.isArray(groups)) return [];

        const results: MedicationPreset[] = [];
        const seen = new Set<string>();

        for (const group of groups) {
            if (group.tty !== "SCD" && group.tty !== "SBD") continue;
            const props = Array.isArray(group.conceptProperties) ? group.conceptProperties : [];
            for (const prop of props) {
                if (results.length >= 8) break;
                const parsed = parseRxNormConceptName(String(prop.name ?? ""));
                if (!parsed) continue;
                const key = `${parsed.cleanName.toLowerCase()}|${parsed.dosage}|${parsed.type}`;
                if (seen.has(key)) continue;
                seen.add(key);

                const defaults = inferFrequencyAndInstruction(parsed.cleanName, parsed.type);
                results.push({
                    name: parsed.cleanName,
                    genericName: String(prop.synonym || prop.name || parsed.cleanName).slice(0, 65),
                    dosage: parsed.dosage,
                    type: parsed.type,
                    frequency: defaults.frequency,
                    instruction: defaults.instruction,
                    totalPills: defaults.totalPills,
                    defaultTime: defaults.defaultTime,
                });
            }
        }

        if (results.length === 0 && query.length >= 4) {
            const approxRes = await fetch(
                `https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term=${encodeURIComponent(query)}&maxEntries=5`,
                { next: { revalidate: 3600 } }
            );
            if (approxRes.ok) {
                const approxData = await approxRes.json();
                const candidates = approxData?.approximateGroup?.candidate;
                if (Array.isArray(candidates) && candidates.length > 0 && candidates[0]?.name) {
                    const corrected = String(candidates[0].name).split(/\d/)[0].trim();
                    if (corrected && corrected.toLowerCase() !== query.toLowerCase()) {
                        return fetchFromRxNorm(corrected);
                    }
                }
            }
        }

        return results;
    } catch {
        return [];
    }
}

async function fetchFromOpenFda(query: string): Promise<MedicationPreset[]> {
    try {
        const safe = query.replace(/[^a-zA-Z0-9\s-]/g, "").trim();
        if (!safe) return [];
        const url = `https://api.fda.gov/drug/ndc.json?search=brand_name:"${encodeURIComponent(safe)}"*+OR+generic_name:"${encodeURIComponent(safe)}"*&limit=6`;
        const res = await fetch(url, { next: { revalidate: 3600 } });
        if (!res.ok) return [];
        const data = await res.json();
        const items = Array.isArray(data?.results) ? data.results : [];

        const results: MedicationPreset[] = [];
        const seen = new Set<string>();

        for (const item of items) {
            const brand = String(item.brand_name || item.generic_name || "").trim();
            const generic = String(item.generic_name || brand).trim();
            const firstIngredient = Array.isArray(item.active_ingredients)
                ? item.active_ingredients[0]
                : null;
            const dosage = firstIngredient?.strength
                ? String(firstIngredient.strength).toLowerCase()
                : "";
            if (!brand || !dosage) continue;

            const type = mapFormType(String(item.dosage_form || "Tablet"));
            const key = `${brand.toLowerCase()}|${dosage}|${type}`;
            if (seen.has(key)) continue;
            seen.add(key);

            const defaults = inferFrequencyAndInstruction(generic || brand, type);
            results.push({
                name: brand,
                genericName: generic,
                dosage,
                type,
                frequency: defaults.frequency,
                instruction: defaults.instruction,
                totalPills: defaults.totalPills,
                defaultTime: defaults.defaultTime,
            });
        }

        return results;
    } catch {
        return [];
    }
}

/**
 * Fallback resolver for Indian pharma brand names not in U.S. RxNorm/FDA databases
 * (e.g. Dolo, Limcee, Zerodol-SP, Ultracet, Udiliv, Vertin, Rantac, Allegra, etc.)
 */
async function fetchIndianBrandFallback(query: string): Promise<MedicationPreset[]> {
    try {
        const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(
            `${query} tablet composition mg 1mg`
        )}`;
        const res = await fetch(searchUrl, {
            headers: {
                "User-Agent":
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
            },
            next: { revalidate: 3600 },
        });
        if (!res.ok) return [];
        const html = await res.text();

        // Strip HTML tags to inspect top result snippets
        const plainText = html
            .replace(/<script[\s\S]*?<\/script>/gi, " ")
            .replace(/<style[\s\S]*?<\/style>/gi, " ")
            .replace(/<[^>]+>/g, " ")
            .replace(/&nbsp;|&amp;|&quot;|&#39;/g, " ")
            .replace(/\s+/g, " ");

        // Extract strength patterns like "500mg", "650 mg", "5mg/50mg", "40 mg + 30 mg"
        const strengthMatches = Array.from(
            plainText.matchAll(
                /(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu)(?:\s*(?:\/|\+)\s*\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu))*)/gi
            )
        )
            .map((m) => m[1].replace(/\s+/g, " ").toLowerCase())
            .filter((s, idx, arr) => arr.indexOf(s) === idx)
            .slice(0, 3);

        // Extract strip/pack size if mentioned (e.g. "strip of 15 tablets", "10 tablets")
        const packMatch = plainText.match(/(?:strip of|pack of|bottle of)\s+(\d{1,3})\s+(?:tablet|capsule|ml)/i);
        const detectedPack = packMatch ? parseInt(packMatch[1], 10) : 15;

        const form: MedicationPreset["type"] = /capsule/i.test(plainText)
            ? "Capsule"
            : /syrup|suspension|solution|drops/i.test(plainText)
                ? "Liquid"
                : "Tablet";

        const titleCaseName = query
            .split(" ")
            .filter(Boolean)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(" ");

        if (strengthMatches.length === 0) return [];

        const defaults = inferFrequencyAndInstruction(query, form);
        return strengthMatches.map((dosage) => ({
            name: titleCaseName,
            genericName: `Indian Formulary Match • ${dosage}`,
            dosage,
            type: form,
            frequency: defaults.frequency,
            instruction: defaults.instruction,
            totalPills: detectedPack > 0 && detectedPack <= 200 ? detectedPack : defaults.totalPills,
            defaultTime: defaults.defaultTime,
        }));
    } catch {
        return [];
    }
}

export async function GET(request: NextRequest) {
    const session = await getSession();
    if (!session?.userId) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    if (q.length < 2) {
        return NextResponse.json({ results: [] });
    }

    // 1. Instant local Indian & everyday formulary matches first
    const localMatches = searchMedicationPresets(q);

    // 2. If fewer than 4 local matches, check RxNorm -> openFDA -> Indian Brand Fallback
    let remoteMatches: MedicationPreset[] = [];
    if (localMatches.length < 4) {
        remoteMatches = await fetchFromRxNorm(q);
        if (remoteMatches.length === 0) {
            remoteMatches = await fetchFromOpenFda(q);
        }
        if (remoteMatches.length === 0 && localMatches.length === 0) {
            remoteMatches = await fetchIndianBrandFallback(q);
        }
    }

    const merged: MedicationPreset[] = [...localMatches];
    const seen = new Set(
        localMatches.map((m) => `${m.name.toLowerCase()}|${m.dosage.toLowerCase()}`)
    );

    for (const item of remoteMatches) {
        const key = `${item.name.toLowerCase()}|${item.dosage.toLowerCase()}`;
        if (!seen.has(key)) {
            seen.add(key);
            merged.push(item);
        }
        if (merged.length >= 8) break;
    }

    return NextResponse.json({ results: merged });
}