import bcrypt from "bcryptjs";
import { PrismaClient } from "../app/generated/prisma";

const prisma = new PrismaClient();

const DEFAULT_DOCTORS = [
  {
    name: "Dr. Ananya Menon",
    email: "ananya.menon@tabura.health",
    specialty: "Clinical Pharmacologist • MD, PharmD",
    clinicianCode: "#DR-402",
    status: "ONLINE",
    nextAvailableMin: 7,
  },
  {
    name: "Dr. Rajesh Nair",
    email: "rajesh.nair@tabura.health",
    specialty: "Internal Medicine • MBBS, MD",
    clinicianCode: "#DR-405",
    status: "ONLINE",
    nextAvailableMin: 12,
  },
  {
    name: "Dr. Priya Kulkarni",
    email: "priya.kulkarni@tabura.health",
    specialty: "Endocrinology & Thyroid • MD, DM",
    clinicianCode: "#DR-409",
    status: "BUSY",
    nextAvailableMin: 15,
  },
];

async function main() {
  const passwordHash = await bcrypt.hash("Doctor@123", 10);

  for (const doc of DEFAULT_DOCTORS) {
    const user = await prisma.user.upsert({
      where: { email: doc.email },
      update: {
        name: doc.name,
        role: "DOCTOR",
      },
      create: {
        name: doc.name,
        email: doc.email,
        passwordHash,
        role: "DOCTOR",
      },
    });

    await prisma.doctor.upsert({
      where: { userId: user.id },
      update: {
        specialty: doc.specialty,
        clinicianCode: doc.clinicianCode,
      },
      create: {
        userId: user.id,
        specialty: doc.specialty,
        clinicianCode: doc.clinicianCode,
        status: doc.status,
        nextAvailableMin: doc.nextAvailableMin,
      },
    });
  }

  console.log(`Seeded ${DEFAULT_DOCTORS.length} TABURA clinicians.`);
}

main()
  .catch((err) => {
    console.error("[prisma/seed]", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
