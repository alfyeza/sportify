import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request) {
    try {
        const serverKey = process.env.MIDTRANS_SERVER_KEY;
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        if (!serverKey || !supabaseUrl || !supabaseAnonKey) {
            return NextResponse.json(
                { success: false, message: "Konfigurasi server pembayaran atau Supabase belum lengkap." },
                { status: 500 }
            );
        }

        const authHeader = request.headers.get("authorization");
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return NextResponse.json(
                { success: false, message: "Sesi login tidak valid. Silakan login kembali." },
                { status: 401 }
            );
        }

        const body = await request.json();
        const { midtransOrderId, bookingId } = body || {};

        if (!midtransOrderId || !bookingId) {
            return NextResponse.json(
                { success: false, message: "Data transaksi Midtrans atau ID booking tidak lengkap." },
                { status: 400 }
            );
        }

        const supabase = createClient(supabaseUrl, supabaseAnonKey, {
            global: {
                headers: {
                    Authorization: authHeader,
                },
            },
        });

        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
            return NextResponse.json(
                { success: false, message: "Sesi pengguna tidak valid atau kedaluwarsa." },
                { status: 401 }
            );
        }

        const { data: booking, error: bookingError } = await supabase
            .from("pemesanan")
            .select("id, user_id, kode_booking, total_biaya, status_pembayaran, status_pemesanan")
            .eq("id", bookingId)
            .single();

        if (bookingError || !booking) {
            return NextResponse.json(
                { success: false, message: "Data pemesanan tidak ditemukan." },
                { status: 404 }
            );
        }

        if (booking.user_id !== user.id) {
            return NextResponse.json(
                { success: false, message: "Anda tidak memiliki akses ke pemesanan ini." },
                { status: 403 }
            );
        }

        const expectedPrefix = String(booking.kode_booking || booking.id).slice(0, 35);
        if (!String(midtransOrderId).startsWith(expectedPrefix)) {
            return NextResponse.json(
                { success: false, message: "Order ID Midtrans tidak cocok dengan booking ini." },
                { status: 400 }
            );
        }

        const isProduction = process.env.MIDTRANS_IS_PRODUCTION === "true";
        const statusUrl = isProduction
            ? `https://api.midtrans.com/v2/${encodeURIComponent(midtransOrderId)}/status`
            : `https://api.sandbox.midtrans.com/v2/${encodeURIComponent(midtransOrderId)}/status`;

        const authString = Buffer.from(`${serverKey}:`).toString("base64");
        const midtransRes = await fetch(statusUrl, {
            method: "GET",
            headers: {
                Accept: "application/json",
                Authorization: `Basic ${authString}`,
            },
        });

        const midtransData = await midtransRes.json();

        if (!midtransRes.ok) {
            return NextResponse.json(
                {
                    success: false,
                    message: midtransData?.status_message || "Gagal memverifikasi status pembayaran ke Midtrans.",
                },
                { status: 400 }
            );
        }

        const txStatus = midtransData.transaction_status;
        const fraudStatus = midtransData.fraud_status;
        const isPaid =
            (txStatus === "settlement" || (txStatus === "capture" && fraudStatus !== "deny")) &&
            Math.round(Number(midtransData.gross_amount)) === Math.round(Number(booking.total_biaya));

        if (!isPaid) {
            return NextResponse.json(
                {
                    success: false,
                    transaction_status: txStatus,
                    message: `Pembayaran belum lunas (status Midtrans: ${txStatus || "unknown"}).`,
                },
                { status: 400 }
            );
        }

        const { data: updated, error: updateError } = await supabase
            .from("pemesanan")
            .update({
                status_pembayaran: "lunas",
                status_pemesanan: "dikonfirmasi",
            })
            .eq("id", bookingId)
            .eq("user_id", user.id)
            .select("id, kode_booking, status_pembayaran, status_pemesanan")
            .maybeSingle();

        if (updateError) {
            return NextResponse.json(
                { success: false, message: `Pembayaran valid, tetapi gagal update database: ${updateError.message}` },
                { status: 500 }
            );
        }

        if (!updated) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Pembayaran valid, namun ditolak kebijakan RLS database saat memperbarui status pemesanan.",
                },
                { status: 403 }
            );
        }

        return NextResponse.json({
            success: true,
            data: updated,
            message: "Pembayaran terverifikasi dan status booking diperbarui menjadi Lunas.",
        });
    } catch (error) {
        return NextResponse.json(
            { success: false, message: error.message || "Terjadi kesalahan saat verifikasi pembayaran." },
            { status: 500 }
        );
    }
}
