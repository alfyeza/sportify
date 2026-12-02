import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function sanitizeEmail(rawEmail) {
    const email = String(rawEmail || "").trim().toLowerCase();
    const isValidFormat = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const isBlockedTestDomain =
        email.endsWith(".test") ||
        email.endsWith(".local") ||
        email.endsWith(".localhost") ||
        email.endsWith(".example");

    if (!isValidFormat || isBlockedTestDomain) {
        return "penyewa.sportify@gmail.com";
    }
    return email.slice(0, 50);
}

function sanitizePhone(rawPhone) {
    const cleaned = String(rawPhone || "").replace(/[^\d+]/g, "");
    return cleaned.length >= 8 ? cleaned.slice(0, 20) : "08123456789";
}

export async function POST(request) {
    try {
        const serverKey = (process.env.MIDTRANS_SERVER_KEY || "").trim();
        if (!serverKey) {
            return NextResponse.json(
                { success: false, message: "MIDTRANS_SERVER_KEY belum diatur di .env.local" },
                { status: 500 }
            );
        }

        if (serverKey.toLowerCase().includes("-client-")) {
            return NextResponse.json(
                {
                    success: false,
                    message:
                        "MIDTRANS_SERVER_KEY terisi Client Key. Ganti dengan Server Key dari dashboard Midtrans.",
                },
                { status: 500 }
            );
        }

        const body = await request.json();
        const { bookingId, orderId, grossAmount, customerDetails, itemDetails } = body;

        let baseOrderId = String(orderId || bookingId || "").trim();
        let amount = Math.round(Number(grossAmount) || 0);

        // Ambil nominal & kode_booking langsung dari Supabase jika bookingId dan token dikirim
        const authHeader = request.headers.get("authorization");
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        if (bookingId && authHeader && supabaseUrl && supabaseAnonKey) {
            try {
                const supabase = createClient(supabaseUrl, supabaseAnonKey, {
                    global: { headers: { Authorization: authHeader } },
                });

                const isUuid =
                    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                        String(bookingId)
                    );

                const query = supabase
                    .from("pemesanan")
                    .select("id, kode_booking, total_biaya")
                    .limit(1);

                const { data: bookingRow } = isUuid
                    ? await query.eq("id", bookingId).maybeSingle()
                    : await query.eq("kode_booking", bookingId).maybeSingle();

                if (bookingRow) {
                    baseOrderId = bookingRow.kode_booking || String(bookingRow.id);
                    amount = Math.round(Number(bookingRow.total_biaya) || amount);
                }
            } catch (dbErr) {
                console.warn("Fallback nominal request body:", dbErr.message);
            }
        }

        if (!baseOrderId || amount <= 0) {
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
        const uniqueOrderId = `${baseOrderId.slice(0, 35)}-${Date.now().toString().slice(-5)}`;

        const normalizedItems =
            Array.isArray(itemDetails) && itemDetails.length === 1
                ? [
                    {
                        id: String(itemDetails[0].id || "LAP-1").slice(0, 50),
                        price: amount,
                        quantity: 1,
                        name: String(itemDetails[0].name || "Sewa Lapangan Sportify").slice(0, 50),
                    },
                ]
                : [
                    {
                        id: "BOOKING-1",
                        price: amount,
                        quantity: 1,
                        name: "Sewa Lapangan Sportify",
                    },
                ];

        const payload = {
            transaction_details: {
                order_id: uniqueOrderId,
                gross_amount: amount,
            },
            customer_details: {
                first_name: String(customerDetails?.name || "Penyewa Sportify").trim().slice(0, 50),
                email: sanitizeEmail(customerDetails?.email),
                phone: sanitizePhone(customerDetails?.phone),
            },
            item_details: normalizedItems,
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
            console.error("Midtrans Snap Error:", response.status, data);
            return NextResponse.json(
                {
                    success: false,
                    message:
                        data.error_messages?.join(", ") ||
                        `Gagal membuat transaksi Midtrans (Status ${response.status}).`,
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