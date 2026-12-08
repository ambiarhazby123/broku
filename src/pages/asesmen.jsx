import { useState } from "react";
import NavbarDashboard from "../components/NavbarDashboard";
import { useNavigate } from "react-router-dom";
import { bangunPayload, kirimPrediksi } from "../predictApi";

export default function Asesmen() {
  const navigate = useNavigate();

  // Ambil data profil dan user dari localStorage
  const profileData = JSON.parse(localStorage.getItem("profileData") || "null");
  const userData = JSON.parse(localStorage.getItem("user") || "null");

  const role = profileData?.role || "Pemilik";
  const userId = userData?.id_user;
  const userEmail =
    userData?.email ||
    userData?.user_email ||
    profileData?.email ||
    profileData?.user_email ||
    localStorage.getItem("userEmail") ||
    "";

  const [lastSavedAssessmentDate, setLastSavedAssessmentDate] = useState(
    localStorage.getItem("lastAssessmentDate") || ""
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // =========================================================
  // PERTANYAAN OWNER & KARYAWAN
  // =========================================================
  const ownerSections = [
    {
      title: "Organizational Values",
      scale: [1, 2, 3, 4, 5],
      questions: [
        "Saya tidak ragu untuk menyampaikan kesulitan kerja kepada tim.",
        "Terdapat suasana kekeluargaan dalam lingkungan usaha.",
        "Semangat kerja dalam usaha tinggi.",
        "Kerja sama tim berjalan baik.",
        "Terdapat rasa saling percaya dalam usaha.",
        "Saya memandang usaha sebagai bentuk ibadah.",
      ],
    },
    {
      title: "Institutional Resources",
      scale: [1, 2, 3],
      questions: [
        "Usaha memiliki Nomor Induk Berusaha (NIB).",
        "Usaha mendapatkan bantuan pendanaan dari pemerintah.",
        "Usaha berpartisipasi dalam kegiatan pemerintah.",
        "Usaha menjalin kerja sama dengan pelaku usaha lain.",
        "Usaha memanfaatkan pemasaran digital.",
        "Usaha memiliki sumber keuangan yang jelas.",
      ],
    },
    {
      title: "Operational Stability",
      scale: [1, 2, 3, 4, 5],
      questions: [
        "Gaji karyawan dibayarkan tepat waktu.",
        "Peralatan usaha memadai.",
        "Ketersediaan bahan baku stabil.",
        "Permintaan produk stabil.",
        "Usaha memiliki hubungan jangka panjang dengan pelanggan.",
      ],
    },
    {
      title: "Economic Performance",
      scale: [1, 2, 3, 4, 5],
      questions: [
        "Jangkauan pasar usaha berkembang.",
        "Penjualan usaha meningkat.",
        "Utang usaha terkendali.",
        "Arus kas usaha berjalan baik.",
      ],
    },
  ];

  const employeeSections = [
    {
      title: "Organizational Values",
      scale: [1, 2, 3, 4, 5],
      questions: [
        "Saya merasa nyaman bekerja di lingkungan ini.",
        "Karyawan saling membantu satu sama lain.",
        "Hubungan antar rekan kerja berjalan baik.",
        "Saya merasa dihargai di tempat kerja.",
      ],
    },
    {
      title: "Quality of Workplace",
      scale: [1, 2, 3, 4, 5],
      questions: [
        "Lingkungan kerja nyaman.",
        "Jam kerja sesuai.",
        "Risiko kecelakaan kerja rendah.",
        "Beban kerja sesuai kemampuan.",
      ],
    },
    {
      title: "Leader Involvement",
      scale: [1, 2, 3, 4, 5],
      questions: [
        "Pemimpin bersikap adil.",
        "Pemimpin mendengarkan masukan karyawan.",
        "Pemimpin dekat dengan karyawan.",
      ],
    },
  ];

  const sections = role === "Karyawan" ? employeeSections : ownerSections;

  // =========================================================
  // STATE
  // =========================================================
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const current = sections[step];

  const handleSelect = (qIndex, value) => {
    setSubmitError("");
    setAnswers((prev) => ({
      ...prev,
      [`${step}-${qIndex}`]: value,
    }));
  };

  // =========================================================
  // PROGRESS CALCULATION
  // =========================================================
  const totalQuestions = sections.reduce((acc, s) => acc + s.questions.length, 0);
  const answered = Object.keys(answers).length;
  const progress = Math.round((answered / totalQuestions) * 100);

  // =========================================================
  // SUBMIT & INTEGRASI API
  // =========================================================
  const handleNext = async () => {
    if (isSubmitting) return;

    if (step < sections.length - 1) {
      setStep(step + 1);
      return;
    }

    setIsSubmitting(true);
    setSubmitError("");

    try {
      // 1. Hitung Skor Lokal untuk Navigasi UI
      const resultFactors = sections.map((section, sIndex) => {
        let total = 0;
        section.questions.forEach((_, qIndex) => {
          const val = answers[`${sIndex}-${qIndex}`] || 0;
          total += val;
        });

        const maxScale = section.scale.length === 3 ? 3 : 5;
        const score = (total / (section.questions.length * maxScale)) * 100;

        return {
          name: section.title,
          score: Math.round(score),
        };
      });

      const avg =
        resultFactors.reduce((acc, r) => acc + r.score, 0) / resultFactors.length;
      const totalSkorLokal = Math.round(avg);

      // 2. Kirim payload asesmen ke webhook n8n via VITE_N8N_WEBHOOK_URL
      const payload = bangunPayload(sections, answers, userId, role, userEmail);
      const prediksi = await kirimPrediksi(payload);

      // Simpan hasil prediksi & asesmen terakhir ke localStorage agar aman saat pindah halaman
      localStorage.setItem("lastPrediction", JSON.stringify(prediksi));
      localStorage.setItem(
        "lastAssessmentResult",
        JSON.stringify({
          factors: resultFactors,
          total: totalSkorLokal,
          role,
          prediksi,
        })
      );

      // 3. Coba simpan ke backend PHP jika tersedia (tidak menghalangi jika 405/tidak ada di Vercel)
      let savedDate = new Date().toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
      });

      try {
        const response = await fetch("/api-sisehat/save_assessment.php", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            id_user: userId,
            role,
            answers,
            prediksi,
          }),
        });

        if (response.ok) {
          const apiResult = await response.json().catch(() => null);
          if (apiResult?.tanggal_simpan) {
            savedDate = apiResult.tanggal_simpan;
          }
        }
      } catch {
        // Abaikan error endpoint PHP di lingkungan Vercel
      }

      localStorage.setItem("lastAssessmentDate", savedDate);
      setLastSavedAssessmentDate(savedDate);

      navigate("/hasil", {
        state: {
          factors: resultFactors,
          total: totalSkorLokal,
          role,
          prediksi,
        },
      });
    } catch (error) {
      console.error("Gagal mengirim asesmen ke webhook n8n:", error);
      setSubmitError(
        error?.message ||
          "Gagal mengirim data asesmen ke n8n. Pastikan tunnel Cloudflare dan n8n aktif."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#f4f7fb]">
      <NavbarDashboard />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-10 lg:px-12 xl:px-16">
        {/* HEADER */}
        <section className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="break-words text-2xl font-bold text-green-900 md:text-3xl">
              Asesmen Profil Organisasi
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-gray-500 sm:text-base">
              Lengkapi asesmen berdasarkan role Anda.
            </p>
          </div>

          {/* TAMPILAN TANGGAL DISETIAP PENYIMPANAN DATA ASESMEN */}
          {lastSavedAssessmentDate && (
            <div className="inline-flex max-w-max items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-2.5 text-xs font-semibold text-green-900 shadow-sm sm:mt-0">
              <span>🕒 Terakhir Disimpan:</span>
              <span className="font-bold text-green-950">
                {lastSavedAssessmentDate} WIB
              </span>
            </div>
          )}
        </section>

        {/* ROLE INFO */}
        <section className="mt-6 rounded-xl bg-green-50 p-4 text-sm leading-relaxed text-green-800">
          {role === "Pemilik" ? (
            <>
              Anda mengisi sebagai <b>Pemilik Usaha</b> (Operasional, Legal, Finansial).
            </>
          ) : (
            <>
              Anda mengisi sebagai <b>Karyawan</b> (Lingkungan kerja, Kepemimpinan).
            </>
          )}
        </section>

        {/* PROGRESS BAR */}
        <section className="mt-6 rounded-xl bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-2 flex justify-between gap-4 text-sm text-gray-500">
            <span>Progress</span>
            <span>
              {answered}/{totalQuestions}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-gray-200">
            <div
              className="h-2 rounded-full bg-green-800 transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
        </section>

        {/* QUESTIONS CARD */}
        <section className="mt-8 overflow-hidden rounded-xl bg-white shadow-sm">
          <div className="bg-green-900 px-4 py-4 font-semibold text-white sm:px-6">
            {step + 1}. {current.title}
          </div>

          <div className="space-y-6 p-4 sm:space-y-8 sm:p-6">
            {current.questions.map((q, i) => (
              <div
                key={i}
                className="rounded-xl border border-gray-100 p-4 sm:border-0 sm:p-0"
              >
                <p className="mb-4 text-sm font-medium leading-relaxed text-green-900 sm:mb-3">
                  {q}
                </p>

                <div className="flex flex-col gap-3 text-xs text-gray-400 sm:flex-row sm:items-center sm:justify-between">
                  <span className="shrink-0 text-[11px] font-medium uppercase tracking-wide sm:w-28">
                    {current.scale.length === 3 ? "TIDAK" : "SANGAT TIDAK SETUJU"}
                  </span>

                  <div className="grid grid-cols-3 gap-2 sm:flex sm:gap-3">
                    {current.scale.map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => handleSelect(i, num)}
                        className={`h-11 w-full rounded-md border font-bold transition sm:h-10 sm:w-10 ${
                          answers[`${step}-${i}`] === num
                            ? "border-green-800 bg-green-800 text-white"
                            : "bg-white hover:bg-gray-100"
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>

                  <span className="shrink-0 text-[11px] font-medium uppercase tracking-wide sm:w-28 sm:text-right">
                    {current.scale.length === 3 ? "YA" : "SANGAT SETUJU"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* PESAN ERROR JIKA PENGIRIMAN GAGAL */}
        {submitError && (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {submitError}
          </div>
        )}

        {/* NAVIGATION BUTTONS */}
        <div className="mt-8 flex flex-col-reverse gap-3 sm:mt-10 sm:flex-row sm:justify-center sm:gap-6">
          <button
            type="button"
            disabled={step === 0 || isSubmitting}
            onClick={() => setStep(step - 1)}
            className="w-full rounded-lg border bg-white px-6 py-3 text-gray-600 transition hover:bg-gray-50 disabled:opacity-30 sm:w-auto"
          >
            Sebelumnya
          </button>
          <button
            type="button"
            onClick={handleNext}
            disabled={
              isSubmitting || current.questions.some((_, i) => !answers[`${step}-${i}`])
            }
            className={`w-full rounded-lg px-8 py-3 font-bold text-white transition-all sm:w-auto ${
              isSubmitting || current.questions.some((_, i) => !answers[`${step}-${i}`])
                ? "cursor-not-allowed bg-gray-400"
                : "bg-green-800 shadow-md hover:bg-green-900"
            }`}
          >
            {step === sections.length - 1
              ? isSubmitting
                ? "Mengirim..."
                : "Simpan & Lihat Hasil"
              : "Selanjutnya"}
          </button>
        </div>
      </main>
    </div>
  );
}