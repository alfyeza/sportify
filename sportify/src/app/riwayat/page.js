"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import LoadingState from "@/components/LoadingState";
import EmptyState from "@/components/EmptyState";
import { useLanguage } from "@/components/LanguageProvider";
import { apiRequest } from "@/lib/api";
import { supabase } from "@/lib/supabase";

const formatRupiah = (angka) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(angka) || 0);

const formatTanggal = (tanggal, isEnglish) => {
  if (!tanggal) return "-";
  const dateObj = new Date(`${tanggal}T00:00:00`);
  if (isNaN(dateObj.getTime())) return tanggal;
  return dateObj.toLocaleDateString(isEnglish ? "en-US" : "id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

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

const statusBookingStyle = {
  Pending: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400 border-yellow-500/20",
  Confirmed: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20",
  Completed: "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/20",
  Cancelled: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20",
};

const statusPembayaranStyle = {
  Paid: "bg-green-500/10 text-green-700 dark:text-green-400",
  Pending: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400",
  Refunded: "bg-purple-500/10 text-purple-700 dark:text-purple-400",
  Failed: "bg-red-500/10 text-red-700 dark:text-red-400",
};

const surfaceStyle = {
  backgroundColor: "var(--bg-card)",
  borderColor: "var(--border-main)",
};

const textSecondaryStyle = { color: "var(--text-secondary)" };
const textMutedStyle = { color: "var(--text-muted)" };

export default function RiwayatPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const isEnglish = language === "English" || language === "en";

  const [filter, setFilter] = useState("All");
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState(null);

  const translations = {
    title: isEnglish ? "Booking History" : "Riwayat Booking",
    subtitle: isEnglish
      ? "Keep track of all your sports field bookings."
      : "Lihat dan pantau semua riwayat pemesanan lapangan olahraga kamu.",
    all: isEnglish ? "All" : "Semua",
    pending: isEnglish ? "Pending" : "Menunggu",
    confirmed: isEnglish ? "Confirmed" : "Dikonfirmasi",
    completed: isEnglish ? "Completed" : "Selesai",
    cancelled: isEnglish ? "Cancelled" : "Dibatalkan",
    bookingId: isEnglish ? "Booking ID" : "ID Booking",
    field: isEnglish ? "Field" : "Lapangan",
    date: isEnglish ? "Playing Date" : "Tanggal Bermain",
    time: isEnglish ? "Playing Time" : "Jam Bermain",
    duration: isEnglish ? "Duration" : "Durasi",
    total: isEnglish ? "Total Payment" : "Total Pembayaran",
    bookingStatus: isEnglish ? "Booking Status" : "Status Booking",
    paymentStatus: isEnglish ? "Payment Status" : "Status Pembayaran",
    detail: isEnglish ? "View Details" : "Lihat Detail",
    empty: isEnglish ? "No booking history found." : "Belum ada riwayat booking.",
    emptyDescription: isEnglish
      ? "Your bookings will appear here."
      : "Riwayat pemesanan kamu akan muncul di sini.",
    detailTitle: isEnglish ? "Booking Details" : "Detail Booking",
    venue: isEnglish ? "Sports Venue" : "Tempat Olahraga",
    category: isEnglish ? "Sport Category" : "Kategori Olahraga",
    close: isEnglish ? "Close" : "Tutup",
    cancel: isEnglish ? "Cancel Booking" : "Batalkan Pesanan",
    cancelTitle: isEnglish ? "Cancel This Booking?" : "Batalkan Pesanan Ini?",
    cancelDescription: isEnglish
      ? "Are you sure you want to cancel this booking? This action cannot be undone."
      : "Apakah kamu yakin ingin membatalkan pesanan ini? Tindakan ini tidak dapat dibatalkan kembali.",
    cancelWarning: isEnglish
      ? "Make sure you have checked your booking details before continuing."
      : "Pastikan kamu sudah memeriksa detail pesanan sebelum melanjutkan.",
    confirmCancel: isEnglish ? "Yes, Cancel Booking" : "Ya, Batalkan Pesanan",
    keepBooking: isEnglish ? "Keep Booking" : "Jangan Batalkan",
    cancelledNotice: isEnglish
      ? "This booking has been cancelled."
      : "Pesanan ini sudah dibatalkan.",
    timeline: isEnglish ? "Booking Progress" : "Perjalanan Pesanan",
    created: isEnglish ? "Booking Created" : "Pesanan Dibuat",
    createdDescription: isEnglish
      ? "Your booking has been registered."
      : "Pesanan berhasil dibuat.",
    confirmedTitle: isEnglish ? "Booking Confirmed" : "Pesanan Dikonfirmasi",
    waitingConfirmation: isEnglish
      ? "Waiting for venue confirmation."
      : "Menunggu konfirmasi dari pihak lapangan.",
    confirmedDescription: isEnglish
      ? "Your booking has been confirmed."
      : "Pesanan telah dikonfirmasi.",
    completedTitle: isEnglish ? "Booking Completed" : "Pesanan Selesai",
    completedDescription: isEnglish
      ? "Enjoy your sports session!"
      : "Selamat menikmati sesi olahraga!",
    cancelledTitle: isEnglish ? "Booking Cancelled" : "Pesanan Dibatalkan",
    cancelledDescription: isEnglish
      ? "This booking has been cancelled."
      : "Pesanan ini telah dibatalkan.",
  };

  const filters = [
    { value: "All", label: translations.all },
    { value: "Pending", label: translations.pending },
    { value: "Confirmed", label: translations.confirmed },
    { value: "Completed", label: translations.completed },
    { value: "Cancelled", label: translations.cancelled },
  ];

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      router.replace("/login?redirect=%2Friwayat");
      return;
    }

    loadMidtransSnapScript().catch(() => { });

    async function loadRiwayat() {
      try {
        const res = await apiRequest("/booking");
        if (res.success && Array.isArray(res.data)) {
          setBookings(res.data);
          localStorage.setItem("sportify_bookings", JSON.stringify(res.data));
          return;
        }
      } catch (error) {
        console.warn("Gagal membaca riwayat dari Supabase, beralih ke cache:", error.message);
      }

      try {
        const stored = localStorage.getItem("sportify_bookings");
        if (stored) {
          const parsed = JSON.parse(stored);
          setBookings(Array.isArray(parsed) ? parsed : []);
        } else {
          setBookings([]);
        }
      } catch {
        setBookings([]);
      } finally {
        setLoading(false);
      }
    }

    loadRiwayat().finally(() => setLoading(false));
  }, [router]);

  const handleBayarMidtrans = async (booking) => {
    try {
      setPayingId(booking.id);
      let user = {};
      try {
        user = JSON.parse(localStorage.getItem("sportify_user") || "{}");
      } catch {
        user = {};
      }

      const targetDbId = booking.dbId || booking.id;
      const isUuidBooking = targetDbId && !String(targetDbId).startsWith("SPT-");
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token || localStorage.getItem("token") || "";

      const res = await fetch("/api/midtrans", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          bookingId: isUuidBooking ? targetDbId : undefined,
          orderId: booking.kodeBooking || booking.id,
          grossAmount: booking.total,
          customerDetails: {
            name: user.fullName || booking.customer?.name || "Penyewa Sportify",
            email: user.email || booking.customer?.email || "penyewa@sportify.test",
            phone: user.phone || booking.customer?.phone || "08123456789",
          },
          itemDetails: [
            {
              id: String(booking.lapanganId || "LAP-1"),
              price: booking.total,
              quantity: 1,
              name: `${booking.tempat} (${booking.lapangan})`,
            },
          ],
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.token) {
        throw new Error(data.message || "Gagal memulai transaksi Midtrans.");
      }

      const snap = await loadMidtransSnapScript();
      snap.pay(data.token, {
        onSuccess: async (result) => {
          if (isUuidBooking) {
            try {
              const verifyRes = await fetch("/api/midtrans/verify", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({
                  midtransOrderId: result?.order_id,
                  bookingId: targetDbId,
                }),
              });

              const verifyData = await verifyRes.json();
              if (!verifyRes.ok || !verifyData.success) {
                throw new Error(verifyData?.message || "Gagal verifikasi pembayaran Midtrans.");
              }
            } catch (err) {
              window.alert(
                err.message ||
                  "Pembayaran berhasil di Midtrans, namun gagal memperbarui status di database."
              );
              return;
            }
          }

          const updated = bookings.map((b) =>
            b.id === booking.id
              ? { ...b, statusBooking: "Confirmed", statusPembayaran: "Paid" }
              : b
          );
          setBookings(updated);
          localStorage.setItem("sportify_bookings", JSON.stringify(updated));
          setSelectedBooking((prev) =>
            prev?.id === booking.id
              ? { ...prev, statusBooking: "Confirmed", statusPembayaran: "Paid" }
              : prev
          );
          window.alert("Pembayaran Midtrans berhasil! Status pesanan sudah Lunas.");
        },
        onPending: () => {
          window.alert("Menunggu penyelesaian pembayaran di Midtrans.");
        },
        onError: () => {
          window.alert("Pembayaran gagal diproses.");
        },
      });
    } catch (err) {
      window.alert(err.message || "Gagal membuka pembayaran Midtrans.");
    } finally {
      setPayingId(null);
    }
  };

  const canCancelBooking = (booking) =>
    booking.statusBooking === "Pending" || booking.statusBooking === "Confirmed";

  const canPayMidtrans = (booking) =>
    booking.statusPembayaran === "Pending" && booking.statusBooking !== "Cancelled";

  const getBookingStatus = (status) => {
    const labels = {
      Pending: translations.pending,
      Confirmed: translations.confirmed,
      Completed: translations.completed,
      Cancelled: translations.cancelled,
    };
    return labels[status] || status || "-";
  };

  const getPaymentStatus = (status) => {
    const labels = {
      Paid: isEnglish ? "Paid" : "Lunas",
      Pending: isEnglish ? "Pending" : "Menunggu",
      Refunded: isEnglish ? "Refunded" : "Dikembalikan",
      Failed: isEnglish ? "Failed" : "Gagal",
    };
    return labels[status] || status || "-";
  };

  const getBookingTimeline = (status) => {
    if (status === "Cancelled") {
      return [
        { title: translations.created, description: translations.createdDescription, completed: true },
        {
          title: translations.cancelledTitle,
          description: translations.cancelledDescription,
          completed: true,
          cancelled: true,
        },
      ];
    }

    return [
      { title: translations.created, description: translations.createdDescription, completed: true },
      {
        title: translations.confirmedTitle,
        description:
          status === "Pending"
            ? translations.waitingConfirmation
            : translations.confirmedDescription,
        completed: status === "Confirmed" || status === "Completed",
      },
      {
        title: translations.completedTitle,
        description: translations.completedDescription,
        completed: status === "Completed",
      },
    ];
  };

  const handleCancelBooking = async () => {
    if (!cancelTarget) return;

    try {
      const targetDbId = cancelTarget.dbId || cancelTarget.id;
      if (targetDbId && !String(targetDbId).startsWith("SPT-")) {
        await apiRequest(`/booking/${targetDbId}`, {
          method: "PATCH",
          body: JSON.stringify({ status_pemesanan: "dibatalkan" }),
        });
      }

      const updatedBookings = bookings.map((booking) =>
        booking.id === cancelTarget.id
          ? { ...booking, statusBooking: "Cancelled", statusPemesanan: "dibatalkan" }
          : booking
      );

      localStorage.setItem("sportify_bookings", JSON.stringify(updatedBookings));
      setBookings(updatedBookings);
      setSelectedBooking((previous) =>
        previous?.id === cancelTarget.id
          ? { ...previous, statusBooking: "Cancelled", statusPemesanan: "dibatalkan" }
          : previous
      );
      setCancelTarget(null);
      window.alert(
        isEnglish
          ? "Your booking has been cancelled successfully."
          : "Pesanan berhasil dibatalkan."
      );
    } catch (err) {
      window.alert(err?.message || "Gagal membatalkan pesanan. Silakan coba lagi.");
    }
  };

  const filteredBookings =
    filter === "All"
      ? bookings
      : bookings.filter((booking) => booking.statusBooking === filter);

  return (
    <>
      <Navbar />

      <main
        className="riwayat-page min-h-screen"
        style={{ backgroundColor: "var(--bg-main)", color: "var(--text-main)" }}
      >
        <section className="mx-auto min-h-screen max-w-7xl px-4 pb-20 pt-10 sm:px-6 sm:pt-14 md:px-8">
          <div className="riwayat-header mb-8 sm:mb-9">
            <span className="riwayat-label mb-3 inline-block rounded-full bg-soft-mint px-4 py-2 text-xs font-bold tracking-wider text-primary">
              SPORTIFY
            </span>

            <h1 className="text-2xl font-bold tracking-tight text-dark-text sm:text-3xl md:text-4xl">
              {translations.title}
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-6 md:text-base" style={textSecondaryStyle}>
              {translations.subtitle}
            </p>
          </div>

          <div className="riwayat-filters mb-7 flex flex-wrap gap-2">
            {filters.map((item, index) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setFilter(item.value)}
                style={{
                  animationDelay: `${index * 0.07}s`,
                  ...(filter === item.value
                    ? {}
                    : {
                      backgroundColor: "var(--bg-card)",
                      borderColor: "var(--border-main)",
                      color: "var(--text-secondary)",
                    }),
                }}
                className={`riwayat-filter rounded-full border px-4 py-2 text-xs font-medium transition-all duration-300 sm:px-5 sm:py-2.5 sm:text-sm ${filter === item.value
                    ? "border-primary bg-primary text-white shadow-md shadow-primary/20"
                    : "hover:border-primary hover:text-primary"
                  }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {loading ? (
            <LoadingState
              message={isEnglish ? "Loading booking history..." : "Memuat riwayat booking..."}
            />
          ) : (
            <div className="space-y-5">
              {filteredBookings.length > 0 ? (
                filteredBookings.map((booking, index) => (
                  <div
                    key={booking.id}
                    style={{
                      ...surfaceStyle,
                      boxShadow: "var(--shadow-card)",
                      animationDelay: `${index * 0.1}s`,
                    }}
                    className="riwayat-card overflow-hidden rounded-3xl border shadow-sm backdrop-blur-xl transition-all duration-300 hover:shadow-lg"
                  >
                    <div
                      className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-5 sm:px-6"
                      style={{ borderColor: "var(--border-soft)" }}
                    >
                      <div>
                        <p className="text-xs" style={textMutedStyle}>
                          {translations.bookingId}
                        </p>
                        <p className="mt-1 font-semibold text-dark-text">
                          {booking.kodeBooking || booking.id}
                        </p>
                      </div>

                      <span
                        className={`riwayat-status rounded-full border px-4 py-1.5 text-xs font-semibold ${statusBookingStyle[booking.statusBooking] ||
                          "border-gray-500/20 bg-gray-500/10 text-gray-600"
                          }`}
                      >
                        {getBookingStatus(booking.statusBooking)}
                      </span>
                    </div>

                    <div className="p-5 sm:p-6">
                      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <p className="text-xs" style={textMutedStyle}>
                            {translations.venue}
                          </p>
                          <h3 className="mt-1 text-base font-bold text-dark-text">
                            {booking.tempat}
                          </h3>
                          <p className="mt-1 text-sm" style={textSecondaryStyle}>
                            {booking.lapangan} • {booking.kategori}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs" style={textMutedStyle}>
                            {translations.date}
                          </p>
                          <p className="mt-1 text-sm font-semibold text-dark-text">
                            {formatTanggal(booking.tanggal, isEnglish)}
                          </p>
                          <p className="mt-1 text-sm" style={textSecondaryStyle}>
                            {booking.jam} ({booking.durasi})
                          </p>
                        </div>

                        <div>
                          <p className="text-xs" style={textMutedStyle}>
                            {translations.total}
                          </p>
                          <p className="mt-1 text-base font-bold text-primary">
                            {formatRupiah(booking.total)}
                          </p>
                          <div className="mt-2">
                            <span
                              className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${statusPembayaranStyle[booking.statusPembayaran] ||
                                "bg-gray-500/10 text-gray-600"
                                }`}
                            >
                              {getPaymentStatus(booking.statusPembayaran)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col justify-center gap-2 lg:items-end">
                          {canPayMidtrans(booking) && (
                            <button
                              type="button"
                              disabled={payingId === booking.id}
                              onClick={() => handleBayarMidtrans(booking)}
                              className="riwayat-action-button w-full rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 lg:w-auto"
                            >
                              {payingId === booking.id
                                ? "Membuka Midtrans..."
                                : isEnglish
                                  ? "Pay via Midtrans"
                                  : "Bayar Sekarang (Midtrans)"}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setSelectedBooking(booking)}
                            className="riwayat-action-button w-full rounded-xl border border-primary px-5 py-2.5 text-sm font-semibold text-primary transition hover:bg-primary hover:text-white lg:w-auto"
                          >
                            {translations.detail} &gt;
                          </button>

                          {canCancelBooking(booking) && (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(booking)}
                              className="riwayat-action-button w-full rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-500/20 dark:text-red-400 lg:w-auto"
                            >
                              {translations.cancel}
                            </button>
                          )}

                          {booking.statusBooking === "Cancelled" && (
                            <span className="text-xs font-medium text-red-500 dark:text-red-400">
                              {translations.cancelledNotice}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="riwayat-empty">
                  <EmptyState
                    title={translations.empty}
                    description={translations.emptyDescription}
                    buttonText={isEnglish ? "Find a Court" : "Cari Lapangan"}
                    onButtonClick={() => router.push("/lapangan")}
                  />
                </div>
              )}
            </div>
          )}
        </section>

        {/* DETAIL BOOKING MODAL */}
        {selectedBooking && (
          <div
            className="riwayat-modal-overlay fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-4 py-8 backdrop-blur-sm"
            onClick={() => setSelectedBooking(null)}
          >
            <div
              className="riwayat-modal-panel max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border p-6 shadow-2xl backdrop-blur-2xl sm:p-7"
              style={{
                backgroundColor: "var(--bg-card-solid)",
                borderColor: "var(--border-main)",
                color: "var(--text-main)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-6 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                    Sportify
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-dark-text">
                    {translations.detailTitle}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedBooking(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-gray-500/10"
                  style={{
                    backgroundColor: "var(--bg-soft)",
                    color: "var(--text-secondary)",
                  }}
                  aria-label={translations.close}
                >
                  ✕
                </button>
              </div>

              <div className="mb-5 rounded-2xl bg-soft-mint p-4">
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  {translations.bookingId}
                </p>
                <p className="mt-1 text-lg font-bold text-primary">
                  {selectedBooking.kodeBooking || selectedBooking.id}
                </p>
              </div>

              <div className="space-y-4">
                {[
                  [translations.venue, selectedBooking.tempat],
                  [translations.category, selectedBooking.kategori],
                  [translations.field, selectedBooking.lapangan],
                  [translations.date, formatTanggal(selectedBooking.tanggal, isEnglish)],
                  [translations.time, selectedBooking.jam],
                  [translations.duration, selectedBooking.durasi],
                  [translations.total, formatRupiah(selectedBooking.total)],
                  [translations.bookingStatus, getBookingStatus(selectedBooking.statusBooking)],
                  [translations.paymentStatus, getPaymentStatus(selectedBooking.statusPembayaran)],
                ].map(([label, value], index) => (
                  <div
                    key={label}
                    style={{ animationDelay: `${index * 0.05}s` }}
                    className="riwayat-detail-row flex items-start justify-between gap-4 border-b pb-3"
                  >
                    <span className="text-sm" style={textSecondaryStyle}>
                      {label}
                    </span>
                    <span className="text-right text-sm font-semibold text-dark-text">
                      {value || "-"}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-8 border-t pt-6" style={{ borderColor: "var(--border-main)" }}>
                <h3 className="mb-6 text-base font-bold text-dark-text">
                  {translations.timeline}
                </h3>

                <div className="relative space-y-6">
                  {getBookingTimeline(selectedBooking.statusBooking).map((step, index, steps) => (
                    <div
                      key={index}
                      style={{ animationDelay: `${index * 0.15}s` }}
                      className="riwayat-timeline-step relative flex gap-4"
                    >
                      {index !== steps.length - 1 && (
                        <div
                          className={`absolute left-[13px] top-7 h-full w-0.5 ${step.completed ? "bg-primary" : "bg-gray-300 dark:bg-gray-700"
                            }`}
                        />
                      )}

                      <div
                        className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${step.cancelled
                            ? "bg-red-500/10 text-red-600 dark:text-red-400"
                            : step.completed
                              ? "bg-primary text-white"
                              : "border-2 border-gray-300 bg-transparent text-gray-400 dark:border-gray-600"
                          }`}
                      >
                        {step.cancelled ? "×" : step.completed ? "✓" : index + 1}
                      </div>

                      <div className="pb-2">
                        <p
                          className={`text-sm font-bold ${step.cancelled
                              ? "text-red-600 dark:text-red-400"
                              : step.completed
                                ? "text-primary"
                                : "text-gray-400"
                            }`}
                        >
                          {step.title}
                        </p>
                        <p className="mt-1 text-xs leading-5" style={textSecondaryStyle}>
                          {step.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {canPayMidtrans(selectedBooking) && (
                <button
                  type="button"
                  disabled={payingId === selectedBooking.id}
                  onClick={() => handleBayarMidtrans(selectedBooking)}
                  className="liquid-booking-button riwayat-modal-button mt-6 w-full justify-center"
                >
                  {payingId === selectedBooking.id
                    ? "Membuka Midtrans..."
                    : "Bayar Sekarang via Midtrans"}
                </button>
              )}

              {canCancelBooking(selectedBooking) && (
                <button
                  type="button"
                  onClick={() => setCancelTarget(selectedBooking)}
                  className="riwayat-modal-button mt-3 w-full rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-500/20 dark:text-red-400"
                >
                  {translations.cancel}
                </button>
              )}

              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="riwayat-modal-button mt-3 w-full rounded-xl border py-3 text-sm font-semibold"
                style={{ borderColor: "var(--border-main)" }}
              >
                {translations.close}
              </button>
            </div>
          </div>
        )}

        {/* CANCEL CONFIRMATION MODAL */}
        {cancelTarget && (
          <div
            className="riwayat-modal-overlay fixed inset-0 z-[110] flex items-center justify-center bg-black/50 px-4 py-8 backdrop-blur-sm"
            onClick={() => setCancelTarget(null)}
          >
            <div
              className="riwayat-modal-panel w-full max-w-md overflow-hidden rounded-3xl border p-6 shadow-2xl sm:p-7"
              style={{
                backgroundColor: "var(--bg-card-solid)",
                borderColor: "var(--border-main)",
                color: "var(--text-main)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="riwayat-warning-icon mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-500/10 text-3xl font-bold text-red-600 dark:text-red-400">
                !
              </div>

              <div className="mt-5 text-center">
                <h2 className="text-xl font-bold text-dark-text">{translations.cancelTitle}</h2>
                <p className="mt-3 text-sm leading-6" style={textSecondaryStyle}>
                  {translations.cancelDescription}
                </p>
              </div>

              <div
                className="mt-6 rounded-2xl border p-4"
                style={{ backgroundColor: "var(--bg-soft)", borderColor: "var(--border-soft)" }}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs" style={textMutedStyle}>
                    {translations.bookingId}
                  </span>
                  <span className="text-sm font-bold text-primary">
                    {cancelTarget.kodeBooking || cancelTarget.id}
                  </span>
                </div>
                <div className="mt-4 border-t pt-4" style={{ borderColor: "var(--border-soft)" }}>
                  <p className="font-bold text-dark-text">{cancelTarget.tempat}</p>
                  <p className="mt-1 text-sm" style={textSecondaryStyle}>
                    {cancelTarget.lapangan} • {cancelTarget.kategori}
                  </p>
                  <p className="mt-3 text-sm" style={textSecondaryStyle}>
                    {formatTanggal(cancelTarget.tanggal, isEnglish)} • {cancelTarget.jam}
                  </p>
                  <p className="mt-3 text-base font-bold text-primary">
                    {formatRupiah(cancelTarget.total)}
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="riwayat-modal-button flex-1 rounded-xl border px-5 py-3 text-sm font-semibold transition hover:bg-gray-500/10"
                  style={{ borderColor: "var(--border-main)", color: "var(--text-secondary)" }}
                >
                  {translations.keepBooking}
                </button>
                <button
                  type="button"
                  onClick={handleCancelBooking}
                  className="riwayat-modal-button flex-1 rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-red-600/20 transition hover:bg-red-700"
                >
                  {translations.confirmCancel}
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