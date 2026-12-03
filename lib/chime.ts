"use client";

export function playChime(chimeType: string = "zen") {
    if (typeof window === "undefined") return;
    const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;

        const melodies: Record<string, { freqs: number[]; step: number; duration: number; type: OscillatorType }> = {
            zen: { freqs: [523.25, 659.25, 783.99], step: 0.22, duration: 0.9, type: "sine" },
            pulse: { freqs: [440, 554.37, 659.25, 880], step: 0.16, duration: 0.75, type: "triangle" },
            urgent: { freqs: [783.99, 987.77, 783.99, 987.77], step: 0.14, duration: 0.5, type: "sine" },
        };

        const config = melodies[chimeType] ?? melodies.zen;

        config.freqs.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const start = now + idx * config.step;

            osc.type = config.type;
            osc.frequency.setValueAtTime(freq, start);

            gain.gain.setValueAtTime(0.001, start);
            gain.gain.exponentialRampToValueAtTime(0.18, start + 0.04);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + config.duration);

            osc.connect(gain);
            gain.connect(ctx.destination);

            osc.start(start);
            osc.stop(start + config.duration + 0.05);
        });
    } catch {
        // Ignore autoplay restrictions before user interaction
    }
}

export async function triggerDesktopNotification(title: string, body: string) {
    if (typeof window === "undefined" || !("Notification" in window)) return;

    if (Notification.permission === "default") {
        await Notification.requestPermission();
    }

    if (Notification.permission === "granted") {
        new Notification(title, {
            body,
            icon: "/favicon.ico",
            tag: "tabura-dose-reminder",
        });
    }
}