/*
 * prisma/seed.ts — SIAC FM Soft Services Audit System, Phase 1 (Housekeeping)
 *
 * Seeds the database with:
 *   1. the 7 permissions
 *   2. the Housekeeping service
 *   3. its 7 components (weights total 100%) and 76 questions
 *   4. the single Admin account
 *   5. Districts and Governments
 *   Run with `node server/prisma/seed.js` (or `npm run seed`).
 */
require("dotenv").config();
const bcrypt = require("bcryptjs");
const { PrismaPg } = require("@prisma/adapter-pg");
// This path matches the generator output in schema.prisma.
const { PrismaClient } = require("../generated/prisma/client.ts");

// Prisma 7 requires a driver adapter.
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// ───────────────────────────── Permissions ─────────────────────────────
// Prefixed codes so a page and an action can never collide.
/** @type {{ code: string; kind: "page" | "action"; label: string }[]} */
const PERMISSIONS = [
  { code: "page.dashboard", kind: "page", label: "Dashboard" },
  { code: "page.history", kind: "page", label: "Audit history" },
  { code: "page.cas", kind: "page", label: "Corrective actions" },
  { code: "page.audit", kind: "page", label: "New audit" },
  { code: "action.submit_audit", kind: "action", label: "Submit audit" },
  { code: "action.submit_ca", kind: "action", label: "Submit CA" },
  { code: "action.edit_ca_status", kind: "action", label: "Edit CA status (incl. closing)" },
];

// ───────────────────────────── Service ─────────────────────────────
const SERVICE = { code: "housekeeping", name_en: "Housekeeping", name_ar: "النظافة" };


// ───────────────────── Components & questions ─────────────────────

// Question tuple: [code, English, Arabic, weight 1-5]. Order = sort_order.
/** @typedef {[string, string, string, number]} Q */
/** @typedef {{ nameEn: string; nameAr: string; weight: number; questions: Q[] }} Component */

/** @type {Component[]} */
const COMPONENTS = [
  {
    nameEn: "Washrooms", nameAr: "دورات المياه", weight: 20,
    questions: [
      ["WH-001", "Clean toilets and urinals", "نظافة المراحيض والمباول", 5],
      ["WH-002", "Clean sinks and taps", "نظافة المغاسل والصنابير", 4],
      ["WH-003", "Clean mirrors", "نظافة المرايا", 2],
      ["WH-004A", "Clean floors", "نظافة الأرضيات", 4],
      ["WH-004B", "Clean floor drains", "نظافة مصارف الأرضيات", 4],
      ["WH-005A", "Soap available and dispensers working", "توفر الصابون وعمل الموزعات", 5],
      ["WH-005B", "Tissues and supplies available", "توفر المناديل والمستلزمات", 3],
      ["WH-006", "No bad odors", "خلو المكان من الروائح الكريهة", 3],
      ["WH-007", "Clean waste bins", "نظافة سلال المهملات", 4],
      ["WH-008", "Clean doors and partitions", "نظافة الأبواب والقواطع", 2],
      ["WH-009", "Clean touch points", "نظافة نقاط اللمس", 5],
      ["WH-010", "Clean walls and tiles", "نظافة الجدران والبلاط", 2],
      ["WH-011", "Clean bathroom tools", "نظافة أدوات دورات المياه", 4],
      ["WH-012", "Clean outside of dispensers", "نظافة الأسطح الخارجية للموزعات", 3],
      ["WH-014", "Cleaning schedule followed", "الالتزام بجدول التنظيف", 5],
    ],
  },
  {
    nameEn: "Indoor Areas", nameAr: "المناطق الداخلية", weight: 15,
    questions: [
      ["IN-001", "Clean floors", "نظافة الأرضيات", 5],
      ["IN-002", "Clean desks and surfaces", "نظافة المكاتب والأسطح", 5],
      ["IN-003", "Clean glass and partitions", "نظافة الزجاج والقواطع", 3],
      ["IN-004", "Clean furniture and seats", "نظافة الأثاث والمقاعد", 3],
      ["IN-005", "Clean touch points", "نظافة نقاط اللمس", 5],
      ["IN-006", "Clean waste bins", "نظافة سلال المهملات", 4],
      ["IN-007", "Clean doors and frames", "نظافة الأبواب والإطارات", 2],
      ["IN-008", "Clean hard-to-reach areas", "نظافة المناطق صعبة الوصول", 3],
      ["IN-009", "Clean walls and vertical surfaces", "نظافة الجدران والأسطح الرأسية", 2],
      ["IN-010", "Cleaning plan followed", "الالتزام بخطة التنظيف", 5],
    ],
  },
  {
    nameEn: "Outdoor Areas", nameAr: "المناطق الخارجية", weight: 10,
    questions: [
      ["OUT-001", "Clean walkways", "نظافة الممرات", 5],
      ["OUT-002", "Clean outdoor open areas", "نظافة المساحات الخارجية المفتوحة", 4],
      ["OUT-003", "Clean waste bins", "نظافة سلال المهملات", 4],
      ["OUT-004", "Clean parking areas", "نظافة مواقف السيارات", 3],
      ["OUT-005", "Clean entrances", "نظافة المداخل", 5],
      ["OUT-006", "Clean smoking areas", "نظافة مناطق التدخين", 4],
      ["OUT-007", "Clean outdoor drains", "نظافة المصارف الخارجية", 5],
      ["OUT-008", "Clean hard-to-reach areas", "نظافة المناطق صعبة الوصول", 2],
      ["OUT-009", "Clean outdoor furniture", "نظافة الأثاث الخارجي", 2],
      ["OUT-010", "Cleaning plan followed", "الالتزام بخطة التنظيف", 5],
    ],
  },
  {
    nameEn: "Staircases", nameAr: "السلالم", weight: 10,
    questions: [
      ["ST-001", "Clean steps", "نظافة الدرجات", 5],
      ["ST-002", "Clean landings", "نظافة البسطات", 4],
      ["ST-003", "Clean handrails", "نظافة الدرابزين", 5],
      ["ST-004", "Clean walls and doors", "نظافة الجدران والأبواب", 3],
      ["ST-005", "Cleaning plan followed", "الالتزام بخطة التنظيف", 5],
    ],
  },
  {
    nameEn: "Equipment & Machines", nameAr: "المعدات والآلات", weight: 15,
    questions: [
      ["EQ-001", "Machines cleaned after use", "تنظيف الآلات بعد الاستخدام", 3],
      ["EQ-002", "Machines ready to operate", "جاهزية الآلات للتشغيل", 5],
      ["EQ-003", "Daily pre-use check completed", "إجراء الفحص اليومي قبل الاستخدام", 5],
      ["EQ-004", "Machines used correctly", "استخدام الآلات بالشكل الصحيح", 5],
      ["EQ-005", "Preventive maintenance completed", "تنفيذ الصيانة الوقائية", 4],
      ["EQ-006", "Machines stored correctly", "تخزين الآلات بالشكل الصحيح", 3],
      ["EQ-007", "Electrical cables and plugs safe", "سلامة الكابلات الكهربائية والمقابس", 5],
      ["EQ-008", "Batteries and chargers safe", "سلامة البطاريات والشواحن", 5],
      ["EQ-009", "Brushes and pads in good condition", "الفرش والوسادات في حالة جيدة", 4],
      ["EQ-010", "Machines work effectively", "كفاءة أداء الآلات", 5],
      ["EQ-011", "Required machines available", "توفر الآلات المطلوبة", 4],
      ["EQ-012", "Operators trained and qualified", "تدريب المشغلين وتأهيلهم", 5],
    ],
  },
  {
    nameEn: "Chemicals & Safety", nameAr: "المواد الكيميائية والسلامة", weight: 15,
    questions: [
      ["CH-001", "Correct chemical used", "استخدام المادة الكيميائية الصحيحة", 5],
      ["CH-002", "Correct dilution used", "استخدام نسبة التخفيف الصحيحة", 5],
      ["CH-003", "All chemicals labeled", "وضع ملصقات على جميع المواد الكيميائية", 4],
      ["CH-004", "Chemicals stored safely", "تخزين المواد الكيميائية بشكل آمن", 5],
      ["CH-005", "Safety Data Sheets available", "توفر صحائف بيانات السلامة", 4],
      ["CH-006", "PPE used correctly", "استخدام معدات الوقاية الشخصية بشكل صحيح", 5],
      ["CH-007", "No unsafe chemical mixing", "عدم خلط المواد الكيميائية بطريقة غير آمنة", 5],
      ["CH-008", "Spill response followed", "اتباع إجراءات التعامل مع الانسكابات", 5],
      ["CH-009", "Containers intact and in date", "سلامة العبوات وصلاحيتها", 4],
      ["CH-010", "Chemicals disposed of safely", "التخلص الآمن من المواد الكيميائية", 4],
      ["CH-011", "Staff trained in chemical safety", "تدريب العاملين على سلامة المواد الكيميائية", 5],
      ["CH-012", "Correct dilution tools used", "استخدام أدوات التخفيف الصحيحة", 4],
    ],
  },
  {
    nameEn: "Training & Competency", nameAr: "التدريب والكفاءة", weight: 15,
    questions: [
      ["TR-001", "Training plan available", "توفر خطة التدريب", 4],
      ["TR-002", "Training plan completed", "تنفيذ خطة التدريب", 5],
      ["TR-003", "Training records available", "توفر سجلات التدريب", 3],
      ["TR-004", "Staff practical skills checked", "التحقق من المهارات العملية للعاملين", 5],
      ["TR-005", "New staff induction completed", "إتمام تهيئة العاملين الجدد", 5],
      ["TR-006", "Training needs identified", "تحديد الاحتياجات التدريبية", 4],
      ["TR-007", "Corrective training provided", "تقديم التدريب التصحيحي", 5],
      ["TR-008", "Skills checked after training", "التحقق من المهارات بعد التدريب", 5],
      ["TR-009", "Supervisors able to coach staff", "قدرة المشرفين على توجيه العاملين", 5],
      ["TR-010", "Training improves performance", "تحسّن الأداء نتيجة التدريب", 5],
      ["TR-011", "All shifts and roles covered", "تغطية جميع الورديات والأدوار", 4],
      ["TR-012", "Training materials up to date", "حداثة المواد التدريبية", 3],
    ],
  },
];

// Same rule the app enforces: 8+ chars with letters, numbers and a special character.
const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

async function seedPermissions(prisma) {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({ where: { code: p.code }, update: {}, create: p });
  }
  console.log(`✔ permissions: ${PERMISSIONS.length}`);
}

async function seedHousekeeping(prisma) {
  // Fail early on a typo, before anything is written.
  const total = COMPONENTS.reduce((s, c) => s + c.weight, 0);
  if (total !== 100) throw new Error(`Component weights total ${total}, must be 100`);
  const codes = COMPONENTS.flatMap((c) => c.questions.map((q) => q[0]));
  if (new Set(codes).size !== codes.length) throw new Error("Duplicate question codes");
  for (const c of COMPONENTS) {
    for (const [code, , , w] of c.questions) {
      if (w < 1 || w > 5) throw new Error(`${code}: weight must be 1-5`);
    }
  }
  const service = await prisma.service.upsert({
    where: { code: SERVICE.code },
    update: {},
    create: SERVICE,
  });
  // One transaction: the deferred weight-sum trigger only checks at COMMIT,
  // so the components may be inserted one by one.
  await prisma.$transaction(
    async (tx) => {
      for (const [ci, c] of COMPONENTS.entries()) {
        const component = await tx.serviceComponent.upsert({
          where: { service_id_sort_order: { service_id: service.id, sort_order: ci + 1 } },
          update: {},
          create: {
            service_id: service.id,
            name_en: c.nameEn,
            name_ar: c.nameAr,
            weight: c.weight,
            sort_order: ci + 1,
          },
        });
        for (const [qi, [code, textEn, textAr, weight]] of c.questions.entries()) {
          await tx.question.upsert({
            where: { code },
            update: {},
            create: {
              component_id: component.id,
              code,
              text_en: textEn,
              text_ar: textAr,
              weight,
              sort_order: qi + 1,
            },
          });
        }
      }
    },
    { timeout: 60_000 },
  );
  console.log(`✔ housekeeping: ${COMPONENTS.length} components, ${codes.length} questions`);
}

async function seedAdmin(prisma) {
  const existing = await prisma.user.findFirst({ where: { role: "admin", deleted_at: null } });
  if (existing) {
    console.log(`✔ admin already exists (${existing.email}) — left untouched`);
    return;
  }
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in .env to create the Admin account");
  }
  if (!PASSWORD_RE.test(password)) {
    throw new Error("ADMIN_PASSWORD needs 8+ characters with letters, numbers and a special character");
  }
  await prisma.user.create({
    data: {
      name: process.env.ADMIN_NAME?.trim() || "Admin",
      email,
      phone: process.env.ADMIN_PHONE?.trim() || "01229413779",
      password_hash: await bcrypt.hash(password, 12),
      role: "admin",
    },
  });
  console.log(`✔ admin created (${email})`);
}

// seed admin permission
async function seedAdminPermissions(prisma) {
  const adminUsers = await prisma.user.findMany({
    where: { role: 'admin', deleted_at: null },
    select: { id: true, email: true },
  });
  const permissions = await prisma.permission.findMany({ select: { code: true } });
  if (!adminUsers.length) throw new Error('Cannot seed UserPermission: no active admin user exists.');

  const rows = adminUsers.flatMap((user) => permissions.map(({ code }) => ({
    user_id: user.id,
    permission_code: code,
  })));
  if (rows.length) await prisma.userPermission.createMany({ data: rows, skipDuplicates: true });
  console.log(`✔ user_permissions: admin grants ensured for ${adminUsers.length} admin(s)`);
}


// seed of districts and governments

const API_URL = process.env.API_URL;
const NAME_FIELD = 'name_en';

async function fetchCountryData() {
  const response = await fetch(API_URL);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${API_URL} (status ${response.status})`);
  }
  const { data } = await response.json();
  return data;
}

async function seedGovernments(apiGovernorates,prisma) {
  const dbIdByApiId = new Map();
  for (const apiGovernorate of apiGovernorates) {
    const name = apiGovernorate[NAME_FIELD];
    const existing = await prisma.government.findFirst({ where: { name } });
    const government = existing ?? (await prisma.government.create({ data: { name } }));
    dbIdByApiId.set(apiGovernorate.id, government.id);
  }
  return dbIdByApiId;
}

function buildDistrictKey(governmentId, name) {
  return `${governmentId}:${name}`;
}

async function loadExistingDistrictKeys(prisma) {
  const districts = await prisma.district.findMany({
    select: { name: true, government_id: true },
  });

  return new Set(districts.map((d) => buildDistrictKey(d.government_id, d.name)));
}

function buildDistrictRows(apiDistricts, governmentIdByApiId, existingKeys) {
  const rows = [];
  const seenKeys = new Set(existingKeys);

  for (const apiDistrict of apiDistricts) {
    const governmentId = governmentIdByApiId.get(apiDistrict.parent_id);

    if (!governmentId) {
      console.warn(`Skipped "${apiDistrict.name_en}": unknown governorate "${apiDistrict.parent_id}"`);
      continue;
    }

    const name = apiDistrict[NAME_FIELD];
    const key = buildDistrictKey(governmentId, name);

    if (seenKeys.has(key)) continue;

    seenKeys.add(key);
    rows.push({ name, government_id: governmentId });
  }

  return rows;
}

async function seedDistricts(apiDistricts, governmentIdByApiId, prisma) {
  const existingKeys = await loadExistingDistrictKeys(prisma);
  const rows = buildDistrictRows(apiDistricts, governmentIdByApiId, existingKeys);
  if (rows.length === 0) {
    console.log('No new districts to seed.');
    return;
  }
  const { count } = await prisma.district.createMany({ data: rows });
  console.log(`Seeded ${count} districts (${apiDistricts.length} received from the API).`);
}

async function syncGovernmentsAndDistricts(prisma) {
  const { governorate, district } = await fetchCountryData();

  const governmentIdByApiId = await seedGovernments(governorate, prisma);
  console.log(`Governments ready: ${governmentIdByApiId.size}`);

  await seedDistricts(district, governmentIdByApiId, prisma);
}

// end of seed of districts and governments

async function main() {
  await seedPermissions(prisma);
  await seedHousekeeping(prisma);
  await seedAdmin(prisma);
  await syncGovernmentsAndDistricts(prisma);
  await seedAdminPermissions(prisma)
}

main()
  .catch((e) => {
    console.error("✖ seed failed:", e.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
