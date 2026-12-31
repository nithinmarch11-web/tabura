import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
    try {
        const { email } = await req.json();
        if (!email || typeof email !== "string") {
            return NextResponse.json({ error: "Email is required." }, { status: 400 });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

        // Always return success so attackers can't check which emails exist
        if (!user) {
            return NextResponse.json({
                message: "If an account exists for that email, a reset link has been sent.",
            });
        }

        const token = crypto.randomBytes(32).toString("hex");
        const expiresAt = new Date(Date.now() + 1000 * 60 * 60); // 1 hour

        await prisma.passwordResetToken.deleteMany({ where: { email: normalizedEmail } });
        await prisma.passwordResetToken.create({
            data: { email: normalizedEmail, token, expiresAt },
        });

        const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
        const resetUrl = `${baseUrl}/reset-password?token=${token}`;

        // Send real email if SMTP credentials are configured in .env
        if (process.env.SMTP_USER && process.env.SMTP_PASS) {
            const transporter = nodemailer.createTransport({
                service: "gmail",
                auth: {
                    user: process.env.SMTP_USER,
                    pass: process.env.SMTP_PASS, // Use a Gmail App Password
                },
            });

            await transporter.sendMail({
                from: `"TABURA Health" <${process.env.SMTP_USER}>`,
                to: normalizedEmail,
                subject: "Reset your TABURA password",
                html: `
          <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
            <h2>Password Reset Request</h2>
            <p>Click the button below to reset your TABURA password. This link expires in 1 hour.</p>
            <a href="${resetUrl}" style="display:inline-block;padding:12px 24px;background:#0D9488;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">
              Reset Password
            </a>
            <p style="margin-top:16px;font-size:12px;color:#64748b;">
              If you didn't request this, you can safely ignore this email.
            </p>
          </div>
        `,
            });
        } else {
            console.log(`[TABURA Password Reset] Link for ${normalizedEmail}: ${resetUrl}`);
        }

        return NextResponse.json({
            message: "If an account exists for that email, a reset link has been sent.",
        });
    } catch (error) {
        console.error("[forgot-password]", error);
        return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
    }
}