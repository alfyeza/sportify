"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { useLanguage } from "@/components/LanguageProvider";
import { apiRequest } from "@/lib/api";

function getCurrentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export default function MitraKeuanganPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const isEnglish = language === "en";

  const [isLoading, setIsLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [filterStatus, setFilterStatus] = useState("Semua");
  const [bulanLaporan, setBulanLaporan] = useState(getCurrentYearMonth());
  const [semuaBulan, setSemuaBulan] = useState(false);

  const [transaksi, setTransaksi] = useState([]);
  const [daftarLapangan, setDaftarLapangan] = useState([]);
  const [riwayatPencairan, setRiwayatPencairan] = useState([]);
  const [ringkasan, setRingkasan] = useState({
    totalPendapatan: 0,
    totalDicairkan: 0,
    saldoTersedia: 0,
  });

  // State Modal Ajukan Pencairan Dana
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [pesanSukses, setPesanSukses] = useState("");
  const [payoutActionId, setPayoutActionId] = useState(null);
  const [copiedComboId, setCopiedComboId] = useState(null);
  const [formPencairan, setFormPencairan] = useState({
    jumlah: "",
    namaBank: "BCA",
    nomorRekening: "",
    namaPemilikRekening: "",
    catatan: "",
  });

  const loadKeuangan = useCallback(async () => {
    try {
      setIsLoading(true);
      const [resKeuangan, resLapangan] = await Promise.all([
        apiRequest("/mitra/keuangan"),
        apiRequest("/mitra/lapangan").catch(() => ({ success: false, data: [] })),
      ]);

      if (resLapangan.success && Array.isArray(resLapangan.data)) {
        setDaftarLapangan(resLapangan.data);
      }

      if (resKeuangan.success && resKeuangan.data) {
        if (resKeuangan.data.ringkasan) {
          setRingkasan({
            totalPendapatan: Number(resKeuangan.data.ringkasan.totalPendapatan) || 0,
            totalDicairkan: Number(resKeuangan.data.ringkasan.totalDicairkan) || 0,
            saldoTersedia: Number(resKeuangan.data.ringkasan.saldoTersedia) || 0,
          });
        }

        if (Array.isArray(resKeuangan.data.riwayatTransaksi)) {
          const mapped = resKeuangan.data.riwayatTransaksi.map((b) => {
            const isLunas =
              b.statusBayarDb === "lunas" ||
              b.statusPembayaran === "Paid" ||
              b.statusPemesanan === "dikonfirmasi" ||
              b.statusPemesanan === "selesai";

            const isBatal = b.statusPemesanan === "dibatalkan";

            return {
              id: b.kodeBooking || b.id,
              lapanganId: b.lapanganId,
              penyewa: b.pemesan?.fullName || "Pelanggan",
              lapangan: b.tempat || b.lapangan || "-",
              kategori: b.kategori || "-",
              tanggal: b.tanggal || "-",
              jam: b.jam || "-",
              durasi: b.durasi || "1 Jam",
              nominal: Number(b.total) || 0,
              status: isBatal ? "Dibatalkan" : isLunas ? "Lunas" : "Menunggu",
            };
          });
          setTransaksi(mapped);
        }

        if (Array.isArray(resKeuangan.data.riwayatPencairan)) {
          setRiwayatPencairan(resKeuangan.data.riwayatPencairan);
        }
      }
    } catch (err) {
      console.error("Gagal memuat data keuangan mitra:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("token");
    let user = {};
    try {
      user = JSON.parse(localStorage.getItem("sportify_user") || "{}");
    } catch {
      user = {};
    }

    const role = (user.role || localStorage.getItem("sportify_role") || "").toLowerCase();

    if (!token) {
      router.replace("/login?redirect=%2Fmitra%2Fkeuangan");
      return;
    }

    if (role && !["mitra", "pemilik", "owner", "admin"].includes(role)) {
      router.replace("/profile");
      return;
    }

    setIsAdmin(role === "admin");
    if (user.fullName) {
      setFormPencairan((prev) => ({
        ...prev,
        namaPemilikRekening: prev.namaPemilikRekening || user.fullName,
      }));
    }

    loadKeuangan();
  }, [router, loadKeuangan]);

  const formatRupiah = (angka) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(angka || 0);

  const labelBulan = useMemo(() => {
    if (semuaBulan || !bulanLaporan) return "Semua Periode";
    const [tahun, bulan] = bulanLaporan.split("-");
    const date = new Date(Number(tahun), Number(bulan) - 1, 1);
    return date.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
  }, [bulanLaporan, semuaBulan]);

  // Filter transaksi untuk Laporan Bulanan
  const transaksiLaporan = useMemo(() => {
    const valid = transaksi.filter((t) => t.status !== "Dibatalkan");
    if (semuaBulan || !bulanLaporan) return valid;
    return valid.filter((t) => String(t.tanggal).startsWith(bulanLaporan));
  }, [transaksi, bulanLaporan, semuaBulan]);

  const pendapatanBulanIni = useMemo(
    () => transaksiLaporan.reduce((sum, t) => sum + t.nominal, 0),
    [transaksiLaporan]
  );

  // Analisis Performa Lapangan & Rekomendasi Paket Combo untuk Lapangan Belum Laris
  const { performaLapangan, lapanganTerlaris, rekomendasiCombo } = useMemo(() => {
    const statsMap = new Map();

    // Masukkan semua lapangan milik mitra/platform agar yang 0 transaksi tetap terdeteksi
    daftarLapangan.forEach((lap) => {
      statsMap.set(lap.nama, {
        id: lap.id,
        nama: lap.nama,
        kategori: Array.isArray(lap.kategori) ? lap.kategori.join(", ") : lap.kategori || "-",
        harga: Number(lap.harga) || 0,
        jumlahSewa: 0,
        totalPendapatan: 0,
      });
    });

    // Hitung jumlah sewa dari transaksi periode laporan
    transaksiLaporan.forEach((t) => {
      const existing = statsMap.get(t.lapangan) || {
        id: t.lapanganId || t.lapangan,
        nama: t.lapangan,
        kategori: t.kategori,
        harga: t.nominal,
        jumlahSewa: 0,
        totalPendapatan: 0,
      };
      existing.jumlahSewa += 1;
      existing.totalPendapatan += t.nominal;
      statsMap.set(t.lapangan, existing);
    });

    const list = Array.from(statsMap.values()).sort((a, b) => a.jumlahSewa - b.jumlahSewa);
    const terlaris = list.length > 0 ? list[list.length - 1] : null;
    const maxSewa = terlaris ? terlaris.jumlahSewa : 0;

    // Lapangan dianggap "belum laris" jika sewanya 0 atau di bawah rata-rata / terlaris
    const belumLaris = list.filter((item) =>
      maxSewa === 0 ? true : item.jumlahSewa <= Math.max(1, Math.floor(maxSewa / 2)) && item.nama !== terlaris?.nama
    );

    const combos = belumLaris.map((item, idx) => {
      const hargaNormal = item.harga || 150000;
      const hargaCombo2Sesi = Math.round(hargaNormal * 2 * 0.8); // Diskon 20% paket 2 sesi
      const hasPartner = terlaris && terlaris.nama !== item.nama && terlaris.jumlahSewa > 0;

      const namaPaket = hasPartner
        ? `Combo Cross-Play: ${terlaris.nama} + ${item.nama}`
        : `Paket Hemat 2 Sesi: ${item.nama}`;

      const deskripsiPromo = hasPartner
        ? `Setiap penyewa di ${terlaris.nama} mendapat diskon 25% (${formatRupiah(
          Math.round(hargaNormal * 0.75)
        )}/sesi) untuk bermain di ${item.nama} (${item.kategori}).`
        : `Booking 2 sesi sekaligus di ${item.nama} (${item.kategori}) cukup bayar ${formatRupiah(
          hargaCombo2Sesi
        )} (Hemat 20% dari ${formatRupiah(hargaNormal * 2)}) + gratis air mineral.`;

      return {
        key: `${item.id}-${idx}`,
        lapangan: item,
        namaPaket,
        deskripsiPromo,
        hargaPromo: hasPartner ? Math.round(hargaNormal * 0.75) : hargaCombo2Sesi,
      };
    });

    return {
      performaLapangan: list,
      lapanganTerlaris: terlaris,
      rekomendasiCombo: combos,
    };
  }, [daftarLapangan, transaksiLaporan]);

  const handleSalinPromo = (combo) => {
    const teks = `🔥 PROMO SPORTIFY: ${combo.namaPaket}\n${combo.deskripsiPromo}\nBooking sekarang di aplikasi Sportify!`;
    navigator.clipboard?.writeText(teks);
    setCopiedComboId(combo.key);
    setTimeout(() => setCopiedComboId(null), 2500);
  };

  const handleAjukanPencairan = async (e) => {
    e.preventDefault();
    setFormError("");
    setPesanSukses("");

    const nominal = Number(formPencairan.jumlah);
    if (!nominal || nominal < 50000) {
      setFormError("Minimal pengajuan pencairan dana adalah Rp 50.000.");
      return;
    }

    if (ringkasan.saldoTersedia > 0 && nominal > ringkasan.saldoTersedia) {
      setFormError("Nominal pengajuan melebihi saldo tersedia.");
      return;
    }

    try {
      setSubmitting(true);
      const res = await apiRequest("/mitra/pencairan", {
        method: "POST",
        body: JSON.stringify(formPencairan),
      });

      if (res.success) {
        setShowModal(false);
        setFormPencairan((prev) => ({ ...prev, jumlah: "", catatan: "" }));
        setPesanSukses("Pengajuan pencairan dana berhasil dikirim dan menunggu proses!");
        await loadKeuangan();
      }
    } catch (err) {
      setFormError(err.message || "Gagal mengajukan pencairan dana.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatusPencairan = async (id, statusBaru) => {
    try {
      setPayoutActionId(id);
      setPesanSukses("");
      await apiRequest(`/mitra/pencairan/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: statusBaru }),
      });
      setPesanSukses(
        statusBaru === "selesai"
          ? "Pencairan dana telah ditandai selesai."
          : "Pengajuan pencairan dana ditolak."
      );
      await loadKeuangan();
    } catch (err) {
      alert(err.message || "Gagal memperbarui status pencairan.");
    } finally {
      setPayoutActionId(null);
    }
  };

  const transaksiLunas = transaksi.filter((t) => t.status === "Lunas");
  const daftarTampil =
    filterStatus === "Semua"
      ? transaksi
      : transaksi.filter((item) => item.status === filterStatus);

  const statusBadge = (status) => {
    if (status === "Lunas" || status === "selesai") {
      return "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400";
    }
    if (status === "Menunggu" || status === "menunggu_proses") {
      return "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400";
    }
    return "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400";
  };

  return (
    <>
      <Navbar />

      <main className="min-h-screen bg-[#F9F9F9] px-4 py-8 text-[#333333] dark:bg-[#1A1A1A] dark:text-white sm:px-6 lg:px-10">
        <div className="mx-auto max-w-7xl space-y-8">
          {/* Header */}
          <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <Link
                href="/mitra/dashboard"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#E85002] hover:underline"
              >
                ‹ {isEnglish ? "Back to Dashboard" : "Kembali ke Dashboard"}
              </Link>

              <h1 className="mt-3 text-2xl font-bold sm:text-3xl">
                {isAdmin
                  ? "Keuangan, Laporan & Pencairan Dana (Admin)"
                  : "Keuangan & Laporan Pendapatan Mitra"}
              </h1>

              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Pantau pendapatan bulanan, analisis lapangan belum laris, dan pencairan dana.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center rounded-2xl border border-[#E85002] px-4 py-3 text-sm font-semibold text-[#E85002] transition hover:bg-[#FFF4ED] dark:hover:bg-white/5"
              >
                Cetak Laporan
              </button>

              <button
                type="button"
                onClick={() => {
                  setFormError("");
                  setShowModal(true);
                }}
                className="inline-flex items-center justify-center rounded-2xl bg-[#E85002] px-5 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-[#C10801]"
              >
                Ajukan Pencairan Dana
              </button>
            </div>
          </section>

          {pesanSukses && (
            <div className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800 dark:border-green-800/40 dark:bg-green-950/30 dark:text-green-400">
              {pesanSukses}
            </div>
          )}

          {/* Ringkasan Saldo */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-3xl bg-gradient-to-br from-[#E85002] to-[#C10801] p-6 text-white shadow-lg">
              <p className="text-sm text-white/80">Saldo Tersedia untuk Dicairkan</p>
              <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                {formatRupiah(ringkasan.saldoTersedia)}
              </h2>
              <p className="mt-2 text-xs text-white/80">
                Total pendapatan keseluruhan: {formatRupiah(ringkasan.totalPendapatan)}
              </p>
            </div>

            <div className="rounded-3xl border border-white/70 bg-white/80 p-6 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04]">
              <p className="text-sm text-gray-500 dark:text-gray-400">Total Dana Dicairkan</p>
              <h2 className="mt-2 text-2xl font-bold text-[#E85002] sm:text-3xl">
                {formatRupiah(ringkasan.totalDicairkan)}
              </h2>
              <p className="mt-2 text-xs text-gray-400">
                {riwayatPencairan.length} riwayat pengajuan pencairan
              </p>
            </div>

            <div className="rounded-3xl border border-white/70 bg-white/80 p-6 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04]">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Pendapatan ({labelBulan})
              </p>
              <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                {formatRupiah(pendapatanBulanIni)}
              </h2>
              <p className="mt-2 text-xs text-[#E85002]">
                Dari {transaksiLaporan.length} penyewaan pada periode ini
              </p>
            </div>
          </section>

          {/* ============================================================ */}
          {/* LAPORAN PENYEWAAN BULANAN & ANALISIS COMBO LAPANGAN          */}
          {/* ============================================================ */}
          <section
            id="laporan"
            className="overflow-hidden rounded-3xl border border-[#FEC9A9] bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.04] sm:p-6"
          >
            <div className="flex flex-col justify-between gap-4 border-b border-gray-100 pb-5 dark:border-white/10 lg:flex-row lg:items-center">
              <div>
                <span className="rounded-full bg-[#FFF4ED] px-3 py-1 text-xs font-bold text-[#E85002] dark:bg-orange-950/40">
                  REPORT & REKOMENDASI PROMO
                </span>
                <h2 className="mt-2 text-xl font-bold">
                  Laporan Penyewaan Lapangan ({labelBulan})
                </h2>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  Rekap tanggal sewa, lapangan yang disewa, total pendapatan bulanan, serta rekomendasi combo untuk lapangan yang belum laris.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="month"
                  disabled={semuaBulan}
                  value={bulanLaporan}
                  onChange={(e) => setBulanLaporan(e.target.value)}
                  className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm font-medium outline-none focus:border-[#E85002] disabled:opacity-50 dark:border-white/10 dark:bg-white/5"
                />

                <button
                  type="button"
                  onClick={() => setSemuaBulan((prev) => !prev)}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${semuaBulan
                      ? "bg-[#E85002] text-white"
                      : "border border-gray-200 text-gray-600 hover:border-[#E85002] dark:border-white/10 dark:text-gray-300"
                    }`}
                >
                  {semuaBulan ? "Menampilkan Semua Bulan" : "Tampilkan Semua Bulan"}
                </button>
              </div>
            </div>

            {/* Tabel Laporan Tanggal, Lapangan yang Disewa, Total */}
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-xs uppercase text-gray-400 dark:border-white/10">
                    <th className="pb-3 font-semibold">Tanggal Sewa</th>
                    <th className="pb-3 font-semibold">Lapangan yang Disewa</th>
                    <th className="pb-3 font-semibold">Penyewa</th>
                    <th className="pb-3 font-semibold">Status</th>
                    <th className="pb-3 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {transaksiLaporan.map((item) => (
                    <tr
                      key={`rep-${item.id}`}
                      className="border-b border-gray-50 last:border-0 dark:border-white/5"
                    >
                      <td className="py-3.5 font-medium">{item.tanggal}</td>
                      <td className="py-3.5">
                        <p className="font-semibold text-[#333333] dark:text-white">
                          {item.lapangan}
                        </p>
                        <p className="text-xs text-gray-400">
                          {item.kategori} • {item.jam} ({item.durasi})
                        </p>
                      </td>
                      <td className="py-3.5 text-gray-600 dark:text-gray-300">{item.penyewa}</td>
                      <td className="py-3.5">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadge(
                            item.status
                          )}`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-3.5 text-right font-bold text-[#E85002]">
                        {formatRupiah(item.nominal)}
                      </td>
                    </tr>
                  ))}

                  {transaksiLaporan.length === 0 && (
                    <tr>
                      <td colSpan="5" className="py-8 text-center text-sm text-gray-400">
                        Belum ada data penyewaan lapangan pada periode {labelBulan}.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-gray-200 bg-[#FFF4ED]/60 font-bold dark:border-white/10 dark:bg-white/[0.03]">
                    <td colSpan="4" className="px-3 py-4 text-sm">
                      Total Pendapatan ({labelBulan})
                    </td>
                    <td className="px-3 py-4 text-right text-base text-[#E85002]">
                      {formatRupiah(pendapatanBulanIni)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Analisis Lapangan Belum Laris & Paket Combo */}
            <div className="mt-8 border-t border-gray-100 pt-6 dark:border-white/10">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold">
                    Analisis Performa Lapangan & Rekomendasi Paket Combo
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Lapangan dengan jumlah sewa terendah otomatis dipasangkan ke paket promo combo untuk meningkatkan okupansi.
                  </p>
                </div>
                {lapanganTerlaris && lapanganTerlaris.jumlahSewa > 0 && (
                  <span className="rounded-full bg-green-100 px-3.5 py-1.5 text-xs font-semibold text-green-800 dark:bg-green-900/30 dark:text-green-400">
                    Lapangan Terlaris: {lapanganTerlaris.nama} ({lapanganTerlaris.jumlahSewa}x sewa)
                  </span>
                )}
              </div>

              {/* Ringkasan Frekuensi Sewa Per Lapangan */}
              {performaLapangan.length > 0 && (
                <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {performaLapangan.map((lap) => {
                    const isSepi = rekomendasiCombo.some((c) => c.lapangan.nama === lap.nama);
                    return (
                      <div
                        key={lap.id}
                        className={`rounded-2xl border p-4 ${isSepi
                            ? "border-amber-300 bg-amber-50/60 dark:border-amber-700/40 dark:bg-amber-950/20"
                            : "border-gray-200 bg-gray-50/70 dark:border-white/10 dark:bg-white/[0.02]"
                          }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-sm">{lap.nama}</p>
                            <p className="text-xs text-gray-400">{lap.kategori}</p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${isSepi
                                ? "bg-amber-200/80 text-amber-900 dark:bg-amber-900/50 dark:text-amber-300"
                                : "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400"
                              }`}
                          >
                            {isSepi ? "Belum Laris" : "Laris"}
                          </span>
                        </div>
                        <div className="mt-3 flex items-center justify-between text-xs">
                          <span className="text-gray-500 dark:text-gray-400">
                            Total Sewa: <strong>{lap.jumlahSewa}x</strong>
                          </span>
                          <span className="font-semibold text-[#E85002]">
                            {formatRupiah(lap.totalPendapatan)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Kartu Rekomendasi Paket Combo */}
              {rekomendasiCombo.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {rekomendasiCombo.map((combo) => (
                    <div
                      key={combo.key}
                      className="flex flex-col justify-between rounded-2xl border border-[#FEC9A9] bg-[#FFF4ED] p-5 dark:border-orange-900/40 dark:bg-orange-950/20"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-full bg-[#E85002] px-3 py-1 text-[11px] font-bold text-white">
                            REKOMENDASI COMBO
                          </span>
                          <span className="text-xs font-semibold text-[#E85002]">
                            Sewa saat ini: {combo.lapangan.jumlahSewa}x
                          </span>
                        </div>

                        <h4 className="mt-3 text-base font-bold text-[#333333] dark:text-white">
                          {combo.namaPaket}
                        </h4>

                        <p className="mt-1.5 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
                          {combo.deskripsiPromo}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[#FEC9A9]/60 pt-3 dark:border-white/10">
                        <div>
                          <p className="text-[11px] text-gray-500">Harga Paket Combo</p>
                          <p className="text-sm font-bold text-[#E85002]">
                            {formatRupiah(combo.hargaPromo)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSalinPromo(combo)}
                          className="rounded-xl bg-[#E85002] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#C10801]"
                        >
                          {copiedComboId === combo.key ? "Tersalin ✓" : "Salin Teks Promo"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl bg-green-50 p-4 text-xs font-medium text-green-700 dark:bg-green-950/30 dark:text-green-400">
                  Semua lapangan memiliki performa penyewaan yang merata pada periode ini.
                </p>
              )}
            </div>
          </section>

          {/* Riwayat Pengajuan Pencairan Dana */}
          <section className="overflow-hidden rounded-3xl border border-white/70 bg-white/80 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04]">
            <div className="border-b border-gray-100 p-5 dark:border-white/10 sm:p-6">
              <h2 className="font-bold">Riwayat Pengajuan Pencairan Dana</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Pantau status pencairan dana ke rekening bank mitra.
              </p>
            </div>

            <div className="overflow-x-auto p-5 sm:p-6">
              {riwayatPencairan.length === 0 ? (
                <p className="py-6 text-center text-sm text-gray-400">
                  Belum ada riwayat pengajuan pencairan dana.
                </p>
              ) : (
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs text-gray-400 dark:border-white/10">
                      <th className="pb-4 font-medium">Tanggal</th>
                      <th className="pb-4 font-medium">Rekening Tujuan</th>
                      <th className="pb-4 font-medium">Nominal</th>
                      <th className="pb-4 font-medium">Status</th>
                      {isAdmin && <th className="pb-4 text-right font-medium">Aksi Admin</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {riwayatPencairan.map((item) => (
                      <tr
                        key={item.id}
                        className="border-b border-gray-50 last:border-0 dark:border-white/5"
                      >
                        <td className="py-4">
                          {new Date(item.created_at).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td className="py-4">
                          <p className="font-semibold">
                            {item.nama_bank} - {item.nomor_rekening}
                          </p>
                          <p className="text-xs text-gray-400">
                            a.n. {item.nama_pemilik_rekening}
                          </p>
                        </td>
                        <td className="py-4 font-bold text-[#E85002]">
                          {formatRupiah(item.jumlah)}
                        </td>
                        <td className="py-4">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadge(
                              item.status
                            )}`}
                          >
                            {item.status === "menunggu_proses"
                              ? "Menunggu Proses"
                              : item.status === "selesai"
                                ? "Selesai Dicairkan"
                                : "Ditolak"}
                          </span>
                        </td>
                        {isAdmin && (
                          <td className="py-4 text-right">
                            {item.status === "menunggu_proses" && (
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={payoutActionId === item.id}
                                  onClick={() => handleUpdateStatusPencairan(item.id, "selesai")}
                                  className="rounded-xl bg-[#E85002] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#C10801] disabled:opacity-50"
                                >
                                  Tandai Cair
                                </button>
                                <button
                                  type="button"
                                  disabled={payoutActionId === item.id}
                                  onClick={() => handleUpdateStatusPencairan(item.id, "ditolak")}
                                  className="rounded-xl border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                                >
                                  Tolak
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {/* Riwayat Pemasukan Keseluruhan */}
          <section className="overflow-hidden rounded-3xl border border-white/70 bg-white/80 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.04]">
            <div className="flex flex-col justify-between gap-4 border-b border-gray-100 p-5 dark:border-white/10 sm:flex-row sm:items-center sm:p-6">
              <div>
                <h2 className="font-bold">Rincian Pemasukan Booking ({transaksiLunas.length} Lunas)</h2>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  Daftar seluruh transaksi masuk dari lapangan.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {["Semua", "Lunas", "Menunggu", "Dibatalkan"].map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setFilterStatus(status)}
                    className={`rounded-full px-4 py-2 text-xs font-semibold transition ${filterStatus === status
                        ? "bg-[#E85002] text-white"
                        : "bg-gray-100 text-gray-500 hover:bg-[#FFF4ED] hover:text-[#E85002] dark:bg-white/10 dark:text-gray-300"
                      }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto p-5 sm:p-6">
              {isLoading ? (
                <p className="py-10 text-center text-sm text-gray-400">
                  Memuat data keuangan...
                </p>
              ) : (
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs text-gray-400 dark:border-white/10">
                      <th className="pb-4 font-medium">ID Booking</th>
                      <th className="pb-4 font-medium">Penyewa</th>
                      <th className="pb-4 font-medium">Lapangan</th>
                      <th className="pb-4 font-medium">Jadwal Main</th>
                      <th className="pb-4 font-medium">Nominal</th>
                      <th className="pb-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {daftarTampil.map((item) => (
                      <tr
                        key={item.id}
                        className="border-b border-gray-50 last:border-0 dark:border-white/5"
                      >
                        <td className="py-4 font-semibold text-[#E85002]">{item.id}</td>
                        <td className="py-4 font-medium">{item.penyewa}</td>
                        <td className="py-4">
                          <p className="font-medium">{item.lapangan}</p>
                          <p className="mt-1 text-xs text-gray-400">{item.kategori}</p>
                        </td>
                        <td className="py-4">
                          <p>{item.tanggal}</p>
                          <p className="mt-1 text-xs text-gray-400">{item.jam}</p>
                        </td>
                        <td className="py-4 font-semibold">{formatRupiah(item.nominal)}</td>
                        <td className="py-4">
                          <span
                            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusBadge(
                              item.status
                            )}`}
                          >
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    ))}

                    {daftarTampil.length === 0 && (
                      <tr>
                        <td colSpan="6" className="py-10 text-center text-sm text-gray-400">
                          Belum ada data transaksi untuk filter ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Modal Form Ajukan Pencairan Dana */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => !submitting && setShowModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-white/50 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#17221B]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-gray-100 pb-3 dark:border-white/10">
              <h3 className="text-lg font-bold">Ajukan Pencairan Dana</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-full bg-gray-100 px-2.5 py-1 text-sm text-gray-500 hover:bg-gray-200 dark:bg-white/10 dark:text-gray-300"
              >
                ✕
              </button>
            </div>

            <div className="mb-4 rounded-2xl bg-[#FFF4ED] p-3.5 text-xs text-[#E85002]">
              Saldo Tersedia: <strong>{formatRupiah(ringkasan.saldoTersedia)}</strong> (Minimal penarikan Rp 50.000)
            </div>

            {formError && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-600">
                {formError}
              </div>
            )}

            <form onSubmit={handleAjukanPencairan} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold">
                  Nominal Pencairan (Rp) *
                </label>
                <input
                  type="number"
                  min="50000"
                  required
                  value={formPencairan.jumlah}
                  onChange={(e) =>
                    setFormPencairan({ ...formPencairan, jumlah: e.target.value })
                  }
                  placeholder="Contoh: 500000"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#E85002] dark:border-white/10 dark:bg-white/5"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold">Bank Tujuan *</label>
                  <select
                    value={formPencairan.namaBank}
                    onChange={(e) =>
                      setFormPencairan({ ...formPencairan, namaBank: e.target.value })
                    }
                    className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#E85002] dark:border-white/10 dark:bg-white/5"
                  >
                    <option value="BCA">BCA</option>
                    <option value="BNI">BNI</option>
                    <option value="BRI">BRI</option>
                    <option value="Mandiri">Mandiri</option>
                    <option value="BSI">BSI</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold">Nomor Rekening *</label>
                  <input
                    type="text"
                    required
                    value={formPencairan.nomorRekening}
                    onChange={(e) =>
                      setFormPencairan({
                        ...formPencairan,
                        nomorRekening: e.target.value,
                      })
                    }
                    placeholder="1234567890"
                    className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#E85002] dark:border-white/10 dark:bg-white/5"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold">
                  Nama Pemilik Rekening *
                </label>
                <input
                  type="text"
                  required
                  value={formPencairan.namaPemilikRekening}
                  onChange={(e) =>
                    setFormPencairan({
                      ...formPencairan,
                      namaPemilikRekening: e.target.value,
                    })
                  }
                  placeholder="Nama sesuai buku tabungan"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#E85002] dark:border-white/10 dark:bg-white/5"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold">Catatan (Opsional)</label>
                <input
                  type="text"
                  value={formPencairan.catatan}
                  onChange={(e) =>
                    setFormPencairan({ ...formPencairan, catatan: e.target.value })
                  }
                  placeholder="Keterangan tambahan"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#E85002] dark:border-white/10 dark:bg-white/5"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowModal(false)}
                  className="flex-1 rounded-xl border border-gray-200 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 dark:border-white/10 dark:text-gray-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 rounded-xl bg-[#E85002] py-2.5 text-sm font-semibold text-white hover:bg-[#C10801] disabled:opacity-50"
                >
                  {submitting ? "Mengirim..." : "Kirim Pengajuan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <Footer />
    </>
  );
}