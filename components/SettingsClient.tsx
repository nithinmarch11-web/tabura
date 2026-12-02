"use client";

import { useState } from "react";
import AppShell from "@/components/AppShell";
import { ActionButton, SegmentedTabs, ToastBanner } from "@/components/MotionUI";
import { updateUserSettings } from "@/app/actions/settings";

type UserSettingsData = {
    id: string;
    name: string;
    email: string;
    dob: string | null;
    bloodType: string | null;
    emergencyContact: string | null;
    caregiverName: string | null;
    caregiverEmail: string | null;
    pushEnabled: boolean;
    smsEnabled: boolean;
    chimeType: string;
    leadTime: string;
};

export default function SettingsClient({ initialUser }: { initialUser: UserSettingsData | null }) {
    const [activeTab, setActiveTab] = useState<
        "profile" | "reminders" | "circle" | "hardware" | "security"
    >("profile");

    // Form states initialized from SQLite
    const [patientName, setPatientName] = useState(initialUser?.name ?? "Patient");
    const [dob, setDob] = useState(initialUser?.dob ?? "1985-05-14");
    const [bloodType, setBloodType] = useState(initialUser?.bloodType ?? "A+");
    const weight = "178";
    const height = "5'10\"";
    const [emergencyContact, setEmergencyContact] = useState(
        initialUser?.emergencyContact ?? ""
    );

    // Care circle states
    const [caregiverName, setCaregiverName] = useState(initialUser?.caregiverName ?? "");
    const [caregiverEmail, setCaregiverEmail] = useState(initialUser?.caregiverEmail ?? "");

    // Reminders state
    const [pushEnabled, setPushEnabled] = useState(initialUser?.pushEnabled ?? true);
    const [smsEnabled, setSmsEnabled] = useState(initialUser?.smsEnabled ?? true);
    const [chimeType, setChimeType] = useState(initialUser?.chimeType ?? "zen");
    const [leadTime, setLeadTime] = useState(initialUser?.leadTime ?? "15");

    // Interactive states
    const [isSaving, setIsSaving] = useState(false);
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [toastInfo, setToastInfo] = useState<{ title: string; subtitle?: string } | null>(null);

    const showToast = (title: string, subtitle?: string) => {
        setToastInfo({ title, subtitle });
        setTimeout(() => setToastInfo(null), 3500);
    };

    const handleSave = async () => {
        if (isSaving) return;
        setIsSaving(true);
        try {
            await updateUserSettings({
                name: patientName,
                dob,
                bloodType,
                emergencyContact,
                caregiverName,
                caregiverEmail,
                pushEnabled,
                smsEnabled,
                chimeType,
                leadTime,
            });
            showToast(
                "Settings preferences saved successfully!",
                "Saved to SQLite & synced across Care Circle"
            );
        } catch {
            showToast("Could not save settings", "Please make sure you are logged in.");
        } finally {
            setIsSaving(false);
        }
    };

    const handleUtilityAction = (key: string, title: string, subtitle?: string) => {
        if (busyAction) return;
        setBusyAction(key);
        setTimeout(() => {
            setBusyAction(null);
            showToast(title, subtitle);
        }, 450);
    };

    return (
        <AppShell
            title="Settings & Medical ID"
            subtitle="Account Preferences, HIPAA Security & Care Circle Sync"
        >
            <div className="flex flex-col w-full relative">
                <div className="absolute -top-20 right-1/4 w-96 h-96 rounded-full bg-secondary-fixed/15 blur-3xl pointer-events-none -z-10" />
                <div className="absolute top-96 left-10 w-80 h-80 rounded-full bg-primary-fixed/20 blur-3xl pointer-events-none -z-10" />

                <ToastBanner
                    message={toastInfo?.title ?? null}
                    subtitle={toastInfo?.subtitle}
                    onDismiss={() => setToastInfo(null)}
                />

                {/* Top Header */}
                <div className="flex flex-col gap-2 mb-8">
                    <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold tracking-wider uppercase">
                            <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
                            Patient Preferences
                        </span>
                        <span className="text-on-surface-variant text-xs">•</span>
                        <span className="text-on-surface-variant text-xs font-medium">HIPAA Grade Encrypted</span>
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-extrabold text-primary tracking-tight">
                        Settings
                    </h1>
                    <p className="text-sm text-on-surface-variant">
                        Manage your personal medical profile, notifications, caregivers, and hardware connectivity.
                    </p>
                </div>

                {/* Settings Nav Capsule Strip */}
                <div className="overflow-x-auto pb-2 mb-8">
                    <SegmentedTabs
                        value={activeTab}
                        onChange={setActiveTab}
                        containerClassName="p-1.5 bg-surface-container-lowest rounded-full border border-surface-variant/40 w-max shadow-sm"
                        pillClassName="bg-primary shadow-sm"
                        buttonClassName="px-4 py-2 text-xs font-bold"
                        inactiveTextClassName="text-on-surface-variant hover:text-on-surface"
                        items={[
                            { id: "profile", label: "Profile & Medical ID", icon: "badge" },
                            { id: "reminders", label: "Reminders & Delivery", icon: "notifications_active" },
                            { id: "circle", label: "Care Circle", icon: "group", badge: caregiverName ? 2 : 1 },
                            { id: "hardware", label: "Pharmacy & Hardware", icon: "router" },
                            { id: "security", label: "HIPAA & Security", icon: "lock" },
                        ]}
                    />
                </div>

                {/* TAB 1: Profile & Medical ID */}
                {activeTab === "profile" && (
                    <div key="profile" className="space-y-8 animate-enter">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <div className="md:col-span-2 bg-gradient-to-r from-primary-container via-tertiary-container to-primary-container text-on-primary rounded-3xl p-6 sm:p-7 shadow-md relative overflow-hidden flex flex-col justify-between">
                                <div>
                                    <div className="flex items-center justify-between mb-4">
                                        <div className="flex items-center gap-2">
                                            <span className="material-symbols-outlined text-secondary-fixed text-2xl">
                                                medical_information
                                            </span>
                                            <span className="text-xs font-bold uppercase tracking-wider text-secondary-fixed">
                                                Universal Patient ID #{initialUser?.id.slice(-4).toUpperCase() ?? "8491"}
                                            </span>
                                        </div>
                                        <span className="px-3 py-1 rounded-full bg-white/10 text-on-primary text-xs font-semibold">
                                            Blood Type {bloodType}
                                        </span>
                                    </div>
                                    <h3 className="text-2xl font-bold">{patientName}</h3>
                                    <p className="text-xs text-on-primary-container mt-1">
                                        DOB: {dob || "Not set"} • Organ Donor: Yes • Height: {height} • Weight: {weight} lbs
                                    </p>
                                </div>
                                <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-on-primary-container">
                                    <span>Emergency Proxy: {emergencyContact || "Not configured"}</span>
                                    <span className="text-secondary-fixed font-bold">Verified Medical ID</span>
                                </div>
                            </div>

                            <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40 flex flex-col justify-between">
                                <div>
                                    <div className="w-10 h-10 rounded-2xl bg-red-100 text-red-900 flex items-center justify-center mb-3">
                                        <span className="material-symbols-outlined text-xl">emergency</span>
                                    </div>
                                    <h4 className="font-bold text-sm text-primary">Emergency Responder Lock</h4>
                                    <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                                        First responders can scan your Tabura wristband or lock-screen QR to view vital
                                        allergies and prescriptions.
                                    </p>
                                </div>
                                <ActionButton
                                    type="button"
                                    isLoading={busyAction === "qr"}
                                    loadingLabel="Generating QR..."
                                    onClick={() =>
                                        handleUtilityAction(
                                            "qr",
                                            "Emergency Lockscreen QR Ready",
                                            "Wallet pass & Medical ID QR generated"
                                        )
                                    }
                                    className="mt-4 w-full py-2.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs cursor-pointer"
                                >
                                    View Lockscreen QR
                                </ActionButton>
                            </div>
                        </div>

                        <div className="bg-surface-container-lowest rounded-3xl p-6 sm:p-8 shadow-sm border border-surface-variant/40">
                            <h3 className="text-lg font-bold text-primary mb-6">Patient Clinical Demographics</h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-xs font-bold text-on-surface-variant uppercase mb-2">
                                        Legal Full Name
                                    </label>
                                    <input
                                        type="text"
                                        value={patientName}
                                        onChange={(e) => setPatientName(e.target.value)}
                                        className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-on-surface-variant uppercase mb-2">
                                        Date of Birth
                                    </label>
                                    <input
                                        type="date"
                                        value={dob}
                                        onChange={(e) => setDob(e.target.value)}
                                        className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-on-surface-variant uppercase mb-2">
                                        Blood Type
                                    </label>
                                    <select
                                        value={bloodType}
                                        onChange={(e) => setBloodType(e.target.value)}
                                        className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                                    >
                                        <option value="A+">A Positive (A+)</option>
                                        <option value="A-">A Negative (A-)</option>
                                        <option value="B+">B Positive (B+)</option>
                                        <option value="B-">B Negative (B-)</option>
                                        <option value="O+">O Positive (O+)</option>
                                        <option value="O-">O Negative (O-)</option>
                                        <option value="AB+">AB Positive (AB+)</option>
                                        <option value="AB-">AB Negative (AB-)</option>
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-on-surface-variant uppercase mb-2">
                                        Emergency Contact
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Sarah Fox (Daughter) • (555) 234-8902"
                                        value={emergencyContact}
                                        onChange={(e) => setEmergencyContact(e.target.value)}
                                        className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                                    />
                                </div>
                            </div>

                            <div className="mt-6 flex justify-end">
                                <ActionButton
                                    type="button"
                                    isLoading={isSaving}
                                    loadingLabel="Saving..."
                                    onClick={handleSave}
                                    className="px-6 py-2.5 rounded-full bg-primary text-on-primary hover:bg-primary-container font-bold text-xs shadow-sm cursor-pointer"
                                >
                                    Save Profile Changes
                                </ActionButton>
                            </div>
                        </div>
                    </div>
                )}

                {/* TAB 2: Reminders & Notification Delivery */}
                {activeTab === "reminders" && (
                    <div key="reminders" className="space-y-6 animate-enter">
                        <div className="bg-surface-container-lowest rounded-3xl p-6 sm:p-8 shadow-sm border border-surface-variant/40 space-y-6">
                            <h3 className="text-lg font-bold text-primary">Multichannel Delivery Matrix</h3>

                            <div className="flex items-center justify-between p-4 rounded-2xl bg-surface-container-low border border-surface-variant/30">
                                <div className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-secondary text-2xl">
                                        notifications
                                    </span>
                                    <div>
                                        <p className="text-xs font-bold text-on-surface">Mobile App Push Notifications</p>
                                        <p className="text-[11px] text-on-surface-variant">
                                            Instant audio and haptic banners when doses are due.
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setPushEnabled(!pushEnabled)}
                                    className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${pushEnabled ? "bg-secondary" : "bg-surface-container-high"
                                        }`}
                                >
                                    <div
                                        className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${pushEnabled ? "left-7" : "left-1"
                                            }`}
                                    />
                                </button>
                            </div>

                            <div className="flex items-center justify-between p-4 rounded-2xl bg-surface-container-low border border-surface-variant/30">
                                <div className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-secondary text-2xl">sms</span>
                                    <div>
                                        <p className="text-xs font-bold text-on-surface">SMS Direct Dispatch Alerts</p>
                                        <p className="text-[11px] text-on-surface-variant">
                                            Sent if app is unopened after {leadTime} minutes.
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSmsEnabled(!smsEnabled)}
                                    className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${smsEnabled ? "bg-secondary" : "bg-surface-container-high"
                                        }`}
                                >
                                    <div
                                        className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${smsEnabled ? "left-7" : "left-1"
                                            }`}
                                    />
                                </button>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-on-surface-variant uppercase mb-2">
                                    Notification Lead Time
                                </label>
                                <select
                                    value={leadTime}
                                    onChange={(e) => setLeadTime(e.target.value)}
                                    className="w-full sm:w-64 px-4 py-2.5 rounded-2xl bg-surface-container-low border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                                >
                                    <option value="0">Exactly on time</option>
                                    <option value="10">10 minutes before</option>
                                    <option value="15">15 minutes before (Recommended)</option>
                                    <option value="30">30 minutes before</option>
                                </select>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-on-surface-variant uppercase mb-3">
                                    Acoustic Chime Tone
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    {[
                                        { id: "zen", name: "Gentle Zen Chime", desc: "Soft acoustic bells" },
                                        { id: "pulse", name: "Bioluminescent Pulse", desc: "Warm modern synth" },
                                        { id: "clinical", name: "Standard Clinical", desc: "Direct healthcare alert" },
                                    ].map((tone) => (
                                        <div
                                            key={tone.id}
                                            onClick={() => setChimeType(tone.id)}
                                            className={`p-4 rounded-2xl border transition-all cursor-pointer ${chimeType === tone.id
                                                    ? "bg-secondary-fixed/20 border-secondary ring-1 ring-secondary"
                                                    : "bg-surface-container-low border-surface-variant/30 hover:bg-surface-container"
                                                }`}
                                        >
                                            <div className="flex items-center justify-between mb-1">
                                                <span className="font-bold text-xs text-primary">{tone.name}</span>
                                                <span className="material-symbols-outlined text-secondary text-sm">
                                                    volume_up
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-on-surface-variant">{tone.desc}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="flex justify-end pt-4">
                                <ActionButton
                                    type="button"
                                    isLoading={isSaving}
                                    loadingLabel="Saving..."
                                    onClick={handleSave}
                                    className="px-6 py-2.5 rounded-full bg-primary text-on-primary hover:bg-primary-container font-bold text-xs shadow-sm cursor-pointer"
                                >
                                    Save Notification Rules
                                </ActionButton>
                            </div>
                        </div>
                    </div>
                )}

                {/* TAB 3: Care Circle */}
                {activeTab === "circle" && (
                    <div key="circle" className="space-y-6 animate-enter">
                        <div className="bg-surface-container-lowest rounded-3xl p-6 sm:p-8 shadow-sm border border-surface-variant/40 space-y-6">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="text-lg font-bold text-primary">Care Circle Members</h3>
                                    <p className="text-xs text-on-surface-variant">
                                        Authorized individuals who receive adherence updates and emergency notices.
                                    </p>
                                </div>
                                <ActionButton
                                    type="button"
                                    isLoading={isSaving}
                                    loadingLabel="Saving..."
                                    onClick={handleSave}
                                    className="px-4 py-2 rounded-full bg-primary text-on-primary font-bold text-xs hover:bg-primary-container cursor-pointer flex items-center gap-1.5"
                                >
                                    <span className="material-symbols-outlined text-base">person_add</span>
                                    <span>Save Caregiver</span>
                                </ActionButton>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-on-surface-variant uppercase mb-2">
                                        Primary Caregiver Name
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Sarah Fox"
                                        value={caregiverName}
                                        onChange={(e) => setCaregiverName(e.target.value)}
                                        className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-on-surface-variant uppercase mb-2">
                                        Caregiver Email
                                    </label>
                                    <input
                                        type="email"
                                        placeholder="e.g. sarah@example.com"
                                        value={caregiverEmail}
                                        onChange={(e) => setCaregiverEmail(e.target.value)}
                                        className="w-full px-4 py-2.5 rounded-2xl bg-surface-container-low border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                                    />
                                </div>
                            </div>

                            <div className="space-y-4">
                                {caregiverName && (
                                    <div className="p-4 rounded-2xl bg-surface-container-low border border-surface-variant/30 flex items-center justify-between">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-full bg-secondary-fixed text-primary font-bold flex items-center justify-center text-sm">
                                                {caregiverName.slice(0, 2).toUpperCase()}
                                            </div>
                                            <div>
                                                <p className="text-xs font-bold text-on-surface">{caregiverName}</p>
                                                <p className="text-[11px] text-on-surface-variant">
                                                    {caregiverEmail || "Primary Caregiver"} • Full Access
                                                </p>
                                            </div>
                                        </div>
                                        <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/20 text-secondary text-xs font-bold">
                                            Active Sync
                                        </span>
                                    </div>
                                )}

                                <div className="p-4 rounded-2xl bg-surface-container-low border border-surface-variant/30 flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary font-bold flex items-center justify-center text-sm">
                                            AT
                                        </div>
                                        <div>
                                            <p className="text-xs font-bold text-on-surface">Dr. Aris Thorne</p>
                                            <p className="text-[11px] text-on-surface-variant">
                                                Cardiologist • Mount Sinai • Monthly Report Sync
                                            </p>
                                        </div>
                                    </div>
                                    <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold">
                                        Clinical View Only
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* TAB 4: Pharmacy & Hardware */}
                {activeTab === "hardware" && (
                    <div key="hardware" className="space-y-6 animate-enter">
                        <div className="bg-surface-container-lowest rounded-3xl p-6 sm:p-8 shadow-sm border border-surface-variant/40 space-y-6">
                            <h3 className="text-lg font-bold text-primary">Connected Hardware &amp; Dispensary</h3>

                            <div className="p-4 rounded-2xl bg-surface-container-low border border-surface-variant/30 flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 rounded-2xl bg-primary text-secondary-fixed flex items-center justify-center">
                                        <span className="material-symbols-outlined text-2xl">medication</span>
                                    </div>
                                    <div>
                                        <h4 className="text-xs font-bold text-primary">Tabura Smart Dispenser Hub v2</h4>
                                        <p className="text-[11px] text-on-surface-variant">
                                            Serial: #TB-9021-X • Firmware: v2.4.1 (Latest) • Battery: 94%
                                        </p>
                                        <p className="text-[11px] text-secondary font-semibold">
                                            Connected to WiFi: &quot;Home_5G&quot; (Excellent Signal)
                                        </p>
                                    </div>
                                </div>
                                <ActionButton
                                    type="button"
                                    isLoading={busyAction === "chime"}
                                    loadingLabel="Sending..."
                                    onClick={() =>
                                        handleUtilityAction(
                                            "chime",
                                            "Test Chime Transmitted",
                                            "Hub #TB-9021-X acknowledged signal"
                                        )
                                    }
                                    className="px-4 py-2 rounded-full bg-surface-container hover:bg-surface-container-high text-xs font-bold text-on-surface cursor-pointer"
                                >
                                    Test Chime
                                </ActionButton>
                            </div>

                            <div className="p-4 rounded-2xl bg-surface-container-low border border-surface-variant/30">
                                <h4 className="text-xs font-bold text-primary mb-1">Preferred Dispensing Pharmacy</h4>
                                <p className="text-xs text-on-surface">Walgreens #4912 • 1204 Oak Street, Suite A</p>
                                <p className="text-[11px] text-on-surface-variant">
                                    Direct Pharmacy Line: (212) 555-0198 • Auto-Refill API Connected
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {/* TAB 5: HIPAA & Security */}
                {activeTab === "security" && (
                    <div key="security" className="space-y-6 animate-enter">
                        <div className="bg-surface-container-lowest rounded-3xl p-6 sm:p-8 shadow-sm border border-surface-variant/40 space-y-6">
                            <h3 className="text-lg font-bold text-primary">HIPAA Compliance &amp; Encryption</h3>

                            <div className="p-4 rounded-2xl bg-secondary-fixed/15 border border-secondary/30 flex items-start gap-3">
                                <span className="material-symbols-outlined text-secondary text-2xl">verified_user</span>
                                <div className="text-xs">
                                    <p className="font-bold text-primary">256-Bit AES Hardware-Grade Encryption</p>
                                    <p className="text-on-surface-variant mt-0.5">
                                        Your medication history, clinician notes, and telemetry are encrypted in
                                        compliance with HIPAA Security Rule CFR § 164.312.
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-4 pt-2">
                                <div className="flex items-center justify-between text-xs pb-3 border-b border-surface-variant/30">
                                    <div>
                                        <p className="font-bold text-on-surface">Biometric FaceID / TouchID Unlock</p>
                                        <p className="text-[11px] text-on-surface-variant">
                                            Require biometric authorization to view medication monographs.
                                        </p>
                                    </div>
                                    <span className="px-3 py-1 rounded-full bg-secondary-fixed/20 text-secondary font-bold">
                                        Enabled
                                    </span>
                                </div>

                                <div className="flex items-center justify-between text-xs pb-3 border-b border-surface-variant/30">
                                    <div>
                                        <p className="font-bold text-on-surface">Data Portability</p>
                                        <p className="text-[11px] text-on-surface-variant">
                                            Download complete clinical audit trail in FHIR JSON or PDF format.
                                        </p>
                                    </div>
                                    <ActionButton
                                        type="button"
                                        isLoading={busyAction === "export"}
                                        loadingLabel="Exporting..."
                                        onClick={() =>
                                            handleUtilityAction(
                                                "export",
                                                "FHIR Health Record Exported",
                                                "Encrypted bundle ready for clinician review"
                                            )
                                        }
                                        className="px-4 py-1.5 rounded-full bg-surface-container hover:bg-surface-container-high font-semibold text-xs cursor-pointer"
                                    >
                                        Export Records
                                    </ActionButton>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </AppShell>
    );
}