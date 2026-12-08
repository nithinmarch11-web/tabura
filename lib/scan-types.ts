export const SCAN_QUEUE_STORAGE_KEY = "tabura_scanned_med_queue_v1";

export interface ScannedMedicationDraft {
    name: string;
    dosage: string;
    frequency: string;
    scheduleTimes: string[];
    instructions: string;
    stockCount: number;
    lowStockAlert: number;
    isCritical: boolean;
    uncertainFields: string[];
    notesForUser: string;
}