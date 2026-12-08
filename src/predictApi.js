const FACTOR_KEYS = {
  "Organizational Values": "nilai_organisasi",
  "Institutional Resources": "sumber_daya",
  "Operational Stability": "stabilitas",
  "Economic Performance": "kinerja",
  "Quality of Workplace": "lingkungan_kerja",
  "Leader Involvement": "kepemimpinan",
};

const ALL_FACTOR_KEYS = Object.values(FACTOR_KEYS);

function formatIdUmkm(userId) {
  const raw = String(userId ?? "").trim();
  const match = raw.match(/(\d+)/);
  const num = match ? Number.parseInt(match[1], 10) : 1;
  const clamped = Number.isFinite(num) && num > 0 ? num % 1000 : 1;
  const finalNum = clamped === 0 ? 1 : clamped;
  return `UMKM${String(finalNum).padStart(3, "0")}`;
}

export function bangunPayload(sections, answers, userId, role, email = "") {
  const safeUserId =
    userId !== undefined && userId !== null && String(userId).trim() !== ""
      ? userId
      : "UMKM001";

  if (!Array.isArray(sections) || sections.length === 0) {
    throw new Error("Bagian asesmen tidak tersedia.");
  }

  // Nilai default 1-5 untuk semua 6 faktor agar lolos validasi bilangan bulat 1-5 di n8n
  const factorScores = ALL_FACTOR_KEYS.reduce((acc, key) => {
    acc[key] = 3;
    return acc;
  }, {});

  sections.forEach((section, sectionIndex) => {
    const factorKey = FACTOR_KEYS[section.title];

    if (!factorKey) {
      throw new Error(`Bagian asesmen tidak dikenali: ${section.title}`);
    }

    const values = section.questions.map((_, questionIndex) => {
      const value = Number(answers[`${sectionIndex}-${questionIndex}`]);

      if (!Number.isInteger(value) || !section.scale.includes(value)) {
        throw new Error(`Jawaban belum lengkap pada bagian ${section.title}.`);
      }

      return value;
    });

    const maxScale = Math.max(...section.scale);
    const average = values.reduce((total, value) => total + value, 0) / values.length;
    const normalizedScore =
      maxScale === 1
        ? 3
        : Math.min(5, Math.max(1, Math.round(((average - 1) / (maxScale - 1)) * 4 + 1)));

    factorScores[factorKey] = normalizedScore;
  });

  const cleanEmail = typeof email === "string" ? email.trim() : "";

  return {
    id_umkm: formatIdUmkm(safeUserId),
    id_user: safeUserId,
    role: role || "Pemilik",
    ...(cleanEmail ? { email: cleanEmail } : {}),
    ...factorScores,
  };
}

export async function kirimPrediksi(payload) {
  const webhookUrl = import.meta.env.VITE_N8N_WEBHOOK_URL;

  if (!webhookUrl) {
    throw new Error("URL webhook belum diatur pada VITE_N8N_WEBHOOK_URL.");
  }

  let response;

  try {
    response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    throw new Error(`Tidak dapat menghubungi webhook n8n: ${error.message}`);
  }

  const responseText = await response.text();
  let result;

  try {
    result = responseText ? JSON.parse(responseText) : null;
  } catch {
    throw new Error("Respons webhook n8n bukan JSON yang valid.");
  }

  if (!response.ok) {
    throw new Error(
      result?.message || `Webhook n8n mengembalikan HTTP ${response.status}.`
    );
  }

  if (result?.success === false) {
    const details = Array.isArray(result.errors)
      ? result.errors.join(" ")
      : result.message;
    throw new Error(details || "Webhook n8n menolak data asesmen.");
  }

  const prediction = result?.data ?? result;

  if (
    !prediction ||
    typeof prediction.status !== "string" ||
    typeof prediction.label !== "string" ||
    !Number.isFinite(Number(prediction.total_skor))
  ) {
    throw new Error("Format hasil prediksi n8n tidak sesuai.");
  }

  return prediction;
}