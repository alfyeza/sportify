"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { Suspense, useState, useEffect } from "react";
import Link from "next/link";
import { daftarLapangan } from "@/lib/lapangan";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { useLanguage } from "@/components/LanguageProvider";
import { apiRequest } from "@/lib/api";
import { supabase } from "@/lib/supabase";

function generateBookingId() {
  return "SPT-" + Math.floor(100000 + Math.random() * 900000);
}

function getTodayDateString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function loadMidtransSnapScript() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") return reject(new Error("Browser tidak tersedia."));
    if (window.snap) return resolve(window.snap);

    const existingScript = document.getElementById("midtrans-snap-script");
    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(window.snap));
      return;
    }

    const script = document.createElement("script");
    script.id = "midtrans-snap-script";
    script.src = "https://app.sandbox.midtrans.com/snap/snap.js";
    script.setAttribute(
      "data-client-key",
      process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || ""
    );
    script.onload = () => resolve(window.snap);
    script.onerror = () => reject(new Error("Gagal memuat SDK Midtrans Snap."));
    document.body.appendChild(script);
  });
}

function BookingContent() {
  const searchParams = useSearchParams();
  const [sumberLapangan, setSumberLapangan] = useState(daftarLapangan);
  const router = useRouter();
  const { language } = useLanguage();

  const isEnglish = language === "en";

  const unit = searchParams.get("unit");
  const tanggal = searchParams.get("tanggal");
  const jam = searchParams.get("jam");
  const durasi = Number(searchParams.get("durasi")) || 1;
  const rawLapanganId = searchParams.get("lapangan");

  const UUID_MAP = {
    "1": "a1111111-aaaa-1111-aaaa-111111111111",
    "2": "a2222222-aaaa-2222-aaaa-222222222222",
    "3": "a3333333-aaaa-3333-aaaa-333333333333",
    "4": "a4444444-aaaa-4444-aaaa-444444444444",
    "5": "a5555555-aaaa-5555-aaaa-555555555555",
  };

  const [isLoadingLapangan, setIsLoadingLapangan] = useState(true);

  useEffect(() => {
    loadMidtransSnapScript().catch(() => { });

    async function fetchLapangans() {
      try {
        const res = await apiRequest("/lapangan");
        if (res.success && Array.isArray(res.data) && res.data.length > 0) {
          setSumberLapangan(res.data);
        }
      } catch (err) {
        console.warn("Fallback checkout lapangan:", err.message);
      } finally {
        setIsLoadingLapangan(false);
      }
    }

    fetchLapangans();
  }, []);

  const mappedLapanganId = UUID_MAP[rawLapanganId] || rawLapanganId;
  const staticMatch = daftarLapangan.find(
    (item) => String(item.id) === String(rawLapanganId)
  );

  const lapangan =
    sumberLapangan.find(
      (item) =>
        String(item.id) === String(mappedLapanganId) ||
        String(item.id) === String(rawLapanganId)
    ) ||
    (staticMatch
      ? sumberLapangan.find(
          (item) =>
            item.nama?.toLowerCase() === staticMatch.nama?.toLowerCase()
        ) || staticMatch
      : null);

  const dbLapanganId =
    (lapangan && String(lapangan.id).includes("-") ? String(lapangan.id) : null) ||
    mappedLapanganId;

  const [namaPemesan, setNamaPemesan] = useState("");
  const [emailPemesan, setEmailPemesan] = useState("");
  const [teleponPemesan, setTeleponPemesan] = useState("");
  const [metodePembayaran, setMetodePembayaran] = useState("qris");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [bookingSuccess, setBookingSuccess] = useState(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("token");

    if (!token) {
      const currentPath = `/booking?${searchParams.toString()}`;
      router.replace(`/login?redirect=${encodeURIComponent(currentPath)}`);
      return;
    }

    try {
      const savedUser = localStorage.getItem("sportify_user");
      if (savedUser) {
        const user = JSON.parse(savedUser);
        if (user.fullName) setNamaPemesan(user.fullName);
        if (user.email) setEmailPemesan(user.email);
        if (user.phone) setTeleponPemesan(user.phone);
      }
    } catch {
      // Abaikan jika JSON tidak valid
    }

    setIsCheckingAuth(false);
  }, [router, searchParams]);

  if (isCheckingAuth) {
    return (
      <>
        <Navbar />
        <main className="min-h-screen bg-background flex items-center justify-center px-5">
          <div className="text-center booking-loading">
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
            <p className="mt-4 text-sm font-medium text-gray-500 dark:text-gray-400">
              {isEnglish ? "Checking account access..." : "Memeriksa akses akun..."}
            </p>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  if (isLoadingLapangan && !lapangan) {
    return null;
  }

  if (!lapangan) {
    return (
      <>
        <Navbar />
        <main className="min-h-screen bg-background flex items-center justify-center px-4 py-12">
          <div className="liquid-info-card booking-empty-state text-center max-w-md w-full p-6 sm:p-8 dark:bg-[#1A1A1A] dark:border-white/10">
            <div className="text-4xl mb-4">!</div>
            <h1 className="text-xl sm:text-2xl font-bold text-dark-text dark:text-gray-100">
              {isEnglish ? "No Booking Found" : "Belum Ada Pemesanan"}
            </h1>
            <p className="text-gray-500 dark:text-gray-400 mt-3 leading-relaxed text-sm sm:text-base">
              {isEnglish
                ? "Please choose a sports venue before continuing with your booking."
                : "Silakan pilih tempat olahraga terlebih dahulu sebelum melanjutkan booking."}
            </p>
            <Link href="/lapangan" className="liquid-booking-button inline-flex mt-6">
              {isEnglish ? "Find a Court" : "Cari Lapangan"}
            </Link>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  const totalHarga = Number(lapangan.harga || 0);

  const hitungJamSelesai = (jamMulai, totalDurasi) => {
    if (!jamMulai) return "-";
    const [jamAwal] = jamMulai.split(":").map(Number);
    const jamAkhir = jamAwal + totalDurasi;
    if (jamAkhir > 24) return "24:00";
    return `${String(jamAkhir).padStart(2, "0")}:00`;
  };

  const jamSelesai = hitungJamSelesai(jam, durasi);

  const simpanKeLocalStorage = (bookingObj) => {
    const existing = JSON.parse(localStorage.getItem("sportify_bookings") || "[]");
    const filtered = existing.filter((item) => item.id !== bookingObj.id);
    localStorage.setItem("sportify_bookings", JSON.stringify([bookingObj, ...filtered]));
  };

  const handleProsesBooking = async (e) => {
    e.preventDefault();
    setErrorMessage("");

    const token = localStorage.getItem("token");
    if (!token) {
      const currentPath = `/booking?${searchParams.toString()}`;
      router.replace(`/login?redirect=${encodeURIComponent(currentPath)}`);
      return;
    }

    if (!namaPemesan.trim()) {
      setErrorMessage(isEnglish ? "Full name is required." : "Nama pemesan wajib diisi.");
      return;
    }

    if (!teleponPemesan.trim()) {
      setErrorMessage(
        isEnglish ? "WhatsApp / Phone number is required." : "Nomor WhatsApp / HP wajib diisi."
      );
      return;
    }

    if (!unit || !tanggal || !jam) {
      setErrorMessage(
        isEnglish
          ? "Booking details are incomplete. Please select a court schedule again."
          : "Detail booking belum lengkap. Silakan pilih jadwal lapangan kembali."
      );
      return;
    }

    setIsSubmitting(true);

    try {
      let bookingId = generateBookingId();
      let dbRecordId = null;

      // 1. Simpan pemesanan ke Supabase (wajib berhasil agar tercatat di database)
      const formattedJamMulai = jam.length === 5 ? `${jam}:00` : jam;
      const formattedJamSelesai = jamSelesai.length === 5 ? `${jamSelesai}:00` : jamSelesai;

      if (formattedJamSelesai <= formattedJamMulai) {
        setErrorMessage(
          isEnglish
            ? "Selected duration exceeds operating hours."
            : "Durasi bermain melebihi batas jam operasional hari tersebut."
        );
        setIsSubmitting(false);
        return;
      }

      const apiRes = await apiRequest("/booking", {
        method: "POST",
        body: JSON.stringify({
          lapangan_id: dbLapanganId,
          tanggal_main: tanggal,
          jam_mulai: formattedJamMulai,
          jam_selesai: formattedJamSelesai,
          durasi_jam: durasi,
          total_biaya: totalHarga,
          catatan: `Unit: ${unit}. Metode: ${metodePembayaran.toUpperCase()}. Pemesan: ${namaPemesan.trim()}`,
        }),
      });

      if (!apiRes.success || !apiRes.data) {
        throw new Error(apiRes.message || "Gagal menyimpan pemesanan ke database.");
      }

      dbRecordId = apiRes.data.id;
      bookingId = apiRes.data.kodeBooking || apiRes.data.bookingId || bookingId;

      const kategoriUtama = Array.isArray(lapangan.kategori)
        ? lapangan.kategori[0]
        : lapangan.kategori || "Padel";

      const baseBooking = {
        id: bookingId,
        dbId: dbRecordId,
        tempat: lapangan.nama,
        lapangan: unit,
        kategori: kategoriUtama,
        tanggal: tanggal,
        jam: `${jam} - ${jamSelesai}`,
        durasi: `${durasi} Jam`,
        total: totalHarga,
        statusBooking: "Pending",
        statusPembayaran: "Pending",
        metodePembayaran,
        customer: {
          name: namaPemesan.trim(),
          email: emailPemesan.trim(),
          phone: teleponPemesan.trim(),
        },
        createdAt: getTodayDateString(),
      };

      simpanKeLocalStorage(baseBooking);

      // 2. Jika bukan COD (Bayar di Tempat), buka Midtrans Snap
      if (metodePembayaran !== "cod") {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token || token;

        const midtransRes = await fetch("/api/midtrans", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            bookingId: dbRecordId,
            orderId: bookingId,
            grossAmount: totalHarga,
            customerDetails: {
              name: namaPemesan.trim(),
              email: emailPemesan.trim() || "penyewa@sportify.test",
              phone: teleponPemesan.trim(),
            },
            itemDetails: [
              {
                id: String(dbLapanganId || "LAP-1"),
                price: totalHarga,
                quantity: 1,
                name: `${lapangan.nama} (${unit})`,
              },
            ],
          }),
        });

        const midtransData = await midtransRes.json();

        if (!midtransRes.ok || !midtransData.token) {
          throw new Error(midtransData.message || "Gagal menghubungkan ke Midtrans.");
        }

        const snap = await loadMidtransSnapScript();
        setIsSubmitting(false);

        snap.pay(midtransData.token, {
          onSuccess: async (result) => {
            try {
              const verifyRes = await fetch("/api/midtrans/verify", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({
                  midtransOrderId: result?.order_id,
                  bookingId: dbRecordId,
                }),
              });

              const verifyData = await verifyRes.json();
              if (!verifyRes.ok || !verifyData.success) {
                throw new Error(verifyData?.message || "Verifikasi pembayaran Midtrans gagal.");
              }

              const paidBooking = {
                ...baseBooking,
                statusBooking: "Confirmed",
                statusPembayaran: "Paid",
              };
              simpanKeLocalStorage(paidBooking);
              setBookingSuccess(paidBooking);
            } catch (err) {
              setErrorMessage(
                err.message ||
                  "Pembayaran diterima Midtrans, tetapi gagal sinkron ke database. Cek Riwayat Booking."
              );
              setBookingSuccess(baseBooking);
            }
          },
          onPending: () => {
            setBookingSuccess(baseBooking);
          },
          onError: () => {
            setErrorMessage(
              isEnglish
                ? "Payment failed in Midtrans. You can retry payment from Booking History."
                : "Pembayaran gagal diproses Midtrans. Kamu bisa ulangi bayar dari halaman Riwayat Booking."
            );
            setBookingSuccess(baseBooking);
          },
          onClose: () => {
            setBookingSuccess(baseBooking);
          },
        });
        return;
      }

      // 3. Jika COD (Bayar di Tempat)
      setBookingSuccess(baseBooking);
    } catch (err) {
      setErrorMessage(
        err.message ||
        (isEnglish
          ? "Failed to process booking. Please try again."
          : "Gagal memproses pemesanan. Silakan coba lagi.")
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Navbar />

      <main className="booking-confirmation-page min-h-screen bg-background dark:bg-[#1A1A1A] px-4 sm:px-6 py-8 sm:py-12 md:py-14">
        <div className="booking-content max-w-3xl mx-auto min-w-0">
          <Link
            href={`/lapangan/${lapangan.id}/booking`}
            className="booking-back inline-flex items-center gap-2 text-primary font-semibold text-sm hover:opacity-70 transition"
          >
            ← {isEnglish ? "Back to Schedule Selection" : "Kembali ke Pilih Jadwal"}
          </Link>

          <div className="booking-page-header mt-6 sm:mt-7 mb-7 sm:mb-8">
            <span className="booking-label inline-block px-4 py-2 rounded-full bg-[#FFF0E8] dark:bg-[#38251B] text-primary text-xs font-bold tracking-wider">
              SPORTIFY BOOKING
            </span>

            <h1 className="text-2xl sm:text-4xl font-bold text-dark-text dark:text-gray-100 mt-4">
              {isEnglish ? "Booking & Payment Summary" : "Ringkasan & Pembayaran"}
            </h1>

            <p className="text-gray-500 dark:text-gray-400 mt-3 text-sm sm:text-base leading-relaxed">
              {isEnglish
                ? "Review your booking details and complete payment via Midtrans."
                : "Periksa kembali detail pemesanan dan selesaikan pembayaran melalui Midtrans."}
            </p>
          </div>

          <div className="liquid-booking-page-card booking-main-card w-full min-w-0 !bg-white dark:!bg-[#1A1A1A] !border-gray-200 dark:!border-white/10">
            <div className="booking-venue-info flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-primary font-bold tracking-wider uppercase">
                  {isEnglish ? "Booking Details" : "Detail Pemesanan"}
                </p>

                <h2 className="text-xl sm:text-2xl font-bold text-dark-text dark:text-gray-100 mt-2 break-words">
                  {lapangan.nama}
                </h2>

                <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 flex items-start gap-2">
                  <span className="shrink-0">📍</span>
                  <span className="min-w-0 break-words">{lapangan.lokasi}</span>
                </p>
              </div>

              <div className="booking-venue-badge bg-[#FFF0E8] dark:bg-[#38251B] text-primary px-4 py-2 rounded-full text-sm font-semibold w-fit shrink-0">
                Midtrans Payment
              </div>
            </div>

            <div className="liquid-booking-divider dark:border-white/10" />

            <div className="booking-details space-y-4 sm:space-y-5 w-full min-w-0">
              <div className="liquid-summary-row dark:text-gray-300">
                <span>{isEnglish ? "Sports Venue" : "Tempat Olahraga"}</span>
                <strong className="dark:text-gray-100">{lapangan.nama}</strong>
              </div>

              <div className="liquid-summary-row dark:text-gray-300">
                <span>{isEnglish ? "Court Unit" : "Unit Lapangan"}</span>
                <strong className="dark:text-gray-100">{unit || "-"}</strong>
              </div>

              <div className="liquid-summary-row dark:text-gray-300">
                <span>{isEnglish ? "Playing Date" : "Tanggal Bermain"}</span>
                <strong className="dark:text-gray-100">{tanggal || "-"}</strong>
              </div>

              <div className="liquid-summary-row dark:text-gray-300">
                <span>{isEnglish ? "Playing Time" : "Waktu Bermain"}</span>
                <strong className="dark:text-gray-100">
                  {jam ? `${jam} - ${jamSelesai}` : "-"}
                </strong>
              </div>

              <div className="liquid-summary-row dark:text-gray-300">
                <span>{isEnglish ? "Playing Duration" : "Durasi Bermain"}</span>
                <strong className="dark:text-gray-100">
                  {durasi} {isEnglish ? "hour(s)" : "Jam"}
                </strong>
              </div>
            </div>

            <div className="liquid-booking-divider dark:border-white/10" />

            <div className="booking-form-section space-y-4 min-w-0">
              <h3 className="font-bold text-dark-text dark:text-gray-100 text-base sm:text-lg">
                {isEnglish ? "Customer Information" : "Data Pemesan"}
              </h3>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                  {isEnglish ? "Full Name" : "Nama Lengkap"}{" "}
                  <span className="text-red-500">*</span>
                </label>

                <input
                  type="text"
                  value={namaPemesan}
                  onChange={(e) => setNamaPemesan(e.target.value)}
                  placeholder={isEnglish ? "Enter full name" : "Masukkan nama lengkap"}
                  className="liquid-auth-input booking-input w-full text-sm dark:bg-[#38251B] dark:text-gray-100 dark:border-white/10 dark:placeholder:text-gray-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                    {isEnglish ? "WhatsApp / Phone" : "No. WhatsApp / HP"}{" "}
                    <span className="text-red-500">*</span>
                  </label>

                  <input
                    type="tel"
                    value={teleponPemesan}
                    onChange={(e) => setTeleponPemesan(e.target.value)}
                    placeholder="Contoh: 08123456789"
                    className="liquid-auth-input booking-input w-full text-sm dark:bg-[#38251B] dark:text-gray-100 dark:border-white/10 dark:placeholder:text-gray-500"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                    Email ({isEnglish ? "Optional" : "Opsional"})
                  </label>

                  <input
                    type="email"
                    value={emailPemesan}
                    onChange={(e) => setEmailPemesan(e.target.value)}
                    placeholder="email@example.com"
                    className="liquid-auth-input booking-input w-full text-sm dark:bg-[#38251B] dark:text-gray-100 dark:border-white/10 dark:placeholder:text-gray-500"
                  />
                </div>
              </div>
            </div>

            <div className="liquid-booking-divider dark:border-white/10" />

            <div className="booking-payment-section space-y-3 min-w-0">
              <h3 className="font-bold text-dark-text dark:text-gray-100 text-base sm:text-lg">
                {isEnglish ? "Payment Method" : "Metode Pembayaran"}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setMetodePembayaran("qris")}
                  className={`booking-payment-option p-3.5 rounded-2xl border text-left transition ${metodePembayaran === "qris"
                    ? "border-primary bg-[#FFF0E8] dark:bg-[#38251B] text-primary ring-1 ring-primary"
                    : "border-gray-200 bg-white text-dark-text hover:border-gray-300 dark:border-white/10 dark:bg-[#1A1A1A] dark:text-gray-100 dark:hover:border-white/20"
                    }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">QRIS & E-Wallet</span>
                    <span className="text-xs bg-primary text-white px-1.5 py-0.5 rounded shrink-0">
                      Midtrans
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    QRIS, GoPay, ShopeePay, Dana
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMetodePembayaran("transfer")}
                  className={`booking-payment-option p-3.5 rounded-2xl border text-left transition ${metodePembayaran === "transfer"
                    ? "border-primary bg-[#FFF0E8] dark:bg-[#38251B] text-primary ring-1 ring-primary"
                    : "border-gray-200 bg-white text-dark-text hover:border-gray-300 dark:border-white/10 dark:bg-[#1A1A1A] dark:text-gray-100 dark:hover:border-white/20"
                    }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">Virtual Account</span>
                    <span className="text-xs bg-primary text-white px-1.5 py-0.5 rounded shrink-0">
                      Midtrans
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    BCA, BNI, BRI, Mandiri VA
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMetodePembayaran("cod")}
                  className={`booking-payment-option p-3.5 rounded-2xl border text-left transition ${metodePembayaran === "cod"
                    ? "border-primary bg-[#FFF0E8] dark:bg-[#38251B] text-primary ring-1 ring-primary"
                    : "border-gray-200 bg-white text-dark-text hover:border-gray-300 dark:border-white/10 dark:bg-[#1A1A1A] dark:text-gray-100 dark:hover:border-white/20"
                    }`}
                >
                  <div className="font-bold text-sm">Bayar di Tempat</div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Bayar langsung di kasir
                  </p>
                </button>
              </div>
            </div>

            <div className="liquid-booking-divider dark:border-white/10" />

            <div className="booking-payment-details bg-[#FFF0E8]/70 dark:bg-[#38251B] rounded-2xl p-4 sm:p-6 w-full min-w-0">
              <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">
                {isEnglish ? "Payment Details" : "Rincian Pembayaran"}
              </p>

              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 mt-5">
                <span className="text-gray-600 dark:text-gray-300 text-sm min-w-0">
                  {isEnglish ? "Price per session" : "Harga per sesi"}
                </span>
                <span className="font-semibold text-dark-text dark:text-gray-100 text-sm sm:text-base whitespace-nowrap tabular-nums">
                  Rp {totalHarga.toLocaleString("id-ID")}
                </span>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 mt-4">
                <span className="text-gray-600 dark:text-gray-300 text-sm min-w-0">
                  {isEnglish ? "Playing Duration" : "Durasi Bermain"}
                </span>
                <span className="font-semibold text-dark-text dark:text-gray-100 text-sm sm:text-base whitespace-nowrap">
                  {durasi} {isEnglish ? "hour(s)" : "Jam"}
                </span>
              </div>

              <div className="border-t border-primary/10 dark:border-white/10 my-5" />

              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <span className="font-bold text-dark-text dark:text-gray-100 text-sm sm:text-base min-w-0">
                  {isEnglish ? "Total Payment" : "Total Pembayaran"}
                </span>
                <span className="text-lg sm:text-2xl font-bold text-primary whitespace-nowrap tabular-nums">
                  Rp {totalHarga.toLocaleString("id-ID")}
                </span>
              </div>
            </div>

            {errorMessage && (
              <div className="booking-error mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-300 text-sm border border-red-200 dark:border-red-500/20">
                {errorMessage}
              </div>
            )}

            <button
              type="button"
              onClick={handleProsesBooking}
              disabled={isSubmitting}
              className="liquid-booking-button booking-confirm-button flex w-full mt-7 sm:mt-8 justify-center items-center gap-3 disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting
                ? isEnglish
                  ? "Opening Midtrans..."
                  : "Menghubungkan Midtrans..."
                : metodePembayaran === "cod"
                  ? isEnglish
                    ? "Submit Booking Request"
                    : "Kirim Permintaan Booking"
                  : isEnglish
                    ? "Proceed to Midtrans Payment"
                    : "Bayar Sekarang via Midtrans"}
              <span>→</span>
            </button>
          </div>
        </div>

        {/* MODAL SUKSES PEMESANAN */}
        {bookingSuccess && (
          <div className="booking-success-overlay fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4 py-8 backdrop-blur-sm">
            <div className="booking-success-modal max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/70 bg-white/95 dark:border-white/10 dark:bg-[#1A1A1A] p-6 sm:p-8 shadow-2xl backdrop-blur-2xl text-center">
              <div className="booking-success-icon w-16 h-16 rounded-full bg-[#FFF0E8] dark:bg-[#38251B] text-primary flex items-center justify-center text-3xl font-bold mx-auto mb-4">
                ✓
              </div>

              <span className="inline-block px-4 py-1.5 rounded-full bg-[#FFF0E8] dark:bg-[#38251B] text-primary text-xs font-bold tracking-wider mb-2">
                {bookingSuccess.statusPembayaran === "Paid"
                  ? "PEMBAYARAN LUNAS"
                  : "BOOKING TERCATAT"}
              </span>

              <h2 className="text-2xl font-bold text-dark-text dark:text-gray-100">
                {bookingSuccess.statusPembayaran === "Paid"
                  ? "Pembayaran Midtrans Berhasil!"
                  : "Permintaan Booking Berhasil Dikirim!"}
              </h2>

              <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
                {bookingSuccess.statusPembayaran === "Paid"
                  ? "Pembayaran telah terverifikasi otomatis oleh Midtrans dan jadwalmu sudah dikonfirmasi."
                  : "Booking tercatat. Kamu bisa menyelesaikan pembayaran kapan saja di halaman Riwayat Booking."}
              </p>

              <div className="bg-[#FFF0E8]/70 dark:bg-[#38251B] rounded-2xl p-4 my-6 text-left space-y-3 text-sm">
                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 items-start">
                  <span className="text-gray-500 dark:text-gray-400">ID Booking:</span>
                  <span className="font-bold text-primary text-right break-words">
                    {bookingSuccess.id}
                  </span>
                </div>

                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 items-start">
                  <span className="text-gray-500 dark:text-gray-400">Venue:</span>
                  <span className="font-semibold text-dark-text dark:text-gray-100 text-right break-words">
                    {bookingSuccess.tempat}
                  </span>
                </div>

                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 items-start">
                  <span className="text-gray-500 dark:text-gray-400">Unit:</span>
                  <span className="font-semibold text-dark-text dark:text-gray-100 text-right break-words">
                    {bookingSuccess.lapangan}
                  </span>
                </div>

                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 items-start">
                  <span className="text-gray-500 dark:text-gray-400">Jadwal:</span>
                  <span className="font-semibold text-dark-text dark:text-gray-100 text-right break-words">
                    {bookingSuccess.tanggal} • {bookingSuccess.jam}
                  </span>
                </div>

                <div className="border-t border-primary/10 dark:border-white/10 pt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center">
                  <span className="font-bold text-dark-text dark:text-gray-100">
                    Total Pembayaran:
                  </span>
                  <span className="font-bold text-primary text-base whitespace-nowrap tabular-nums">
                    Rp {bookingSuccess.total.toLocaleString("id-ID")}
                  </span>
                </div>

                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center">
                  <span className="text-gray-500 dark:text-gray-400">Status Pembayaran:</span>
                  <span
                    className={`font-bold ${bookingSuccess.statusPembayaran === "Paid"
                        ? "text-green-600 dark:text-green-400"
                        : "text-yellow-700 dark:text-yellow-400"
                      }`}
                  >
                    {bookingSuccess.statusPembayaran === "Paid"
                      ? "Lunas (Midtrans)"
                      : "Menunggu Pembayaran"}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => router.push("/riwayat")}
                  className="liquid-booking-button flex-1 justify-center"
                >
                  {isEnglish ? "View Booking History" : "Lihat Riwayat Booking"}
                </button>

                <button
                  type="button"
                  onClick={() => router.push("/")}
                  className="booking-home-button rounded-full border border-gray-300 dark:border-white/15 py-3 px-5 text-sm font-semibold text-gray-600 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-white/5 transition flex-1"
                >
                  {isEnglish ? "Back to Home" : "Kembali ke Beranda"}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </>
  );
}

export default function BookingPage() {
  return (
    <Suspense
      fallback={
        <>
          <Navbar />
          <div className="min-h-screen flex items-center justify-center bg-background px-4">
            <p className="text-gray-500 dark:text-gray-400 text-sm">
              Memuat ringkasan booking...
            </p>
          </div>
          <Footer />
        </>
      }
    >
      <BookingContent />
    </Suspense>
  );
}