import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request) {
    try {
        const serverKey = process.env.MIDTRANS_SERVER_KEY;
        if (!serverKey) {
            return NextResponse.json(
                { success: false, message: "MIDTRANS_SERVER_KEY belum diatur di .env.local" },
                { status: 500 }
            );
        }

        const body = await request.json();
        const { bookingId, orderId, grossAmount, customerDetails, itemDetails } = body;

        let verifiedOrderId = orderId;
        let amount = Math.round(Number(grossAmount) || 0);

        // Jika bookingId dikirim beserta token auth, ambil nominal resmi dari database Supabase
        const authHeader = request.headers.get("authorization");
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        if (bookingId && authHeader?.startsWith("Bearer ") && supabaseUrl && supabaseAnonKey) {
            const supabase = createClient(supabaseUrl, supabaseAnonKey, {
                global: { headers: { Authorization: authHeader } },
            });

            const { data: { user } } = await supabase.auth.getUser();
            if (!user) {
                return NextResponse.json(
                    { success: false, message: "Sesi login tidak valid." },
                    { status: 401 }
                );
            }

            const { data: booking, error: bookingErr } = await supabase
                .from("pemesanan")
                .select("id, user_id, kode_booking, total_biaya, status_pemesanan")
                .eq("id", bookingId)
                .single();

            if (bookingErr || !booking || booking.user_id !== user.id) {
                return NextResponse.json(
                    { success: false, message: "Data booking tidak ditemukan atau akses ditolak." },
                    { status: 403 }
                );
            }

            if (booking.status_pemesanan === "dibatalkan") {
                return NextResponse.json(
                    { success: false, message: "Booking yang sudah dibatalkan tidak dapat dibayar." },
                    { status: 400 }
                );
            }

            verifiedOrderId = booking.kode_booking || booking.id;
            amount = Math.round(Number(booking.total_biaya) || 0);
        }

        if (!verifiedOrderId || amount <= 0) {
            return NextResponse.json(
                { success: false, message: "Order ID atau nominal pembayaran tidak valid." },
                { status: 400 }
            );
        }

        const isProduction = process.env.MIDTRANS_IS_PRODUCTION === "true";
        const snapUrl = isProduction
            ? "https://app.midtrans.com/snap/v1/transactions"
            : "https://app.sandbox.midtrans.com/snap/v1/transactions";

        const authString = Buffer.from(`${serverKey}:`).toString("base64");

        // Tambahkan suffix singkat agar retry pembayaran tidak bentrok order_id di Midtrans
        const uniqueOrderId = `${String(verifiedOrderId).slice(0, 35)}-${Date.now().toString().slice(-5)}`;

        const payload = {
            transaction_details: {
                order_id: uniqueOrderId,
                gross_amount: amount,
            },
            customer_details: {
                first_name: (customerDetails?.name || "Penyewa Sportify").slice(0, 50),
                email: customerDetails?.email || "penyewa@sportify.test",
                phone: customerDetails?.phone || "08123456789",
            },
            item_details: [
                {
                    id: String(itemDetails?.[0]?.id || "BOOKING-1").slice(0, 50),
                    price: amount,
                    quantity: 1,
                    name: String(itemDetails?.[0]?.name || "Sewa Lapangan Sportify").slice(0, 50),
                },
            ],
        };

        const response = await fetch(snapUrl, {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
                Authorization: `Basic ${authString}`,
            },
            body: JSON.stringify(payload),
        });

        const data = await response.json();

        if (!response.ok || !data.token) {
            return NextResponse.json(
                {
                    success: false,
                    message: data.error_messages?.[0] || "Gagal membuat transaksi Midtrans.",
                },
                { status: response.status || 400 }
            );
        }

        return NextResponse.json({
            success: true,
            token: data.token,
            redirect_url: data.redirect_url,
        });
    } catch (error) {
        return NextResponse.json(
            { success: false, message: error.message || "Terjadi kesalahan server Midtrans." },
            { status: 500 }
        );
    }
}